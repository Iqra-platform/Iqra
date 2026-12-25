import { getCloudRunIdentity } from './google-identity.mjs';

const ticketId = '[0-9a-fA-F-]{36}';
const routes = [
  [/^\/admin\/audit$/, ['GET']],
  [/^\/admin\/reports\/usage$/, ['GET', 'POST']],
  [/^\/admin\/coupons$/, ['GET', 'POST']],
  [/^\/admin\/coupons\/deliveries\/retry$/, ['POST']],
  [/^\/admin\/coupons\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/pause$/i, ['PUT']],
  [/^\/admin\/orders(?:\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})?$/i, ['GET']],
  [/^\/admin\/(customers|customer-subscriptions)$/, ['GET']],
  [/^\/admin\/customers\/search$/, ['POST']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/email$/i, ['POST']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/usage$/i, ['GET']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/dev-usage$/i, ['GET']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/dev-usage\/reset$/i, ['POST']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/errors$/i, ['GET']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/access$/i, ['GET', 'PUT']],
  [/^\/admin\/customers\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/state$/i, ['POST']],
  [/^\/admin\/me$/, ['GET']],
  [/^\/admin\/team$/, ['GET', 'POST']],
  [/^\/admin\/team\/[^/]+$/, ['PATCH', 'DELETE']],
  [/^\/admin\/profiles$/, ['GET', 'POST']],
  [/^\/admin\/profiles\/[a-z0-9_-]{2,64}$/i, ['PUT', 'DELETE']],
  [/^\/admin\/capacity\/latest$/, ['GET']],
  [/^\/admin\/capacity\/refresh$/, ['POST']],
  [/^\/admin\/analytics\/ga4$/, ['GET']],
  [/^\/admin\/(switches|support\/policy)$/, ['GET', 'PUT']],
  [/^\/admin\/plans$/, ['GET', 'POST']],
  [/^\/admin\/plans\/[a-z0-9_-]+$/, ['PATCH', 'DELETE']],
  [/^\/admin\/plans\/[a-z0-9_-]+\/limits$/, ['PUT']],
  [/^\/admin\/tickets$/, ['GET']],
  [new RegExp(`^/admin/tickets/${ticketId}$`), ['GET']],
  [/^\/admin\/tickets\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/customer$/i, ['GET']],
  [new RegExp(`^/admin/tickets/${ticketId}/updates$`), ['POST']],
  [/^\/admin\/campaigns$/, ['GET', 'POST']],
  [new RegExp(`^/admin/campaigns/${ticketId}$`), ['PUT']],
  [new RegExp(`^/admin/campaigns/${ticketId}/(preview|send)$`), ['POST']],
];

function failure(status, error) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function createAdminWorker(network = fetch, mint = getCloudRunIdentity, now = Date.now) {
  let cached;

  async function googleToken(env) {
    if (cached?.expiresAt > now()) return cached.token;
    const token = await mint({ signingKey: env.WIF_SIGNING_KEY, keyId: env.WIF_KEY_ID, issuer: env.ADMIN_ORIGIN,
      subject: env.WIF_SUBJECT, assertionAudience: env.WIF_ASSERTION_AUDIENCE, provider: env.WIF_PROVIDER,
      serviceAccount: env.WIF_SERVICE_ACCOUNT, cloudRunAudience: env.CONTROL_PLANE_ORIGIN }, network, now);
    cached = { token, expiresAt: now() + 300_000 };
    return token;
  }

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.origin !== env.ADMIN_ORIGIN) return failure(403, 'unexpected_origin');
      if (!url.pathname.startsWith('/admin/')) return env.ASSETS.fetch(request);

      const methods = routes.find(([pattern]) => pattern.test(url.pathname))?.[1];
      if (!methods) return failure(404, 'not_found');
      if (!methods.includes(request.method)) return failure(405, 'method_not_allowed');
      const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
      if (!assertion || assertion.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(assertion)) {
        return failure(403, 'access_required');
      }
      if (request.method !== 'GET' && request.headers.get('Origin') !== env.ADMIN_ORIGIN) {
        return failure(403, 'unexpected_origin');
      }

      const upstream = new URL(env.CONTROL_PLANE_ORIGIN);
      upstream.pathname = url.pathname;
      upstream.search = url.search;
      const headers = new Headers({ 'Cf-Access-Jwt-Assertion': assertion });
      for (const name of ['Content-Type', 'Idempotency-Key']) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
      try {
        headers.set('X-Serverless-Authorization', `Bearer ${await googleToken(env)}`);
        const response = await network(upstream, {
          method: request.method, headers, body: request.body, redirect: 'manual', signal: AbortSignal.timeout(12_000),
        });
        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel();
          return failure(502, 'unexpected_control_plane_redirect');
        }
        const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
        const contentType = response.headers.get('Content-Type');
        if (contentType) responseHeaders.set('Content-Type', contentType);
        return new Response(response.body, { status: response.status, headers: responseHeaders });
      } catch {
        return failure(502, 'control_plane_unavailable');
      }
    },
  };
}

export default createAdminWorker();
