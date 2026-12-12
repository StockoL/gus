import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { KEPT_DATA_REFUSAL, keptDataPresent, TEST_INSTALLATION_FOLDER } from './keptData';

/**
 * Installing and updating in place on Windows (F1-11, W8.1), with recorded
 * test installers. This installs software for the current user, so it runs
 * only when asked:
 *
 *   GUS_INSTALL_OLD=<older test installer> GUS_INSTALL_NEW=<newer test installer> npx playwright test e2e/install.spec.ts --project=desk-1400
 *
 * It uses the test installation (io.github.stockol.notebook.test) and its own
 * data folder, never production's, and uninstalls and removes both at the end.
 * The app runs off-screen (the test build's GUS_QUIET), so nothing appears.
 */
const OLD = process.env.GUS_INSTALL_OLD;
const NEW = process.env.GUS_INSTALL_NEW;
const LOCAL = process.env.LOCALAPPDATA!;
const INSTALLED = join(LOCAL, 'Gus Test');
const DATA = TEST_INSTALLATION_FOLDER;

test.skip(!OLD || !NEW, 'installs software: set GUS_INSTALL_OLD and GUS_INSTALL_NEW to run it');
// Never against retained manual-session data: refused, not run (D165 obligation 4).
test.skip(keptDataPresent(), KEPT_DATA_REFUSAL);

function silently(file: string, args: string[] = []) {
  execFileSync(file, ['/S', ...args], { windowsHide: true, stdio: 'ignore' });
}

type Running = { child: ChildProcess; browser: Browser; page: Page; webview: string };

async function start(port: number): Promise<Running> {
  const webview = mkdtempSync(join(tmpdir(), 'gus-install-webview-'));
  // The installed app must find its own data folder, so no GUS_DATA_DIR at all
  // (an empty one would still name a folder).
  const { GUS_DATA_DIR: _ignored, ...env } = process.env;
  const child = spawn(join(INSTALLED, 'gus.exe'), [], {
    stdio: 'ignore',
    windowsHide: true,
    env: { ...env, GUS_QUIET: '1', WEBVIEW2_USER_DATA_FOLDER: webview, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  });
  let browser: Browser | null = null;
  for (let i = 0; i < 80 && !browser; i++) {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
    if (!browser) await new Promise((r) => setTimeout(r, 250));
  }
  if (!browser) throw new Error('the installed app did not start');
  const context = browser.contexts()[0]!;
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  await page.waitForFunction(() => '__TAURI_INTERNALS__' in window);
  await page.waitForSelector('main');
  return { child, browser, page, webview };
}

const call = <T>(page: Page, command: string, args: Record<string, unknown> = {}) =>
  page.evaluate(([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(c, a), [command, args] as const) as Promise<T>;

async function quit(r: Running) {
  void call(r.page, 'test_close_window', { label: 'main' }).catch(() => undefined);
  await Promise.race([new Promise((done) => r.child.once('exit', done)), new Promise((done) => setTimeout(done, 15_000))]);
  if (r.child.exitCode === null && r.child.pid) execFileSync('taskkill', ['/T', '/F', '/PID', String(r.child.pid)], { stdio: 'ignore', windowsHide: true });
  await r.browser.close().catch(() => undefined);
  // WebView2's own processes let go of their folder a moment after the app exits.
  // Removing it is housekeeping, not part of the check, so a folder still held
  // after 15 s is reported rather than failing the test.
  try {
    rmSync(r.webview, { recursive: true, force: true, maxRetries: 30, retryDelay: 500 });
  } catch {
    console.warn(`left behind (still in use): ${r.webview}`);
  }
}

test('an installed test build updates in place and keeps its notebook and identity', async () => {
  test.setTimeout(240_000);
  expect(existsSync(DATA), `the test installation's folder must start empty: ${DATA}`).toBe(false);
  try {
    silently(OLD!);
    const first = await start(9701);
    const before = await call<{ version: string; dataFolder: string }>(first.page, 'about');
    expect(before.dataFolder.toLowerCase().startsWith(DATA.toLowerCase()), `the installed test build keeps its notebook in ${DATA}`).toBe(true);
    await call(first.page, 'store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key: 'install-check', value: 'kept across the update' } }] } } });
    const identity = await call<{ installationId: string }>(first.page, 'store', { message: { op: 'installation' } });
    const notebook = await call<{ json: { value: unknown } }>(first.page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'notebook' } });
    await quit(first);

    silently(NEW!);
    const second = await start(9702);
    const after = await call<{ version: string; dataFolder: string }>(second.page, 'about');
    expect(after.version, 'the newer version is running').not.toBe(before.version);
    expect(after.dataFolder).toBe(before.dataFolder);
    expect((await call<{ json: { value: string } }>(second.page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'install-check' } })).json.value).toBe('kept across the update');
    expect(await call(second.page, 'store', { message: { op: 'installation' } })).toEqual(identity);
    expect((await call<{ json: { value: unknown } }>(second.page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'notebook' } })).json.value).toEqual(notebook.json.value);
    await quit(second);
    console.log(`W8.1: ${before.version} → ${after.version}, data kept in ${after.dataFolder}`);
  } finally {
    if (existsSync(join(INSTALLED, 'uninstall.exe'))) silently(join(INSTALLED, 'uninstall.exe'));
    // The NSIS uninstaller runs a copy of itself and returns at once, so wait
    // for it to finish before saying the installation is gone.
    for (let i = 0; i < 60 && existsSync(INSTALLED); i++) await new Promise((r) => setTimeout(r, 500));
    rmSync(DATA, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
  expect(existsSync(INSTALLED), 'uninstalled').toBe(false);
  expect(existsSync(DATA), 'the test installation’s folder removed').toBe(false);
});
