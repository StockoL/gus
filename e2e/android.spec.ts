import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * Android packages on the emulator (F1). **Emulator evidence only: not a phone
 * or a tablet** (D158). It runs only when given the packages and the tools:
 *
 *   ANDROID_HOME=<sdk> GUS_ANDROID_APK=<test package>
 *     [GUS_ANDROID_APK_NEWER=<a newer test package>] [GUS_ANDROID_APK_DEV=<development package>]
 *     npx playwright test e2e/android.spec.ts --project=desk-1400
 *
 * The emulator starts without a window (-no-window) if none is running, and is
 * left running. Pages are driven through the WebView's DevTools socket,
 * forwarded by adb; nothing on the computer's screen changes. The checks run
 * in order and share the emulator's state.
 */
const APK = process.env.GUS_ANDROID_APK;
const NEWER = process.env.GUS_ANDROID_APK_NEWER;
const DEV_APK = process.env.GUS_ANDROID_APK_DEV;
const SDK = process.env.ANDROID_HOME ?? '';
const ADB = join(SDK, 'platform-tools', 'adb.exe');
const TEST = 'io.github.stockol.notebook.test';
const DEV = 'io.github.stockol.notebook.dev';
// Each connection gets its own local port: re-pointing one while an earlier
// connection through it is still closing leaves the new one refused.
let nextPort = 9633;

test.skip(!APK || !SDK, 'needs the emulator: set GUS_ANDROID_APK and ANDROID_HOME to run it');
test.describe.configure({ mode: 'serial' });
test.afterAll(() => {
  if (APK && SDK) adb('forward', '--remove-all');
});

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

const pid = (pkg: string) => Number(shell(`pidof ${pkg}`).split(/\s+/)[0]) || 0;

type About = { identifier: string; dataFolder: string; testHooks: boolean; version: string };
type App = Awaited<ReturnType<typeof attach>>;

/** One DevTools connection to a package's page, with evaluate and Tauri's invoke. */
async function attach(pkg: string) {
  for (let i = 0; i < 100 && !pid(pkg); i++) await pause(150);
  const running = pid(pkg);
  if (!running) throw new Error(`${pkg} did not start`);
  // A page that is still starting can list itself and then refuse the
  // connection, so the whole connection is retried.
  let socket: WebSocket | null = null;
  for (let tries = 0; tries < 20 && !socket; tries++) {
    const port = nextPort++;
    adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${running}`);
    let target: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 100 && !target; i++) {
      target = await fetch(`http://127.0.0.1:${port}/json`)
        .then((r) => r.json() as Promise<{ type: string; url: string; webSocketDebuggerUrl: string }[]>)
        .then((list) => list.find((t) => t.type === 'page' && !t.url.startsWith('about:')))
        .catch(() => undefined);
      if (!target) await pause(200);
    }
    if (!target) throw new Error('no page to drive');
    const attempt = new WebSocket(target.webSocketDebuggerUrl);
    socket = await new Promise<WebSocket | null>((ok) => {
      attempt.onopen = () => ok(attempt);
      attempt.onerror = () => ok(null);
    });
    if (!socket) await pause(500);
  }
  if (!socket) throw new Error('DevTools refused');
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
  const open = async (path: string) => {
    await evaluate(`location.assign(location.origin + ${JSON.stringify(path)})`);
    await pause(500);
    for (let i = 0; i < 100 && !(await evaluate<boolean>(`!!document.querySelector('main#main h1') && location.pathname.endsWith(${JSON.stringify(path)}) && !document.body.textContent?.includes('Opening…')`).catch(() => false)); i++) await pause(150);
  };
  const meta = async (key: string) => (await invoke<{ json: { value: unknown } } | null>('store', { message: { op: 'get', name: 'gus', table: 'meta', key } }))?.json.value;
  const putMeta = (key: string, value: unknown) => invoke('store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key, value } }] } } });
  return { evaluate, invoke, shows, press, open, meta, putMeta, pid: running, close: () => socket.close() };
}

async function launch(pkg: string): Promise<App> {
  shell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);
  return attach(pkg);
}

async function stop(pkg: string) {
  shell(`am force-stop ${pkg}`);
  for (let i = 0; i < 50 && pid(pkg); i++) await pause(100);
}

