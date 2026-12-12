// Checks an installed gus.exe against a build record (D165 obligation 3):
//   node scripts/check-installed.mjs <record.json> [installed gus.exe]
// The installed program defaults to the test installation's. Exit 0 only when
// it matches the record's packaged hash.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareInstalled } from './programHashes.mjs';

const [recordPath, installedArg] = process.argv.slice(2);
if (!recordPath) {
  console.error('usage: node scripts/check-installed.mjs <record.json> [installed gus.exe]');
  process.exit(2);
}
const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
if (!record.program) {
  console.error('the record has no program entry (not a Windows build record)');
  process.exit(2);
}
const installed = installedArg ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Gus Test', 'gus.exe');
const result = compareInstalled(fs.readFileSync(installed), record.program);
console.log(JSON.stringify({ record: path.basename(recordPath), revision: record.revision, installed, ...result }, null, 1));
if (!record.program.packaged) console.log('This record predates packaged hashes (F2 W0): only the built hash could be compared.');
process.exit(result.matches === 'packaged' ? 0 : 1);
