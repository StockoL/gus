import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
// Vitest's defineConfig is Vite's, plus a `test` section: one config for both.
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { findNetworkReferences } from './scripts/networkCss.ts';
import { contentSecurityPolicy, headersFile } from './scripts/headers.ts';
import { namespaceThemeScript } from './scripts/themeScript.ts';

/**
 * Gus runs at the root of its own origin (GUS_ARCHITECTURE §2, D109): never on
 * stockol.github.io, never beside Mep.
 */
const BASE = '/';

/**
 * Which deployment this build is for, chosen at build time and never from the
 * URL (§2). It picks the database name, the notices and what's allowed:
 *   development  `npm run dev` on this computer (database gus-test)
 *   test         the stable testing origin (gus-test; disposable)
 *   preview      a throwaway branch preview (gus-preview)
 *   production   the professional trial and production (gus); built only with approval
 * Builds default to `test`: an unlabelled build can never open the authoritative notebook.
 */
const KINDS = ['development', 'test', 'preview', 'production'] as const;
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

/** Writes Cloudflare Pages' `_headers` (CSP, noindex for non-production, service-worker revalidation). */
function hostingHeaders(kind: string): Plugin {
  return {
    name: 'gus:hosting-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(kind, [THEME_SCRIPT]) });
    },
  };
}

/** HTTPS for phone testing when mkcert's files are in .cert/ (as in Mep). */
const certDir = new URL('./.cert/', import.meta.url);
const https = existsSync(new URL('cert.pem', certDir))
  ? { cert: readFileSync(new URL('cert.pem', certDir)), key: readFileSync(new URL('key.pem', certDir)) }
  : undefined;

/**
 * Which build this is: the commit and when it was built. The app version stays
 * the same across builds, so device checks need this to know what's running.
 * CI gives GITHUB_SHA; locally git is asked, with "+changes" if the tree is dirty.
 */
function buildId(): string {
  const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
  if (process.env.GITHUB_SHA) return `${process.env.GITHUB_SHA.slice(0, 7)} ${at} UTC`;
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
      hostingHeaders(kind),
      VitePWA({
        // A new version installs in the background and waits; the app decides when it takes over.
        registerType: 'prompt',
        injectRegister: false,
        pwaAssets: { config: true, overrideManifestIcons: true },
        manifest: {
          id: BASE,
          name: kind === 'production' ? 'Gus' : `Gus (${kind})`,
          short_name: kind === 'production' ? 'Gus' : 'Gus test',
          description: "A chef's notebook. Your notebook stays on your device.",
          lang: 'en-GB',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          // Literal because the manifest can't read CSS: --color-surface and
          // --color-surface-raised, light, from design/gus-tokens.json (D125).
          background_color: '#f6f3ec',
          theme_color: '#fffdf8',
        },
        workbox: {
          // Gus's own caches, never Mep's (§2).
          cacheId: 'gus',
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,txt}'],
          globIgnores: ['**/apple-splash-*'],
          navigateFallback: `${BASE}index.html`,
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __GUS_DEPLOYMENT__: JSON.stringify(kind),
      __GUS_BUILD__: JSON.stringify(buildId()),
    },
    // Its own ports, so the dev server is never Mep's origin (localhost:5173).
    server: { host: true, port: 5174, strictPort: true, https },
    // Preview serves the same Content-Security-Policy as the host, so browser tests run under it.
    preview: { host: true, port: 4174, strictPort: true, https, headers: { 'Content-Security-Policy': contentSecurityPolicy([THEME_SCRIPT]) } },
    test: {
      // tests/rehearsal skips itself unless MEP_BACKUP is set (local only).
      include: ['src/**/*.test.{ts,tsx}', 'tests/guards/**/*.test.ts', 'tests/rehearsal/**/*.test.ts'],
      environment: 'node',
      // Data tests use the real Rust storage core, one process and folder per test file (F1_PLAN §5.1).
      globalSetup: ['tests/setup/buildStore.ts'],
      setupFiles: ['tests/setup/store.ts'],
    },
  };
});
