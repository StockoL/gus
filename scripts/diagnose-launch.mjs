/**
 * F10 worker diagnostic, phase 1 (`docs/gus/reports/F10-WORKER-DIAGNOSTIC.md`;
 * D180 M-8): the journeys' start-and-connect step, repeated alone.
 *
 * Each cycle does what `e2e/app.ts` → launch() and stop() do for a journey:
 * start the test build hidden with a throwaway data folder, poll WebView2's
 * debugging port with `connectOverCDP` (80 tries, 250 ms apart), wait for the
 * page and Tauri, ask the app `about`, then close, end the process tree and
 * delete the folder. Every step is appended synchronously to
 * `<out>/launch-trace.log`, so if this Node process ends abruptly the last
 * line says which cycle, step and attempt was under way.
 *
 * Each cycle ends as one of:
 *   completed       every step done
 *   connect-failed  the port never answered (80 tries)
 *   app-ended       the app's process ended before it was ready
 *   error           anything else (the message is kept)
 * and if this process itself is ended, the wrapper records its exit code.
 *
 * Unlike the harness, it closes the app's log file after each cycle and checks
 * that the app's process tree has gone, so nothing builds up across cycles.
 *
 *   GUS_APP             the test build's gus.exe (required; refused unless a test build)
 *   GUS_DIAG_DIR        where the trace, app logs and summary go (required; outside the repo)
 *   GUS_DIAG_CYCLES     at most this many cycles (default 2000)
 *   GUS_DIAG_MINUTES    at most this long (default 120)
 *
 * Synthetic and isolated: an empty notebook in a new temporary folder each
 * cycle, the test identity only, nothing on the screen.
 */

import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, closeSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const APP = process.env.GUS_APP;
const OUT = process.env.GUS_DIAG_DIR;
if (!APP || !OUT) throw new Error('Set GUS_APP (the test build) and GUS_DIAG_DIR (outside the repository).');
const MAX = Number(process.env.GUS_DIAG_CYCLES ?? 2000);
const UNTIL = Date.now() + Number(process.env.GUS_DIAG_MINUTES ?? 120) * 60_000;

mkdirSync(join(OUT, 'app-logs'), { recursive: true });
const TRACE = join(OUT, 'launch-trace.log');
let cycle = 0;
const trace = (event, details = {}) => appendFileSync(TRACE, `${new Date().toISOString()} node=${process.pid} cycle=${cycle} ${event} ${JSON.stringify(details)}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const firstLine = (e) => String(e?.message ?? e).split('\n')[0];

/** How many processes of an image are running (tasklist, hidden). */
function running(image) {
  try {
    const out = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
    return out.split('\n').filter((l) => l.startsWith('"')).length;
  } catch {
    return -1;
  }
}

/** Whether a process id is still running. */
function alive(pid) {
  try {
    return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }).includes(`"${pid}"`);
  } catch {
    return false;
  }
}

let nextPort = 9400 + (process.pid % 200) * 3;

async function oneCycle() {
  const data = mkdtempSync(join(tmpdir(), 'gus-diag-'));
  const port = nextPort++;
  const log = openSync(join(OUT, 'app-logs', `app-${cycle}-${port}.log`), 'w');
  const child = spawn(APP, [], {
    stdio: ['ignore', log, log],
    windowsHide: true,
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GUS_DATA_DIR')),
      GUS_DATA_DIR: join(data, 'notebook'),
      GUS_QUIET: '1',
      WEBVIEW2_USER_DATA_FOLDER: join(data, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream`,
    },
  });
  let appExit = null;
  child.once('exit', (code, signal) => {
    appExit = { code, signal };
    trace('app-exit', { port, app: child.pid, code, signal });
  });
  trace('spawned', { port, app: child.pid });

  let outcome = 'completed';
  let detail = null;
  let browser = null;
  let tries = 0;
  try {
    for (let i = 0; i < 80 && !browser && !appExit; i++) {
      tries = i + 1;
      trace('connect-try', { port, attempt: i });
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
        trace('connected', { port, attempt: i });
      } catch (e) {
        trace('connect-failed', { port, attempt: i, error: firstLine(e) });
        await sleep(250);
      }
    }
    if (!browser) {
      outcome = appExit ? 'app-ended' : 'connect-failed';
    } else {
      const context = browser.contexts()[0];
      const page = context.pages()[0] ?? (await context.waitForEvent('page', { timeout: 30_000 }));
      trace('page', { port });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
      await page.waitForFunction(() => '__TAURI_INTERNALS__' in window, null, { timeout: 30_000 });
      const about = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('about', {}));
      if (!about.testHooks || !about.identifier.endsWith('.test')) throw new Error(`Not a test build: ${JSON.stringify(about)}`);
      trace('ready', { port });
    }
  } catch (e) {
    outcome = appExit ? 'app-ended' : 'error';
    detail = firstLine(e);
  }

  // Ending, as stop() does, then checking that nothing is left.
  trace('stop', { port, app: child.pid });
  if (browser) await browser.close().catch(() => undefined);
  if (child.pid && !appExit) {
    try {
      execFileSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true });
    } catch {
      // already gone
    }
  }
  for (let i = 0; i < 40 && !appExit; i++) await sleep(250);
  closeSync(log);
  const left = child.pid ? alive(child.pid) : false;
  let removed = false;
  for (let i = 0; i < 20 && !removed; i++) {
    try {
      rmSync(data, { recursive: true, force: true });
      removed = true;
    } catch {
      await sleep(250);
    }
  }
  trace('stopped', { port, app: child.pid, outcome, detail, tries, appExit, appStillRunning: left, folderRemoved: removed });
  return { outcome, left, removed };
}

const counts = { completed: 0, 'connect-failed': 0, 'app-ended': 0, error: 0 };
const problems = { appStillRunning: 0, folderNotRemoved: 0 };
const samples = [];
const started = new Date().toISOString();
trace('begin', { app: APP, max: MAX, until: new Date(UNTIL).toISOString(), node: process.version });
const summary = (end) =>
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ app: APP, started, end, cycles: cycle, counts, problems, samples, node: process.version }, null, 2));

for (cycle = 1; cycle <= MAX && Date.now() < UNTIL; cycle++) {
  const r = await oneCycle();
  counts[r.outcome] += 1;
  if (r.left) problems.appStillRunning += 1;
  if (!r.removed) problems.folderNotRemoved += 1;
  // Every 50 cycles: is anything building up?
  if (cycle % 50 === 0 || cycle === 1) {
    const m = process.memoryUsage();
    const s = { cycle, at: new Date().toISOString(), gus: running('gus.exe'), webview: running('msedgewebview2.exe'), rssMB: Math.round(m.rss / 1e6), heapMB: Math.round(m.heapUsed / 1e6), resources: process.getActiveResourcesInfo().length };
    samples.push(s);
    trace('sample', s);
    summary(null);
  }
}
cycle -= 1;
trace('end', { cycles: cycle, counts, problems });
summary(new Date().toISOString());
