/**
 * The import at scale (F2_PLAN W2.8, criterion F2-6), LOCAL and on request:
 * skipped unless GUS_SCALE_FIXTURE names a synthetic export made by
 * scripts/mep-fixture-large.mjs (kept outside the repository). Imports it
 * into the test core's notebook and samples the page side's memory (this
 * process: heap and resident set) and asks the core for its own peak.
 * Writes the figures to GUS_SCALE_REPORT when set, with where the time went:
 * by storage-core operation (time waiting on the core, calls, bytes sent and
 * received) and by import stage (from the run's recorded states), so the
 * principal remaining costs can be named (F2-6 after Option A). That
 * breakdown is on request (GUS_SCALE_PROFILE=1): sizing every message costs
 * memory and time of its own, so memory is measured without it.
 *
 *   node scripts/mep-fixture-large.mjs F:\…\mep-structured.zip --structured
 *   $env:GUS_SCALE_FIXTURE='F:\…\mep-structured.zip'; $env:GUS_SCALE_REPORT='F:\…\scale.json'; npx vitest run tests/scale
 */
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importMepBackup } from '../../src/app/migration/importMepBackup';
import { engine, setEngine, type Engine } from '../../src/data/store/engine';
import { RECORD_TABLES } from '../../src/data/schema';
import { freshNotebook } from '../../src/data/testing';
import type { CliEngine } from '../setup/cliEngine';

const fixture = process.env.GUS_SCALE_FIXTURE;
const MB = (b: number) => Math.round(b / 1_000_000);

