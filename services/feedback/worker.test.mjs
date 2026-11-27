import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';

const feedback = { kind: 'bug', email: 'reader@example.test', version: '1.5.0', platform: 'Web', language: 'en-US', message: 'Reader is slow.' };
const makeRequest = (data, origin = 'https://reader.example.test') => new Request('https://support.example.test/feedback', {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
});

test('delivers feedback to the fixed maintainer destination with the declared fields', async () => {
  const sent = [];
  const env = {
    FEEDBACK_FROM: 'feedback@example.test',
    FEEDBACK_TO: 'maintainer@example.test',
    FEEDBACK_ALLOWED_ORIGINS: 'https://reader.example.test',
    FEEDBACK_LIMIT: { limit: async () => ({ success: true }) },
    FEEDBACK_EMAIL: { send: async (message) => { sent.push(message); } },
  };
  const response = await worker.fetch(makeRequest({ ...feedback, to: 'injected@example.test' }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://reader.example.test');
  assert.equal(sent[0].to, 'maintainer@example.test');
  assert.equal(sent[0].subject, '[Iqra] Bug report');
  assert.match(sent[0].text, /reader@example\.test[\s\S]+Reader is slow\./);
});

test('rejects invalid input, unrelated origins and rate-limited requests', async () => {
  const env = {
    FEEDBACK_ALLOWED_ORIGINS: 'https://reader.example.test',
    FEEDBACK_LIMIT: { limit: async () => ({ success: true }) },
    FEEDBACK_EMAIL: { send: () => assert.fail('Unexpected delivery') },
  };
  assert.equal((await worker.fetch(makeRequest({ ...feedback, message: '   ' }), env)).status, 400);
  assert.equal((await worker.fetch(makeRequest(feedback, 'https://elsewhere.test'), env)).status, 403);
  env.FEEDBACK_LIMIT.limit = async () => ({ success: false });
  assert.equal((await worker.fetch(makeRequest(feedback), env)).status, 429);
});
