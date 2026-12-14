import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUN, RUN_DIR } from './runDir';
import type { FullConfig, Reporter, TestCase, TestError, TestResult } from '@playwright/test/reporter';

/**
 * Classifies every journey failure (D165 obligation 5):
 *
 * - **worker terminated**: the Playwright worker process ended (F1 saw
 *   0xC0000409 twice). An infrastructure reliability finding, never an
 *   application result. It's never retried into a pass: the summary asks for
 *   a focused investigation (the worker's exit code, the app log of that
 *   test, any crash dump) instead.
 * - **application failure**: the app ended, crashed, or never started.
 * - **assertion failure**: an expectation about the app didn't hold.
 * - **other**: anything else (a timeout without an expectation, say).
 *
 * Journeys refused because retained manual-session data was present
 * (e2e/keptData.ts) are listed as refused, not as passes or skips.
 * Writes e2e-runs/<run>/e2e-summary.json and prints the summary. Also keeps
 * that run's timeline (timeline.log: each journey's start and end, with the
 * worker and the time) and everything the workers printed (worker-output.log),
 * so a worker that ends between journeys can be placed exactly.
 */
export type FailureKind = 'worker-terminated' | 'application-failure' | 'assertion-failure' | 'other';

const WORKER = /worker process exited unexpectedly|worker.*(crashed|terminated)/i;
const APP = /did ?n.t open its debugging port|the installed app did not start|target (page|crashed)|page crashed|browser has been closed|has been closed|app exited|ECONNREFUSED/i;
const ASSERTION = /\bexpect\(|toBe|toEqual|toHave|toContain|toMatch|Expected|Received/;

export function classify(errors: readonly Pick<TestError, 'message' | 'stack'>[]): FailureKind {
  const text = errors.map((e) => `${e.message ?? ''}\n${e.stack ?? ''}`).join('\n');
  if (WORKER.test(text)) return 'worker-terminated';
  if (APP.test(text)) return 'application-failure';
  if (ASSERTION.test(text)) return 'assertion-failure';
  return 'other';
}

/** The exit code Playwright names for a terminated worker, e.g. 3221226505 = 0xC0000409. */
export function workerExitCode(errors: readonly Pick<TestError, 'message'>[]): string | null {
  for (const e of errors) {
    const m = /code=(-?\d+)/.exec(e.message ?? '');
    if (m) {
      const n = Number(m[1]);
      return `${n} (0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')})`;
    }
  }
  return null;
}

interface Entry {
  title: string;
  project: string;
  file: string;
  status: TestResult['status'];
  kind?: FailureKind;
  exitCode?: string | null;
  message?: string;
}

export default class ClassifyingReporter implements Reporter {
  private entries: Entry[] = [];
  private retries = 0;

  onBegin(config: FullConfig) {
    this.retries = Math.max(0, ...config.projects.map((p) => p.retries));
    mkdirSync(RUN_DIR, { recursive: true });
    this.note('timeline.log', `run ${RUN} began`);
    console.log(`Evidence for this run: ${RUN_DIR}`);
  }

  /** One timestamped line in a file of this run's folder. */
  private note(file: string, text: string) {
    appendFileSync(join(RUN_DIR, file), `${new Date().toISOString()} ${text}\n`);
  }

  onTestBegin(test: TestCase, result: TestResult) {
    this.note('timeline.log', `begin  worker ${result.workerIndex} [${test.parent.project()?.name ?? ''}] ${test.titlePath().slice(2).join(' › ')}`);
  }

  onStdOut(chunk: string | Buffer, test?: TestCase) {
    this.note('worker-output.log', `out ${test ? `[${test.title}] ` : ''}${String(chunk).trimEnd()}`);
  }

  onStdErr(chunk: string | Buffer, test?: TestCase) {
    this.note('worker-output.log', `ERR ${test ? `[${test.title}] ` : ''}${String(chunk).trimEnd()}`);
  }

  onError(error: TestError) {
    this.note('timeline.log', `error  ${(error.message ?? '').split('\n')[0]}`);
  }

  onTestEnd(test: TestCase, result: TestResult) {
    this.note('timeline.log', `end    worker ${result.workerIndex} ${result.status} ${result.duration} ms [${test.parent.project()?.name ?? ''}] ${test.titlePath().slice(2).join(' › ')}`);
    const entry: Entry = { title: test.titlePath().slice(2).join(' › '), project: test.parent.project()?.name ?? '', file: test.location.file, status: result.status };
    const refused = test.annotations.find((a) => a.type === 'skip' && a.description?.startsWith('REFUSED'));
    if (result.status === 'skipped' && refused) entry.message = refused.description;
    if (result.status === 'failed' || result.status === 'timedOut' || result.status === 'interrupted') {
      entry.kind = classify(result.errors);
      if (entry.kind === 'worker-terminated') entry.exitCode = workerExitCode(result.errors);
      entry.message = (result.errors[0]?.message ?? '').split('\n')[0]!.slice(0, 300);
    }
    this.entries.push(entry);
  }

  onEnd() {
    const failed = this.entries.filter((e) => e.kind);
    const by = (k: FailureKind) => failed.filter((e) => e.kind === k);
    const refused = this.entries.filter((e) => e.status === 'skipped' && e.message?.startsWith('REFUSED'));
    const summary = {
      at: new Date().toISOString(),
      retriesConfigured: this.retries,
      passed: this.entries.filter((e) => e.status === 'passed').length,
      skipped: this.entries.filter((e) => e.status === 'skipped').length - refused.length,
      refused: refused.map((e) => ({ title: e.title, project: e.project, why: e.message })),
      failures: {
        workerTerminated: by('worker-terminated'),
        application: by('application-failure'),
        assertion: by('assertion-failure'),
        other: by('other'),
      },
    };
    mkdirSync(RUN_DIR, { recursive: true });
    writeFileSync(join(RUN_DIR, 'e2e-summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
    const line = (label: string, list: Entry[]) => list.length && console.log(`${label}: ${list.length}\n${list.map((e) => `  - [${e.project}] ${e.title}${e.exitCode ? ` (exit ${e.exitCode})` : ''}: ${e.message}`).join('\n')}`);
    console.log(`\nJourney summary: ${summary.passed} passed, ${summary.skipped} skipped, ${refused.length} refused, ${failed.length} failed`);
    if (this.retries > 0) console.log('WARNING: retries are configured; a retried pass can hide a worker termination (D165 obligation 5).');
    line('Worker terminated (infrastructure: INVESTIGATE, do not rerun into a pass)', by('worker-terminated'));
    line('Application failures', by('application-failure'));
    line('Assertion failures', by('assertion-failure'));
    line('Other failures', by('other'));
    line('Refused (retained data present)', refused);
  }
}