describe.skipIf(!fixture)('the Mep import at scale (synthetic, on request)', () => {
  it('imports the fixture with the page holding no export, and reports memory', { timeout: 60 * 60_000 }, async () => {
    const db = await freshNotebook();
    // Time waiting on the core, by operation, and the import's stages from its run's recorded states.
    const core = engine();
    const ops: Record<string, { calls: number; ms: number; sentKb: number; receivedKb: number }> = {};
    const stages: { state: string; at: number }[] = [];
    /** Which operation raised the core's peak private bytes, and by how much (the core's own memory, by cause). */
    const corePeakRise: Record<string, number> = {};
    let corePeakSoFar = 0;
    /** The core's private bytes straight after each operation, at their highest. */
    const corePrivateAfter: Record<string, number> = {};
    /** When the core's private bytes or the candidate's write-ahead log moved by 2 MB or more: after which operation, in which stage. */
    const timeline: { s: number; stage: string; op: string; corePrivateMb: number; stagingWalMb: number }[] = [];
    const stagingWal = () => {
      const dir = (core as unknown as CliEngine).dir;
      try {
        const f = readdirSync(dir).find((n) => /^gus-staging-import-.*\.sqlite-wal$/.test(n));
        return f ? MB(statSync(join(dir, f)).size) : 0;
      } catch {
        return 0;
      }
    };
    const size = (v: unknown) => {
      try {
        return JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? `[${x.length} bytes]` : x))?.length ?? 0;
      } catch {
        return 0;
      }
    };
    if (process.env.GUS_SCALE_PROFILE) setEngine(
      new Proxy(core, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver) as unknown;
          if (typeof value !== 'function') return value;
          return async (...args: unknown[]) => {
            if (prop === 'commit') {
              for (const w of (args[1] as { writes: { op: string; table?: string; json?: { state?: string } }[] }).writes) if (w.table === 'runs' && w.json?.state) stages.push({ state: w.json.state, at: performance.now() });
            }
            const t = performance.now();
            const result = await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
            const entry = (ops[String(prop)] ??= { calls: 0, ms: 0, sentKb: 0, receivedKb: 0 });
            entry.calls += 1;
            entry.ms += performance.now() - t;
            entry.sentKb += size(args) / 1000;
            entry.receivedKb += size(result) / 1000;
            if (prop !== 'testPeakMemory' && prop !== 'testPrivateMemory') {
              const mem = await (target as unknown as CliEngine).testPrivateMemory();
              corePrivateAfter[String(prop)] = Math.max(corePrivateAfter[String(prop)] ?? 0, mem.privateBytes);
              const last = timeline[timeline.length - 1];
              const wal = stagingWal();
              if (!last || Math.abs(MB(mem.privateBytes) - last.corePrivateMb) >= 2 || Math.abs(wal - last.stagingWalMb) >= 2) {
                timeline.push({ s: Math.round((performance.now() - started) / 100) / 10, stage: stages[stages.length - 1]?.state ?? 'reading', op: String(prop), corePrivateMb: MB(mem.privateBytes), stagingWalMb: wal });
              }
              const now = mem.peakPrivateBytes;
              if (now > corePeakSoFar) {
                if (corePeakSoFar) corePeakRise[String(prop)] = (corePeakRise[String(prop)] ?? 0) + now - corePeakSoFar;
                corePeakSoFar = now;
              }
            }
            return result;
          };
        },
      }) as Engine,
    );
    global.gc?.();
    const base = process.memoryUsage();
    const peak = { heapUsed: base.heapUsed, rss: base.rss, external: base.external, arrayBuffers: base.arrayBuffers };
    const sample = () => {
      const m = process.memoryUsage();
      peak.heapUsed = Math.max(peak.heapUsed, m.heapUsed);
      peak.rss = Math.max(peak.rss, m.rss);
      peak.external = Math.max(peak.external, m.external);
      peak.arrayBuffers = Math.max(peak.arrayBuffers, m.arrayBuffers);
    };
    const timer = setInterval(sample, 20);
    const started = performance.now();
    let outcome;
    try {
      outcome = await importMepBackup(db, fixture!);
    } finally {
      clearInterval(timer);
      sample();
      setEngine(core);
    }
    const seconds = Math.round((performance.now() - started) / 100) / 10;
    expect(outcome.kind, JSON.stringify(outcome).slice(0, 2000)).toBe('imported');
    if (outcome.kind !== 'imported') return;
    const counts: Record<string, number> = {};
    for (const t of RECORD_TABLES) counts[t] = (await engine().count('gus', t)).count;
    const corePeak = await (engine() as CliEngine).testPeakMemory();
    const round = (n: number) => Math.round(n);
    const coreMs = Object.values(ops).reduce((n, o) => n + o.ms, 0);
    const time = {
      waitingOnCoreSeconds: Math.round(coreMs / 100) / 10,
      pageSideSeconds: Math.round((performance.now() - started - coreMs) / 100) / 10,
      byOperation: Object.fromEntries(
        Object.entries(ops)
          .sort(([, a], [, b]) => b.ms - a.ms)
          .map(([op, o]) => [op, { calls: o.calls, seconds: Math.round(o.ms / 100) / 10, sentMb: round(o.sentKb / 100) / 10, receivedMb: round(o.receivedKb / 100) / 10 }]),
      ),
      timeline,
      corePrivateAfterMbByOperation: Object.fromEntries(Object.entries(corePrivateAfter).sort(([, a], [, b]) => b - a).map(([op, b]) => [op, MB(b)])),
      corePeakPrivateRiseMbByOperation: Object.fromEntries(Object.entries(corePeakRise).sort(([, a], [, b]) => b - a).map(([op, b]) => [op, Math.round(b / 100_000) / 10])),
      byStage: stages.map((x, i) => ({ until: x.state, seconds: Math.round((x.at - (i ? stages[i - 1]!.at : started)) / 100) / 10 })),
    };
    const report = {
      fixture: fixture!.split(/[\/]/).pop(),
      fixtureBytes: statSync(fixture!).size,
      seconds,
      page: {
        measure: 'this Node process (the page side: mapping, staging, checks) sampled every 20 ms',
        baseHeapMb: MB(base.heapUsed),
        peakHeapMb: MB(peak.heapUsed),
        heapRiseMb: MB(peak.heapUsed - base.heapUsed),
        baseRssMb: MB(base.rss),
        peakRssMb: MB(peak.rss),
        rssRiseMb: MB(peak.rss - base.rss),
        peakArrayBuffersMb: MB(peak.arrayBuffers),
      },
      corePeakWorkingSetMb: MB(corePeak),
      corePeakPrivateMb: MB((await (engine() as CliEngine).testPrivateMemory()).peakPrivateBytes),
      created: outcome.report.created,
      counts,
      temporaryLegacy: outcome.report.temporaryLegacy,
      time: process.env.GUS_SCALE_PROFILE ? time : 'set GUS_SCALE_PROFILE=1 for where the time went (it adds its own cost)',
      blocking: outcome.report.review.blocking.length,
      looser: outcome.report.restrictions.looser.length,
    };
    if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    db.close();
  });
});
