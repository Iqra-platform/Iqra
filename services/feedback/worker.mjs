const RECIPIENT = 'ibrahim.diab@gmail.com';
const ALLOWED_ORIGINS = new Set(['https://ibrahimdiab1.github.io', 'https://localhost']);
const SUBJECTS = { bug: '[Iqra] Bug report', suggestion: '[Iqra] Suggestion' };
const MAX_BODY_BYTES = 16_384;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });

    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const response = (status) => new Response(null, { status, headers });
    if (new URL(request.url).pathname !== '/feedback') return response(404);
    if (request.method === 'OPTIONS') return response(204);
    if (request.method !== 'POST') return response(405);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) return response(415);

    try {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      const { success } = await env.FEEDBACK_LIMIT.limit({ key: ip });
      if (!success) return response(429);

      const data = await readBody(request.body);
      if (!isFeedback(data)) return response(400);

      await env.FEEDBACK_EMAIL.send({
        to: RECIPIENT,
        from: env.FEEDBACK_FROM,
        subject: SUBJECTS[data.kind],
        text: [
          'Account email (provided by the app): ' + data.email,
          'App version: ' + data.version,
          'Platform: ' + data.platform,
          'Language: ' + data.language,
          'Received: ' + new Date().toISOString(),
          '',
          data.message.trim(),
        ].join('\n'),
      });
      return response(204);
    } catch {
      // Do not log report content, account emails, or provider responses.
      return response(503);
    }
  },
};

async function readBody(body) {
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let content = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      content += decoder.decode(value, { stream: true });
    }
    try {
      return JSON.parse(content + decoder.decode());
    } catch {
      return null;
    }
  } finally {
    reader.releaseLock();
  }
}

function isFeedback(data) {
  return data !== null && typeof data === 'object' &&
    (data.kind === 'bug' || data.kind === 'suggestion') &&
    typeof data.message === 'string' && data.message.trim().length > 0 && data.message.length <= 2000 &&
    typeof data.email === 'string' && data.email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) &&
    typeof data.version === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(data.version) &&
    (data.platform === 'Android' || data.platform === 'Web') &&
    typeof data.language === 'string' && /^[a-z0-9-]{1,40}$/i.test(data.language);
}
