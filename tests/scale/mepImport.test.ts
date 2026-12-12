/**
 * The import at scale (F2_PLAN W2.8, criterion F2-6), LOCAL and on request:
 * skipped unless GUS_SCALE_FIXTURE names a synthetic export made by
 * scripts/mep-fixture-large.mjs (kept outside the repository). Imports it
 * into the test core's notebook and samples the page side's memory (this
 * process: heap and resident set) and asks the core for its own peak.
 * Writes the figures to GUS_SCALE_REPORT when set.
 *
 *   node scripts/mep-fixture-large.mjs F:\…\mep-structured.zip --structured
 *   $env:GUS_SCALE_FIXTURE='F:\…\mep-structured.zip'; $env:GUS_SCALE_REPORT='F:\…\scale.json'; npx vitest run tests/scale
 */
import { statSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importMepBackup } from '../../src/app/migration/importMepBackup';
import { engine } from '../../src/data/store/engine';
import { RECORD_TABLES } from '../../src/data/schema';
import { freshNotebook } from '../../src/data/testing';
import type { CliEngine } from '../setup/cliEngine';

const fixture = process.env.GUS_SCALE_FIXTURE;
const MB = (b: number) => Math.round(b / 1_000_000);

describe.skipIf(!fixture)('the Mep import at scale (synthetic, on request)', () => {
  it('imports the fixture with the page holding no export, and reports memory', { timeout: 60 * 60_000 }, async () => {
    const db = await freshNotebook();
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
    }
    const seconds = Math.round((performance.now() - started) / 100) / 10;
    expect(outcome.kind, JSON.stringify(outcome).slice(0, 2000)).toBe('imported');
    if (outcome.kind !== 'imported') return;
    const counts: Record<string, number> = {};
    for (const t of RECORD_TABLES) counts[t] = (await engine().count('gus', t)).count;
    const corePeak = await (engine() as CliEngine).testPeakMemory();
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
      created: outcome.report.created,
      counts,
      temporaryLegacy: outcome.report.temporaryLegacy,
      blocking: outcome.report.review.blocking.length,
      looser: outcome.report.restrictions.looser.length,
    };
    if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    db.close();
  });
});
