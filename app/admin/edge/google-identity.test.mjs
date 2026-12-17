import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCloudRunIdentity, probeCloudRun } from './google-identity.mjs';

const keys = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]),
}, true, ['sign', 'verify']);
const config = {
  signingKey: Buffer.from(await crypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64'),
  keyId: 'fixture', issuer: 'https://admin.example.test', subject: 'admin-dev',
  assertionAudience: 'iqra-admin-dev-fixture',
  provider: '//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/fixture/providers/admin',
  serviceAccount: 'invoker@example.iam.gserviceaccount.com', cloudRunAudience: 'https://example.run.app',
};

test('signs a short assertion and exchanges it for a service-audience ID token', async () => {
  const calls = [];
  const token = await getCloudRunIdentity(config, async (url, request) => {
    calls.push({ url, headers: request.headers, body: JSON.parse(request.body), redirect: request.redirect });
    return Response.json(calls.length === 1 ? { access_token: 'fixture-access' } : { token: 'fixture-id' });
  }, () => 1_000_000);
  assert.equal(token, 'fixture-id');
  assert.equal(calls[0].url, 'https://sts.googleapis.com/v1/token');
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(calls[0].body.audience, config.provider);
  const [header, claims, signature] = calls[0].body.subjectToken.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url')), { alg: 'RS256', typ: 'JWT', kid: 'fixture' });
  const payload = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.deepEqual({ ...payload, jti: undefined }, {
    iss: config.issuer, sub: config.subject, aud: config.assertionAudience, iat: 1000, exp: 1300, jti: undefined,
  });
  assert.ok(payload.jti);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey,
    Buffer.from(signature, 'base64url'), Buffer.from(`${header}.${claims}`)));
  assert.equal(calls[1].url, 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/invoker%40example.iam.gserviceaccount.com:generateIdToken');
  assert.equal(calls[1].headers.Authorization, 'Bearer fixture-access');
  assert.deepEqual(calls[1].body, { audience: config.cloudRunAudience, includeEmail: true });
  assert.ok(calls.every(call => call.redirect === 'manual'));
});

test('a rejected or incomplete STS response never reaches IAM Credentials', async () => {
  for (const reply of [new Response('provider detail', { status: 403 }), Response.redirect('https://example.test', 302), Response.json({})]) {
    let calls = 0;
    await assert.rejects(getCloudRunIdentity(config, async () => { calls++; return reply; }), /Google/);
    assert.equal(calls, 1);
  }
});

test('the pilot calls only readiness and sends only the Google ID token to Cloud Run', async () => {
  let calls = 0;
  const result = await probeCloudRun(config, async (url, request) => {
    calls++;
    if (calls === 1) return Response.json({ access_token: 'fixture-access' });
    if (calls === 2) return Response.json({ token: 'fixture-id' });
    assert.equal(String(url), 'https://example.run.app/v1/ready');
    assert.equal(request.method, 'GET');
    assert.deepEqual(request.headers, { 'X-Serverless-Authorization': 'Bearer fixture-id' });
    assert.equal(request.redirect, 'manual');
    return new Response('ready', { status: 200 });
  });
  assert.equal(result, 200);
  assert.equal(calls, 3);
});
