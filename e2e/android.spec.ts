import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * The Android test package on the emulator (F1, emulator evidence only: not a
 * phone or tablet). It runs only when given the APK and the Android tools:
 *
 *   GUS_ANDROID_APK=<…app-universal-debug.apk> ANDROID_HOME=<sdk> npx playwright test e2e/android.spec.ts --project=desk-1400
 *
 * The emulator starts without a window (-no-window) if none is running, and is
 * left running for the next check. The page is driven through the WebView's
 * DevTools socket, forwarded by adb; nothing on the computer's screen changes.
 */
const APK = process.env.GUS_ANDROID_APK;
const SDK = process.env.ANDROID_HOME ?? '';
const ADB = join(SDK, 'platform-tools', 'adb.exe');
const PACKAGE = 'io.github.stockol.notebook.test';
const PORT = 9633;

test.skip(!APK || !SDK, 'needs the emulator: set GUS_ANDROID_APK and ANDROID_HOME to run it');

const adb = (...args: string[]) => execFileSync(ADB, args, { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const shell = (command: string) => {
  try {
    return adb('shell', command);
  } catch (error) {
    return String((error as { stdout?: string; stderr?: string }).stdout ?? '') + String((error as { stderr?: string }).stderr ?? '');
  }
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function emulator() {
  if (adb('devices').split('\n').some((line) => /^emulator-\d+\s+device/.test(line))) return;
  const child = spawn(join(SDK, 'emulator', 'emulator.exe'), ['-avd', process.env.GUS_AVD ?? 'gus', '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot-save'], { windowsHide: true, detached: true, stdio: 'ignore' });
  child.unref();
  adb('wait-for-device');
  for (let i = 0; i < 240 && shell('getprop sys.boot_completed') !== '1'; i++) await pause(1000);
}

const pid = () => Number(shell(`pidof ${PACKAGE}`).split(/\s+/)[0]) || 0;

/** One DevTools connection to the app's page, with evaluate and Tauri's invoke. */
async function attach() {
  for (let i = 0; i < 100 && !pid(); i++) await pause(150);
  if (!pid()) throw new Error('the app did not start');
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid()}`);
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 100 && !target; i++) {
    target = await fetch(`http://127.0.0.1:${PORT}/json`)
      .then((r) => r.json() as Promise<{ type: string; url: string; webSocketDebuggerUrl: string }[]>)
      .then((list) => list.find((t) => t.type === 'page' && !t.url.startsWith('about:')))
      .catch(() => undefined);
    if (!target) await pause(200);
  }
  if (!target) throw new Error('no page to drive');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = () => fail(new Error('DevTools refused'));
  });
  let next = 0;
  const waiting = new Map<number, (message: { result?: { result?: { value?: unknown }; exceptionDetails?: unknown }; error?: unknown }) => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const evaluate = <T>(expression: string) =>
    new Promise<T>((ok, fail) => {
      const id = ++next;
      waiting.set(id, (m) => (m.error || m.result?.exceptionDetails ? fail(new Error(JSON.stringify(m.error ?? m.result?.exceptionDetails).slice(0, 400))) : ok(m.result?.result?.value as T)));
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  for (let i = 0; i < 100 && !(await evaluate<boolean>(`'__TAURI_INTERNALS__' in window && !!document.querySelector('main')`).catch(() => false)); i++) await pause(150);
  const invoke = <T>(command: string, args: Record<string, unknown> = {}) =>
    evaluate<T>(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})`);
  /** The text of the first status or alert that matches, waiting for it. */
  const shows = async (pattern: RegExp) => {
    for (let i = 0; i < 100; i++) {
      const texts = await evaluate<string[]>(`[...document.querySelectorAll('[role=status],[role=alert]')].map((e) => e.textContent ?? '')`);
      const found = texts.find((t) => pattern.test(t));
      if (found) return found;
      await pause(150);
    }
    throw new Error(`never showed ${pattern}`);
  };
  const press = (name: string) =>
    evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent?.trim() === ${JSON.stringify(name)}); if (!b) throw new Error('no button ' + ${JSON.stringify(name)}); b.click(); })()`);
  return { evaluate, invoke, shows, press, close: () => socket.close() };
}