/** What later checks compare with. */
let first: { about: About; identity: unknown; clock: { boot: string; up: number } };

test('the Android test package keeps its own notebook, survives being killed, backs up, and can’t reach other apps’ files', async () => {
  test.setTimeout(600_000);
  await emulator();
  expect(adb('install', '-r', APK!)).toContain('Success');
  await stop(TEST);
  shell(`pm clear ${TEST}`);

  let app = await launch(TEST);
  const about = await app.invoke<About>('about');
  expect(about.identifier).toBe(TEST);
  expect(about.testHooks).toBe(true);
  expect(about.dataFolder).toContain(`/${TEST}/`);
  const identity = await app.invoke<{ installationId: string }>('store', { message: { op: 'installation' } });
  const clock = await app.invoke<{ wall: number; up: number; boot: string }>('moment');
  expect(clock.boot, 'the boot is known from Android’s boot count').toMatch(/^a\d+$/);
  first = { about, identity, clock };

  // Durable once committed: killed outright straight after, then reopened.
  await app.putMeta('android-check', 'kept after a kill');
  app.close();
  shell(`kill -9 ${pid(TEST)}`);
  for (let i = 0; i < 50 && pid(TEST); i++) await pause(100);
  app = await launch(TEST);
  expect(await app.meta('android-check')).toBe('kept after a kill');
  expect(await app.invoke('store', { message: { op: 'installation' } })).toEqual(identity);
  const later = await app.invoke<{ boot: string; up: number }>('moment');
  expect(later.boot).toBe(clock.boot);
  expect(later.up).toBeGreaterThan(clock.up);

  // A backup through the storage core into the app's own folder (the test
  // build answers the dialog), then the check reads it back.
  await app.open('/settings');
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
  expect(shell(`run-as ${TEST} ls /data/data/com.android.settings`)).toMatch(/Permission denied/);
  expect(shell(`run-as ${TEST} ls /data/data/${TEST}`)).not.toMatch(/Permission denied/);
  // And the core uses only a file the chef chose: another path is refused.
  const refused = await app
    .invoke('store', { message: { op: 'readBackup', request: { path: `${root}/not-chosen.zip`, maxSchema: 99, tables: [] } } })
    .then(() => 'ok', (error: Error) => error.message);
  expect(refused).toMatch(/not-chosen/);

  app.close();
  console.log(`Android (emulator): ${about.identifier} ${about.version}, boot ${clock.boot}, data in ${about.dataFolder}`);
});

test('a newer test package installed over it keeps the notebook and the installation identity (F1-11, emulator)', async () => {
  test.skip(!NEWER, 'set GUS_ANDROID_APK_NEWER to a newer test package');
  test.setTimeout(300_000);
  await stop(TEST);
  expect(adb('install', '-r', NEWER!)).toContain('Success');
  const app = await launch(TEST);
  const about = await app.invoke<About>('about');
  expect(about.version, 'the newer version is running').not.toBe(first.about.version);
  expect(about.dataFolder).toBe(first.about.dataFolder);
  expect(await app.meta('android-check')).toBe('kept after a kill');
  expect(await app.invoke('store', { message: { op: 'installation' } })).toEqual(first.identity);
  app.close();
  console.log(`Android update in place (emulator): ${first.about.version} → ${about.version}`);
});

