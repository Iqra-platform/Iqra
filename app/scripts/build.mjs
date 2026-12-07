import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const defines = {
  IQRA_GOOGLE_CLIENT_ID: process.env.IQRA_GOOGLE_CLIENT_ID,
  IQRA_ANDROID_ORIGIN: process.env.IQRA_ANDROID_ORIGIN,
  IQRA_SYNC_CONFIG_URL: process.env.IQRA_SYNC_CONFIG_URL,
};

if (defines.IQRA_GOOGLE_CLIENT_ID &&
    !/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(defines.IQRA_GOOGLE_CLIENT_ID)) {
  throw new Error('IQRA_GOOGLE_CLIENT_ID must be a Google OAuth client ID.');
}
if (defines.IQRA_ANDROID_ORIGIN) {
  const url = new URL(defines.IQRA_ANDROID_ORIGIN);
  if (url.protocol !== 'https:' || url.origin !== defines.IQRA_ANDROID_ORIGIN) {
    throw new Error('IQRA_ANDROID_ORIGIN must be an HTTPS origin without a path or trailing slash.');
  }
}

if (defines.IQRA_SYNC_CONFIG_URL && new URL(defines.IQRA_SYNC_CONFIG_URL).protocol !== 'https:') {
  throw new Error('IQRA_SYNC_CONFIG_URL must be an HTTPS URL.');
}

for (const [key, value] of Object.entries(defines)) {
  if (value) args.push('--define', `${key}=${JSON.stringify(value)}`);
}

const result = spawnSync(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', ...args], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

if (process.exitCode === 0 && process.env.GOOGLE_PICKER_API_KEY) {
  const output = args.includes('native') ? 'dist/native/browser' : 'dist/app/browser';
  writeFileSync(`${output}/drive-picker.json`, JSON.stringify({ apiKey: process.env.GOOGLE_PICKER_API_KEY }));
}
