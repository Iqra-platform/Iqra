import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAdminWorker } from './worker.mjs';

const origin = 'https://admin.example.test';
const backend = 'https://service.example.test';
const env = { ADMIN_ORIGIN: origin, CONTROL_PLANE_ORIGIN: backend, ASSETS: { fetch: () => new Response('assets') } };
const headers = { 'Cf-Access-Jwt-Assertion': 'access.jwt.fixture', Origin: origin };

test('rejects foreign origins, unauthenticated API calls, and routes outside the dashboard contract', async () => {
  const worker = createAdminWorker(() => assert.fail('unexpected upstream fetch'), () => assert.fail('unexpected mint'));
  const cases = [
    [new Request('https://preview.example.test/'), 403],
    [new Request(origin + '/admin/switches'), 403],
    [new Request(origin + '/admin/unimplemented', { headers }), 404],
    [new Request(origin + '/admin/customers'), 403],
    [new Request(origin + '/admin/customer-subscriptions', { method: 'POST', headers }), 405],
    [new Request(origin + '/admin/tickets/c2e4d04c-714d-4984-907c-9ad8f75fd225/customer'), 403],
    [new Request(origin + '/admin/tickets/c2e4d04c-714d-4984-907c-9ad8f75fd225/customer', { method: 'POST', headers }), 405],
    [new Request(origin + '/admin/tickets/' + '-'.repeat(36) + '/customer', { headers }), 404],
    [new Request(origin + '/admin/switches', { method: 'POST', headers }), 405],
    [new Request(origin + '/admin/switches', { method: 'PUT', headers: { ...headers, Origin: backend } }), 403],
  ];
  for (const [request, status] of cases) assert.equal((await worker.fetch(request, env)).status, status);
  assert.equal(await (await worker.fetch(new Request(origin), env)).text(), 'assets');
});

test('preserves separate Google and Access tokens, forwards approved headers, and reuses the Google token', async () => {
  let minted = 0;
  const calls = [];
  const worker = createAdminWorker(async (url, init) => {
    calls.push({ href: String(url), init, body: init.body && await new Response(init.body).text() });
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': 'upstream=never-forward' } });
  }, async () => { minted++; return 'google-fixture'; });
  const request = new Request(origin + '/admin/plans/free/limits', {
    method: 'PUT', body: '{"reason":"fixture"}',
    headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': 'fixture',
      Cookie: 'reader=never-forward', Authorization: 'Bearer never-forward', 'X-Serverless-Authorization': 'forged' },
  });
  const first = await worker.fetch(request, env);
  await worker.fetch(new Request(origin + '/admin/tickets?limit=10', { headers }), env);
  assert.equal(minted, 1);
  const write = calls.find(call => call.init.method === 'PUT');
  const read = calls.find(call => call.init.method === 'GET');
  assert.equal(write.href, backend + '/admin/plans/free/limits');
  assert.equal(write.body, '{"reason":"fixture"}');
  assert.equal(read.href, backend + '/admin/tickets?limit=10');
  assert.equal(write.init.headers.get('X-Serverless-Authorization'), 'Bearer google-fixture');
  assert.equal(write.init.headers.get('Cf-Access-Jwt-Assertion'), headers['Cf-Access-Jwt-Assertion']);
  assert.equal(write.init.headers.get('Idempotency-Key'), 'fixture');
  assert.equal(write.init.headers.get('Authorization'), null);
  assert.equal(write.init.headers.get('Cookie'), null);
  assert.equal(write.init.redirect, 'manual');
  assert.equal(first.headers.get('Set-Cookie'), null);
  assert.equal(first.headers.get('Cache-Control'), 'no-store');
});

test('rejects upstream redirects without forwarding their location', async () => {
  const worker = createAdminWorker(async () => Response.redirect('https://example.test/', 302), async () => 'fixture');
  const response = await worker.fetch(new Request(origin + '/admin/switches', { headers }), env);
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('Location'), null);
  assert.deepEqual(await response.json(), { error: 'unexpected_control_plane_redirect' });
});

test('forwards checkpoint status and the idempotent manual request over the existing owner-authenticated path', async () => {
  const calls = [];
  const worker = createAdminWorker(async (url, init) => {
    calls.push({ url: String(url), method: init.method, key: init.headers.get('Idempotency-Key') });
    return new Response('{"revision":6}', { status: init.method === 'POST' ? 202 : 200 });
  }, async () => 'fixture');
  assert.equal((await worker.fetch(new Request(origin + '/admin/checkpoint', { headers }), env)).status, 200);
  assert.equal((await worker.fetch(new Request(origin + '/admin/checkpoint', {
    method: 'POST', headers: { ...headers, 'Idempotency-Key': 'manual-fixture' }, body: '{"reason":"Fixture"}',
  }), env)).status, 202);
  assert.deepEqual(calls, [
    { url: backend + '/admin/checkpoint', method: 'GET', key: null },
    { url: backend + '/admin/checkpoint', method: 'POST', key: 'manual-fixture' },
  ]);
});
