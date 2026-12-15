/**
 * The app under test (F1): each test starts the Windows test build with an
 * empty data folder of its own, off-screen (GUS_QUIET), and drives its window
 * over WebView2's debugging port, so the journeys run against the real
 * storage core, IPC and WebView2, not a browser imitation of them.
 *
 *   GUS_APP  the test build to run (default: src-tauri/target/release/gus.exe,
 *            made by `npm run app:build:test`).
 *
 * It refuses anything but a test build (identifier ….test, test hooks on), so
 * it can never touch a development or production notebook.
 *
 * Phone widths are the viewport only: WebView2 here is a desktop engine, so
 * touch and the phone user agent aren't emulated. Phones are checked on the
 * Android build (F1_PLAN Â§5.9, D158).
 */

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { refuseKeptData } from './keptData';
import { RUN_DIR } from './runDir';

/** The journey running now, as a short file name ("app" outside a journey). */
function journeyName(): string {
  try {
    const info = base.info();
    return `${info.project.name}-${info.title}`.replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 80);
  } catch {
    return 'app';
  }
}

export { expect } from '@playwright/test';
export type { BrowserContext, Locator, Page } from '@playwright/test';

const APP = process.env.GUS_APP ?? fileURLToPath(new URL('../src-tauri/target/release/gus.exe', import.meta.url));

/** What the app says about itself (src-tauri/src/lib.rs â†’ about). */
type About = { identifier: string; version: string; dataFolder: string; testHooks: boolean };

type Running = {
  child: ChildProcess;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  data: string;
  ownFolder: boolean;
  /** The debugging port: a new connection sees pages afresh (Playwright keeps a crashed page crashed). */
  port: number;
  /** Starts the app again on the same data folder, once this run has ended (or ends it), and returns its first page. */
  relaunch: () => Promise<Page>;
};

let nextPort = 9400 + (process.pid % 200) * 3;

/**
 * The launch trace (F10 worker diagnostic, `reports/F10-WORKER-DIAGNOSTIC.md`
 * phase 1): each step of starting, connecting to and ending the app, appended
 * synchronously to `<run>/launch-trace.log`, so the last line written before
 * the worker ends abruptly still says which step and attempt was under way.
 * One line per event: time, worker pid, event, details.
 */
function trace(event: string, details: Record<string, unknown> = {}): void {
  try {
    mkdirSync(RUN_DIR, { recursive: true });
    appendFileSync(join(RUN_DIR, 'launch-trace.log'), `${new Date().toISOString()} worker=${process.pid} ${event} ${JSON.stringify(details)}\n`);
  } catch {
    // Tracing never fails a journey.
  }
}

/**
 * `ownFolder`: the test installation's own data folder, the one Windows gives
 * its identifier (…\AppData\Local\io.github.stockol.notebook.test), instead of
 * an empty temporary one. Only the isolation journey uses it.
 */
async function launch(ownFolder = false, existing?: string): Promise<Running> {
  if (ownFolder) refuseKeptData();
  const data = existing ?? mkdtempSync(join(tmpdir(), 'gus-e2e-'));
  const port = nextPort++;
  // What the app writes (a panic, say) goes to a log in this run's folder, named for the journey.
  mkdirSync(join(RUN_DIR, 'app-logs'), { recursive: true });
  const log = openSync(join(RUN_DIR, 'app-logs', `app-${port}-${journeyName()}.log`), 'w');
  const child = spawn(APP, [], {
    stdio: ['ignore', log, log],
    // Never a console window on the screen (Windows would show one per launch).
    windowsHide: true,
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GUS_DATA_DIR')),
      ...(ownFolder ? {} : { GUS_DATA_DIR: join(data, 'notebook') }),
      GUS_QUIET: '1',
      WEBVIEW2_USER_DATA_FOLDER: join(data, 'webview'),
      // A synthetic microphone (a tone), never the real one, and no permission prompt on the screen (F3.3).
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
    },
  });
  const journey = journeyName();
  trace('spawned', { journey, port, app: child.pid });
  child.once('exit', (code, signal) => trace('app-exit', { journey, port, app: child.pid, code, signal }));
  let browser: Browser | null = null;
  for (let i = 0; i < 80 && !browser; i++) {
    trace('connect-try', { port, attempt: i });
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      trace('connected', { port, attempt: i });
    } catch (e) {
      trace('connect-failed', { port, attempt: i, error: String((e as Error).message ?? e).split('\n')[0] });
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!browser) {
    trace('connect-gave-up', { port });
    throw new Error(`The test app didn't open its debugging port (${APP})`);
  }
  const context = browser.contexts()[0]!;
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  trace('page', { port });
  await page.waitForFunction(() => '__TAURI_INTERNALS__' in window);
  const about = await invoke<About>(page, 'about');
  trace('ready', { port });
  if (!about.testHooks || !about.identifier.endsWith('.test')) throw new Error(`Not a test build: ${JSON.stringify(about)}`);
  const running: Running = {
    child,
    browser,
    context,
    page: await prepare(page),
    data,
    ownFolder,
    port,
    relaunch: async () => {
      await end(running);
      const next = await launch(ownFolder, data);
      Object.assign(running, { child: next.child, browser: next.browser, context: next.context, page: next.page, port: next.port });
      return running.page;
    },
  };
  return running;
}

