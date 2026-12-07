#!/usr/bin/env node
/**
 * Verifies a deployed Gus testing origin (C1 review §2). Read-only: it loads
 * the site in a fresh, throwaway Chrome profile and never touches Mep.
 *
 *   node scripts/verify-deployment.mjs https://gus-test.pages.dev <commit>
 *
 * Checks, each reported pass or fail:
 *   0. the running build is <commit> (required; waits up to about 3 minutes for it to arrive)
 *   1. the stable testing origin: HTTPS, not Mep's origin, the test build
 *   2. the gus-test database is the one in use, and only gus databases exist
 *   3. service worker scope and caches are Gus's own
 *   4. offline launch after the first visit, fonts from the cache
 *   5. isolation from Mep: different origin; Mep's site still answers as Mep
 *   6. security headers (CSP with connect-src 'self', nosniff, referrer, noindex, sw.js revalidated)
 *   7. deployment artefacts: only app assets; no backups, data files or fixtures
 * Prints a summary for DEVICE_CHECKS.md / the C1 record. Exit code 1 if anything fails.
 */
import { chromium } from '@playwright/test';
import { waitForBuild } from './buildIdentity.ts';
import { looksLikeNotebookData } from './deploymentData.ts';

const origin = (process.argv[2] ?? 'https://gus-test.pages.dev').replace(/\/$/, '');
const commit = process.argv[3] ?? '';
const MEP = 'https://stockol.github.io/mep-chef-notebook/';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
};

// ─── Which build it is ─────────────────────────────────────────────────────
// Read from the app as it runs, in a fresh profile each time (no service worker or cache to answer for it).
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
const runningBuild = async () => {
  const fresh = await browser.newContext();
  try {
    const settings = await fresh.newPage();
    await settings.goto(`${origin}/settings`);
    return (await settings.getByTestId('build-id').textContent({ timeout: 10_000 })) ?? '';
  } finally {
    await fresh.close();
  }
};
const build = await waitForBuild(runningBuild, commit, { attempts: commit ? 12 : 1, pause: () => new Promise((r) => setTimeout(r, 15_000)) });
check('0. the running build is the intended commit', build.ok, `wanted ${commit.slice(0, 7) || 'a commit (none was given)'}, running ${build.shown}, after ${build.attempts} attempt(s)`);

// ─── Over HTTP ────────────────────────────────────────────────────────────
const url = new URL(origin);
check('1. served over HTTPS', url.protocol === 'https:', url.protocol);
check('1. not Mep’s origin', url.host !== 'stockol.github.io', url.host);

const home = await fetch(`${origin}/`);
const headers = home.headers;
check('1. the site answers', home.ok, `status ${home.status}`);
const csp = headers.get('content-security-policy') ?? '';
check('6. Content-Security-Policy keeps network calls on this origin', csp.includes("connect-src 'self'") && csp.includes("default-src 'self'") && !csp.includes('unsafe-inline'), csp.slice(0, 80));
check('6. X-Content-Type-Options: nosniff', headers.get('x-content-type-options') === 'nosniff');
check('6. Referrer-Policy: no-referrer', headers.get('referrer-policy') === 'no-referrer');
check('6. X-Robots-Tag: noindex (test build)', (headers.get('x-robots-tag') ?? '').includes('noindex'));
const sw = await fetch(`${origin}/sw.js`);
check('6. sw.js is always revalidated', (sw.headers.get('cache-control') ?? '').includes('no-cache'), sw.headers.get('cache-control') ?? 'none');
const manifest = await (await fetch(`${origin}/manifest.webmanifest`)).json();
check('1. manifest is the test build', manifest.name === 'Gus (test)' && manifest.scope === '/', `${manifest.name}, scope ${manifest.scope}`);

// Artefacts: everything the service worker precaches, plus paths that must not exist.
const swText = await sw.text();
const precached = [...swText.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
const allowed = /\.(js|css|html|svg|png|ico|woff2|txt|webmanifest)$/;
const odd = precached.filter((p) => !allowed.test(p));
check('7. only app assets are precached', odd.length === 0 && precached.length > 0, odd.length ? odd.join(', ') : `${precached.length} files`);
let suspicious = [];
for (const path of precached.filter((p) => /\.(js|css|html|txt)$/.test(p))) {
  const text = await (await fetch(`${origin}/${path}`)).text();
  // Data, not code (see deploymentData.ts).
  if (looksLikeNotebookData(text)) suspicious.push(path);
}
check('7. no backup or notebook data inside the assets', suspicious.length === 0, suspicious.join(', '));
for (const path of ['/src/data/mepImport/fixtures/mep-v14-synthetic.zip', '/tests/mep-fixtures/generate.ps1', '/design/gus-tokens.json', '/docs/gus/GUS.md']) {
  const response = await fetch(`${origin}${path}`);
  const type = response.headers.get('content-type') ?? '';
  // Unknown paths fall back to the app's index.html (single-page app): that's fine; a real file isn't.
  check(`7. not deployed: ${path}`, !response.ok || type.includes('text/html'), `${response.status} ${type}`);
}

const mep = await fetch(`${MEP}manifest.webmanifest`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
check('5. Mep’s site still answers as Mep', mep?.short_name === 'Mep', mep ? mep.name : 'no answer');

// ─── In a browser ─────────────────────────────────────────────────────────
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
page.on('pageerror', (e) => problems.push(e.message));
try {
  await page.goto(`${origin}/settings`);
  await page.locator('main#main h1').waitFor();
  check('1. Settings shows the test build', (await page.getByTestId('deployment').textContent()) === 'test');
  check('2. the notebook database is gus-test', (await page.getByTestId('database').textContent()) === 'gus-test');
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.reload();
  await page.locator('main#main h1').waitFor();
  const state = await page.evaluate(async () => ({
    scope: (await navigator.serviceWorker.getRegistration())?.scope ?? '',
    controlled: Boolean(navigator.serviceWorker.controller),
    caches: await caches.keys(),
    databases: (await indexedDB.databases()).map((d) => d.name ?? ''),
    keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)],
  }));
  check('3. the service worker’s scope is this origin’s root', state.scope === `${origin}/` && state.controlled, state.scope);
  check('3. every cache is Gus’s', state.caches.length > 0 && state.caches.every((c) => c.startsWith('gus')), state.caches.join(', '));
  check('2. only gus databases exist, and gus-test is one', state.databases.includes('gus-test') && state.databases.every((d) => d.startsWith('gus')), state.databases.join(', '));
  check('2. every stored key starts gus.', state.keys.every((k) => k.startsWith('gus.')), state.keys.join(', ') || 'none yet');

  await context.setOffline(true);
  await page.reload();
  await page.locator('main#main h1').waitFor({ timeout: 10_000 });
  await page.goto(`${origin}/journal`);
  await page.locator('main#main h1').waitFor({ timeout: 10_000 });
  const offline = await page.evaluate(async () => {
    await document.fonts.ready;
    return { heading: document.querySelector('main h1')?.textContent, fonts: document.fonts.check('16px "DM Sans"') && document.fonts.check('32px "Newsreader"') };
  });
  check('4. opens and navigates offline', offline.heading === 'Journal', offline.heading ?? 'nothing');
  check('4. fonts load offline, from the cache', offline.fonts);
  await context.setOffline(false);
  check('6. no console errors or CSP violations', problems.length === 0, problems.slice(0, 3).join(' | '));
} catch (error) {
  check('browser checks ran to the end', false, error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed: ${origin} at ${new Date().toISOString()}`);
process.exit(failed.length ? 1 : 0);