async function launch() {
  shell(`monkey -p ${PACKAGE} -c android.intent.category.LAUNCHER 1`);
  return attach();
}

test('the Android test package keeps its own notebook, survives being killed, backs up, and can’t reach other apps’ files', async () => {
  test.setTimeout(600_000);
  await emulator();
  expect(adb('install', '-r', APK!)).toContain('Success');
  shell(`am force-stop ${PACKAGE}`);
  shell(`pm clear ${PACKAGE}`);

  let app = await launch();
  const about = await app.invoke<{ identifier: string; dataFolder: string; testHooks: boolean; version: string }>('about');
  expect(about.identifier).toBe(PACKAGE);
  expect(about.testHooks).toBe(true);
  expect(about.dataFolder).toContain(`/${PACKAGE}/`);
  const identity = await app.invoke<{ installationId: string }>('store', { message: { op: 'installation' } });
  const clock = await app.invoke<{ wall: number; up: number; boot: string }>('moment');
  expect(clock.boot, 'the boot is known from Android’s boot count').toMatch(/^a\d+$/);

  // Durable once committed: killed outright straight after, then reopened.
  await app.invoke('store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key: 'android-check', value: 'kept after a kill' } }] } } });
  app.close();
  shell(`kill -9 ${pid()}`);
  for (let i = 0; i < 50 && pid(); i++) await pause(100);
  app = await launch();
  expect((await app.invoke<{ json: { value: string } }>('store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'android-check' } })).json.value).toBe('kept after a kill');
  expect(await app.invoke('store', { message: { op: 'installation' } })).toEqual(identity);
  const later = await app.invoke<{ boot: string; up: number }>('moment');
  expect(later.boot).toBe(clock.boot);
  expect(later.up).toBeGreaterThan(clock.up);

  // A backup through the storage core into the app's own folder (the test
  // build answers the dialog), then the check reads it back.
  await app.evaluate(`location.assign(location.origin + '/settings')`);
  await pause(500);
  for (let i = 0; i < 100 && !(await app.evaluate<boolean>(`!!document.querySelector('main#main h1') && location.pathname.endsWith('/settings') && !document.body.textContent?.includes('Opening…')`).catch(() => false)); i++) await pause(150);
  const root = about.dataFolder.replace(/\/notebook\/?$/, '');
  const saved = `${root}/backup-check.zip`;
  await app.invoke('test_choose_next', { path: saved });
  await app.press('Back up now');
  expect(await app.shows(/Backup saved as backup-check\.zip/)).toMatch(/in \d+\.\d s/);
  await app.invoke('test_choose_next', { path: saved });
  await app.press('Check a saved backup');
  await app.shows(/backup-check\.zip is complete and can be restored/);

  // Attempted access across apps, as the test package's own user: Android's
  // sandbox refuses it whatever the app asks for.
  expect(shell(`run-as ${PACKAGE} ls /data/data/com.android.settings`)).toMatch(/Permission denied/);
  expect(shell(`run-as ${PACKAGE} ls /data/data/${PACKAGE}`)).not.toMatch(/Permission denied/);
  // And the core uses only a file the chef chose: another path is refused.
  const refused = await app
    .invoke('store', { message: { op: 'readBackup', request: { path: `${root}/not-chosen.zip`, maxSchema: 99, tables: [] } } })
    .then(() => 'ok', (error: Error) => error.message);
  expect(refused).toMatch(/not-chosen/);

  app.close();
  console.log(`Android (emulator): ${about.identifier} ${about.version}, boot ${clock.boot}, data in ${about.dataFolder}`);
});
