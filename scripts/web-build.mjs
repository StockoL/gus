// Builds the app's pages for one installation kind (src/config/deployment.ts):
//   node scripts/web-build.mjs <development|test|production>
// Tauri runs this before it bundles (src-tauri/tauri*.conf.json → beforeBuildCommand),
// so the pages and the installation's identifier always agree.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const kind = process.argv[2];
if (!['development', 'test', 'production'].includes(kind)) {
  console.error('usage: node scripts/web-build.mjs <development|test|production>');
  process.exit(1);
}
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
execFileSync(process.execPath, [vite, 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_GUS_DEPLOYMENT: kind },
});
