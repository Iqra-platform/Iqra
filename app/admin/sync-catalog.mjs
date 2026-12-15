import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';

if (!process.argv[2]) throw new Error('Pass the backend packages/contracts/limits.ts path.');
const { limits } = await import(pathToFileURL(resolve(process.argv[2])).href);
const fields = Object.entries(limits).map(([key, value]) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
writeFileSync(new URL('./settings-catalog.json', import.meta.url), '{\n' + fields.join(',\n') + '\n}\n');
