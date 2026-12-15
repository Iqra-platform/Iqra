const utf8 = new TextEncoder();
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const googleCredentials = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/';

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function encode(value) {
  return base64url(utf8.encode(JSON.stringify(value)));
}

async function postJson(network, url, body, accessToken) {
  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await network(url, {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Google identity request failed (${response.status})`);
  return response.json();
}

export async function getCloudRunIdentity(config, network = fetch, now = Date.now) {
  const keyBytes = Uint8Array.from(atob(config.signingKey), character => character.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, algorithm, false, ['sign']);
  const issuedAt = Math.floor(now() / 1000);
  const assertion = [
    encode({ alg: 'RS256', typ: 'JWT', kid: config.keyId }),
    encode({ iss: config.issuer, sub: config.subject, aud: config.assertionAudience,
      iat: issuedAt, exp: issuedAt + 300, jti: crypto.randomUUID() }),
  ].join('.');
  const signature = await crypto.subtle.sign(algorithm, key, utf8.encode(assertion));
  const exchanged = await postJson(network, 'https://sts.googleapis.com/v1/token', {
    grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
    requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    audience: config.provider,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    subjectToken: `${assertion}.${base64url(new Uint8Array(signature))}`,
  });
  if (typeof exchanged.access_token !== 'string' || !exchanged.access_token) {
    throw new Error('Google STS returned no access token');
  }
  const account = encodeURIComponent(config.serviceAccount);
  const identity = await postJson(network, `${googleCredentials}${account}:generateIdToken`, {
    audience: config.cloudRunAudience, includeEmail: true,
  }, exchanged.access_token);
  if (typeof identity.token !== 'string' || !identity.token) throw new Error('Google returned no ID token');
  return identity.token;
}

export async function probeCloudRun(config, network = fetch) {
  const token = await getCloudRunIdentity(config, network);
  const response = await network(new URL('/v1/ready', config.cloudRunAudience), {
    method: 'GET', headers: { 'X-Serverless-Authorization': `Bearer ${token}` },
    redirect: 'manual', signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  return response.status;
}