/** Ends the app (if it hasn't ended by itself), keeping its data. */
async function end(running: Running): Promise<void> {
  trace('end', { port: running.port, app: running.child.pid });
  await running.browser.close().catch(() => undefined);
  if (running.child.exitCode === null && running.child.signalCode === null) {
    // Give it a moment to finish on its own (after its last window closed), then end the whole tree.
    await Promise.race([new Promise((r) => running.child.once('exit', r)), new Promise((r) => setTimeout(r, 10_000))]);
  }
  if (running.child.exitCode === null && running.child.pid) {
    try {
      execFileSync('taskkill', ['/T', '/F', '/PID', String(running.child.pid)], { stdio: 'ignore', windowsHide: true });
    } catch {
      // already gone
    }
  }
}

async function stop(running: Running): Promise<void> {
  trace('stop', { port: running.port, app: running.child.pid });
  await running.browser.close().catch(() => undefined);
  // WebView2 starts processes of its own: end the whole tree.
  if (running.child.pid) {
    try {
      execFileSync('taskkill', ['/T', '/F', '/PID', String(running.child.pid)], { stdio: 'ignore', windowsHide: true });
    } catch {
      // already gone
    }
  }
  trace('stopped', { port: running.port, app: running.child.pid, exitCode: running.child.exitCode });
  for (let i = 0; i < 20; i++) {
    try {
      rmSync(running.data, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

/** Scrollbars that take no room, as on phones and tablets (Windows' take 15 px per scrolling region). */
export async function overlayScrollbars(page: Page): Promise<void> {
  const css = '* { scrollbar-width: none !important; }';
  await page.addInitScript((text) => {
    const add = () => {
      const el = document.createElement('style');
      el.textContent = text;
      document.head.append(el);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add);
  }, css);
  await page.addStyleTag({ content: css }).catch(() => undefined);
}

/** Calls one of the app's commands from the page. */
export function invoke<T>(page: Page, command: string, args: Record<string, unknown> = {}): Promise<T> {
  return page.evaluate(
    ([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(c, a),
    [command, args] as const,
  ) as Promise<T>;
}

/** Readies a window's page for a test. */
async function prepare(page: Page): Promise<Page> {
  // The windows are off-screen and never take the focus from whoever is using
  // the computer, so the page is told it has focus, as Playwright does for its own pages.
  const cdp = await page.context().newCDPSession(page);
  const focus = () => cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
  await focus();
  // A load can start a new document without it (seen as typed keys never arriving): set it again.
  page.on('domcontentloaded', () => void focus());
  return withAppOrigin(page);
}

/**
 * `page.goto('/library')` as in a browser test: a context reached over the
 * debugging port has no baseURL, so relative addresses use the app's origin.
 */
function withAppOrigin(page: Page): Page {
  const origin = new URL(page.url()).origin;
  const goto = page.goto.bind(page);
  page.goto = (url, options) => goto(url.startsWith('/') ? origin + url : url, options);
  return page;
}

/** Opens another window on the same notebook and returns its page. */
export async function openAnotherWindow(context: BrowserContext): Promise<Page> {
  const first = context.pages()[0]!;
  const [page] = await Promise.all([context.waitForEvent('page'), invoke(first, 'new_window')]);
  await page.waitForLoadState();
  await page.waitForFunction(() => '__TAURI_INTERNALS__' in window);
  const size = first.viewportSize();
  if (size) await page.setViewportSize(size);
  return prepare(page);
}

/**
 * The chef's two devices (F9 transfer): the app fixture's installation ('main')
 * and a second one with its own data folder ('other'). The app runs one
 * instance at a time (single-instance), so switching ends one and starts the
 * other on its own folder, keeping both folders' data.
 */
export type Devices = { switchTo: (name: 'main' | 'other') => Promise<Page> };

export const test = base.extend<{ app: Running; ownFolder: boolean; devices: Devices }>({
  ownFolder: [false, { option: true }],
  app: async ({ ownFolder }, use) => {
    const running = await launch(ownFolder);
    try {
      await use(running);
    } finally {
      await stop(running);
    }
  },
  context: async ({ app }, use) => {
    await use(app.context);
  },
  devices: async ({ app, viewport, colorScheme }, use, info) => {
    const otherData = mkdtempSync(join(tmpdir(), 'gus-e2e-'));
    let current: 'main' | 'other' = 'main';
    let other: Running | null = null;
    const ready = async (page: Page) => {
      if (viewport) await page.setViewportSize(viewport);
      if (info.project.name.startsWith('phone')) await overlayScrollbars(page);
      if (colorScheme) await page.emulateMedia({ colorScheme });
      return page;
    };
    try {
      await use({
        switchTo: async (name) => {
          if (name === current) return name === 'main' ? app.page : other!.page;
          await end(current === 'main' ? app : other!);
          current = name;
          if (name === 'other') {
            other = await launch(false, otherData);
            return ready(other.page);
          }
          return ready(await app.relaunch());
        },
      });
    } finally {
      if (other) await stop(other);
      else rmSync(otherData, { recursive: true, force: true });
    }
  },
  page: async ({ app, viewport, colorScheme }, use, info) => {
    if (viewport) await app.page.setViewportSize(viewport);
    // Phones draw scrollbars over the content; WebView2 on Windows gives each
    // scrolling region a 15 px bar, which at 320 px is a phone layout it never has.
    if (info.project.name.startsWith('phone')) await overlayScrollbars(app.page);
    if (colorScheme) await app.page.emulateMedia({ colorScheme });
    await use(app.page);
  },
});