test('the development package sits beside the test one, and neither can reach the other’s notebook (F1-12, emulator)', async () => {
  test.skip(!DEV_APK, 'set GUS_ANDROID_APK_DEV to a development package');
  test.setTimeout(300_000);
  expect(adb('install', '-r', DEV_APK!)).toContain('Success');
  await stop(DEV);
  shell(`pm clear ${DEV}`);
  const dev = await launch(DEV);
  const devAbout = await dev.invoke<About>('about');
  expect(devAbout.identifier).toBe(DEV);
  expect(devAbout.testHooks).toBe(false);
  expect(devAbout.dataFolder).toContain(`/${DEV}/`);
  await dev.putMeta('whose', 'development');
  const devIdentity = await dev.invoke('store', { message: { op: 'installation' } });
  expect(devIdentity).not.toEqual(first.identity);
  dev.close();
  await stop(DEV);

  // Attempted access in both directions, as each package's own user.
  const devNotebook = `${devAbout.dataFolder}/gus.sqlite`;
  const testNotebook = `${first.about.dataFolder}/gus.sqlite`;
  expect(shell(`run-as ${TEST} ls ${devAbout.dataFolder}`)).toMatch(/Permission denied/);
  expect(shell(`run-as ${TEST} cat ${devNotebook}`)).toMatch(/Permission denied/);
  expect(shell(`run-as ${DEV} ls ${first.about.dataFolder}`)).toMatch(/Permission denied/);
  expect(shell(`run-as ${DEV} cat ${testNotebook}`)).toMatch(/Permission denied/);

  // The test package's core, even handed the development notebook as if the
  // chef had chosen it, can't open it: the operating system refuses.
  const app = await launch(TEST);
  await app.invoke('test_choose_next', { path: devNotebook });
  const chosen = await app.invoke<string | null>('choose_file', { purpose: 'openBackup' });
  expect(chosen).toBe(devNotebook);
  // The error is caught in the page, so its text comes back whole.
  const request = { message: { op: 'readBackup', request: { path: devNotebook, maxSchema: 99, tables: [] } } };
  const attempt = await app.evaluate<string>(
    `window.__TAURI_INTERNALS__.invoke('store', ${JSON.stringify(request)}).then(() => 'read', (e) => typeof e === 'string' ? e : JSON.stringify(e))`,
  );
  expect(attempt).not.toBe('read');
  expect(attempt).not.toMatch(/not-chosen/);
  // Refused by the operating system, not read and found not to be a backup.
  // Android 11 and later hide other apps' data folders from each app, so the
  // file, which is there (seen as the development package's own user), is
  // "not there" for the test package.
  expect(shell(`run-as ${DEV} ls notebook/gus.sqlite`)).toBe('notebook/gus.sqlite');
  expect(attempt).toMatch(/not-found|denied|permission|os error 13/i);
  expect(await app.meta('whose')).toBeUndefined();
  app.close();

  // And each notebook still holds only its own.
  const again = await launch(DEV);
  expect(await again.meta('whose')).toBe('development');
  expect(await again.meta('android-check')).toBeUndefined();
  again.close();
  await stop(DEV);
  console.log(`Android side by side (emulator): ${TEST} and ${DEV}; cross access refused: ${attempt.slice(0, 120)}`);
});

test('when the page’s process is killed, the app reopens itself up to three times a minute, then stays closed (F1-9, emulator)', async () => {
  test.setTimeout(300_000);
  // Killing WebView's renderer needs root on the emulator (it runs as its own isolated user).
  adb('root');
  adb('wait-for-device');
  for (let i = 0; i < 30 && !shell('id').includes('uid=0'); i++) await pause(500);
  await stop(TEST);
  shell(`run-as ${TEST} rm -f shared_prefs/gus-restart.xml`);
  let app = await launch(TEST);
  const renderer = () => shell(`ps -A -o PID,NAME | grep -E 'sandboxed_process|webview:' | grep -v grep`).split('\n').map((l) => Number(l.trim().split(/\s+/)[0])).filter(Boolean);
  const pids: number[] = [app.pid];
  for (let round = 1; round <= 3; round++) {
    const before = pid(TEST);
    for (const r of renderer()) shell(`kill -9 ${r}`);
    let after = 0;
    for (let i = 0; i < 100; i++) {
      after = pid(TEST);
      if (after && after !== before) break;
      await pause(150);
    }
    expect(after, `reopened after page failure ${round}`).not.toBe(before);
    app.close();
    app = await attach(TEST);
    pids.push(app.pid);
    expect(await app.evaluate<boolean>(`!!document.querySelector('main')`)).toBe(true);
  }
  // The fourth in a minute: the app ends and doesn't reopen.
  app.close();
  for (const r of renderer()) shell(`kill -9 ${r}`);
  await pause(6000);
  expect(pid(TEST), 'stays closed after the fourth failure in a minute').toBe(0);
  const log = shell(`logcat -d -s GusRestart:W`);
  expect(log).toMatch(/4 in a minute/);
  adb('unroot');
  console.log(`Android renderer recovery (emulator): processes ${pids.join(' → ')}, then closed`);
});
