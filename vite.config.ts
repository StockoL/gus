import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
// Vitest's defineConfig is Vite's, plus a `test` section: one config for both.
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { findNetworkReferences } from './scripts/networkCss.ts';
import { namespaceThemeScript } from './scripts/themeScript.ts';

/** The app serves its pages from the root of its own origin (tauri://localhost, F1). */
const BASE = '/';

/**
 * Which installation this build is for, chosen at build time (src/config/deployment.ts):
 *   development  `npm run app:dev` (io.github.stockol.notebook.dev)
 *   test         automated and manual testing (….test; disposable)
 *   production   the authoritative notebook (io.github.stockol.notebook); built only with approval
 * Builds default to `test`: an unlabelled build can never open the authoritative notebook.
 */
const KINDS = ['development', 'test', 'production'] as const;
type DeploymentKind = (typeof KINDS)[number];

function deploymentKind(command: 'build' | 'serve'): DeploymentKind {
  const requested = process.env.VITE_GUS_DEPLOYMENT;
  if (requested === undefined || requested === '') return command === 'serve' ? 'development' : 'test';
  if (!KINDS.includes(requested as DeploymentKind)) throw new Error(`VITE_GUS_DEPLOYMENT must be one of ${KINDS.join(', ')}; got "${requested}"`);
  return requested as DeploymentKind;
}

/**
 * Puts LooseLeaf's theme.js inside a <script> in <head>, so the chosen theme
 * is on <html> before the first paint. Its storage keys are rewritten to the
 * `gus.` namespace (theme, motion, sound → gus.theme, gus.motion, gus.sound):
 * every key Gus stores starts `gus.` (§2). The build fails if the script
 * changes and the keys can't be found.
 */
const THEME_SCRIPT = (() => {
  const require = createRequire(import.meta.url);
  const packageDir = dirname(require.resolve('looseleaf-ui/package.json'));
  return namespaceThemeScript(readFileSync(join(packageDir, 'dist', 'theme.js'), 'utf8'));
})();

function gusThemeScript(): Plugin {
  const script = THEME_SCRIPT;
  return {
    name: 'gus:theme-script',
    transformIndexHtml() {
      return [{ tag: 'script', children: script, injectTo: 'head-prepend' }];
    },
  };
}

/** Fails the build if any emitted stylesheet refers to the network (§10 guard). */
function noNetworkCss(): Plugin {
  return {
    name: 'gus:no-network-css',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.css')) continue;
        const found = findNetworkReferences(String(file.source));
        if (found.length) this.error(`${file.fileName} refers to the network: ${found.join(', ')}`);
      }
    },
  };
}

/**
 * Which build this is: the commit and when it was built. The app version stays
 * the same across builds, so device checks need this to know what's running.
 * CI gives GITHUB_SHA, a recorded build GUS_REVISION; otherwise git is asked, with "+changes" if the tree is dirty.
 */
function buildId(): string {
  const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
  if (process.env.GITHUB_SHA) return `${process.env.GITHUB_SHA.slice(0, 7)} ${at} UTC`;
  // scripts/build.mjs builds from an export, outside git, and names the revision.
  if (process.env.GUS_REVISION) return `${process.env.GUS_REVISION} ${at} UTC`;
  try {
    const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== '';
    return `${sha}${dirty ? '+changes' : ''} ${at} UTC`;
  } catch {
    return `unknown ${at} UTC`;
  }
}

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ command }) => {
  const kind = deploymentKind(command);
  return {
    base: BASE,
    plugins: [
      preact(),
      gusThemeScript(),
      noNetworkCss(),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __GUS_DEPLOYMENT__: JSON.stringify(kind),
      __GUS_BUILD__: JSON.stringify(buildId()),
    },
    // `npm run app:dev` loads this into the development app; this computer only, never Mep's port (5173).
    server: { host: 'localhost', port: 5174, strictPort: true },
    test: {
      // tests/rehearsal skips itself unless MEP_BACKUP is set (local only).
      include: ['src/**/*.test.{ts,tsx}', 'tests/guards/**/*.test.ts', 'tests/rehearsal/**/*.test.ts', 'tests/scale/**/*.test.ts'],
      environment: 'node',
      // Data tests use the real Rust storage core, one process and folder per test file (F1_PLAN §5.1).
      globalSetup: ['tests/setup/buildStore.ts'],
      setupFiles: ['tests/setup/store.ts'],
    },
  };
});
