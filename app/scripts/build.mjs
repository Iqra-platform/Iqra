import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const defines = {
  IQRA_GOOGLE_CLIENT_ID: process.env.IQRA_GOOGLE_CLIENT_ID,
  IQRA_ANDROID_ORIGIN: process.env.IQRA_ANDROID_ORIGIN,
  IQRA_CONFIG_ORIGIN: process.env.IQRA_CONFIG_ORIGIN,
};

if (defines.IQRA_GOOGLE_CLIENT_ID &&
    !/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(defines.IQRA_GOOGLE_CLIENT_ID)) {
  throw new Error('IQRA_GOOGLE_CLIENT_ID must be a Google OAuth client ID.');
}
for (const key of ['IQRA_ANDROID_ORIGIN', 'IQRA_CONFIG_ORIGIN']) {
  const origin = defines[key];
  if (origin) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin) {
      throw new Error(`${key} must be an HTTPS origin without a path or trailing slash.`);
    }
  }
}
for (const [key, value] of Object.entries(defines)) {
  if (value) args.push('--define', `${key}=${JSON.stringify(value)}`);
}

// The debug screen ships in Dev builds only: the Android Dev workflow sets IQRA_CHANNEL=dev, and Cloudflare Workers
// Builds sets WORKERS_CI_BRANCH (anything but `main` is a preview). Every other production build leaves it off.
const branch = process.env.WORKERS_CI_BRANCH;
const debugTools = process.env.IQRA_CHANNEL === 'dev' || (!!branch && branch !== 'main');
args.push('--define', `IQRA_DEBUG_TOOLS=${debugTools}`);
const gatewayClientId = process.env.IQRA_DEV_GATEWAY_CLIENT_ID;
if (debugTools && gatewayClientId) {
  if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(gatewayClientId)) {
    throw new Error('IQRA_DEV_GATEWAY_CLIENT_ID must be a Google OAuth client ID.');
  }
}
args.push('--define', `IQRA_DEV_GATEWAY_CLIENT_ID=${JSON.stringify(debugTools ? gatewayClientId ?? '' : '')}`);

const result = spawnSync(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', ...args], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

if (process.exitCode === 0 && process.env.GOOGLE_PICKER_API_KEY) {
  const output = args.includes('native') ? 'dist/native/browser' : 'dist/app/browser';
  writeFileSync(`${output}/drive-picker.json`, JSON.stringify({ apiKey: process.env.GOOGLE_PICKER_API_KEY }));
}
