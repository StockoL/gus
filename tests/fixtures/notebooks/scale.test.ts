/**
 * A large structured notebook, native (H3; replaces the retired Mep import at
 * scale). LOCAL and on request: skipped unless GUS_SCALE names how many
 * preparations to make. Builds the notebook through Gus's own data layer (as
 * the small fixtures are built), writes a backup, restores it into a staging
 * notebook with the deep integrity check, and reports the time each stage took
 * and the storage core's peak private memory.
 *
 *   $env:GUS_SCALE = '1000'; $env:GUS_SCALE_OUT = 'F:\…\large.zip'; $env:GUS_SCALE_REPORT = 'F:\…\scale.json'
 *   npx vitest run tests/fixtures/notebooks/scale.test.ts
 *
 * GUS_SCALE_OUT keeps the backup (outside the repository), for the memory
 * journey (e2e/memory.spec.ts, GUS_MEASURE_JOURNEY=restore-file). Synthetic only.
 *
 * GUS_SCALE_BUILD=bulk builds it with the checked native generator (bulk.ts:
 * the first preparation through the real operations, the rest cloned from it,
 * then the deep integrity check), which takes about a minute at 5,000 where
 * building every preparation through adoption is quadratic. The default
 * builds everything through the data layer.
 *
 * Backing up and restoring each run in a fresh storage core process, so the
 * peak memory reported for each is its own (a process's peak only rises).
 * GUS_STORE_RELEASE=1 measures an optimised core (tests/setup/buildStore.ts).
 */
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { restoreBackupFile, writeBackupFile } from '../../../src/data/backup/fileBackup';
import { checkIntegrity } from '../../../src/data/integrity';
import { GusDatabase } from '../../../src/data/schema';
import { engine } from '../../../src/data/store/engine';
import { freshNotebook } from '../../../src/data/testing';
import { CliEngine } from '../../setup/cliEngine';
import { binary } from '../../setup/store';
import { setEngine } from '../../../src/data/store/engine';
import { buildNotebook } from './build';
import { bulkNotebook, largeSpec } from './bulk';

const SCALE = Number(process.env.GUS_SCALE ?? 0);
const BULK = process.env.GUS_SCALE_BUILD === 'bulk';
const MB = (b: number) => Math.round(b / 1_000_000);

describe.skipIf(!SCALE)('a large structured notebook (synthetic, on request)', () => {
  it('is built, backed up and restored with the deep integrity check, and reports time and memory', { timeout: 120 * 60_000 }, async () => {
    const out = process.env.GUS_SCALE_OUT ?? join(mkdtempSync(join(tmpdir(), 'gus-scale-')), 'large.zip');
    let core = engine() as unknown as CliEngine;
    /** Stops this core and starts a fresh one on the same folder. */
    const freshCore = async () => {
      core.stop();
      await core.ended;
      core = new CliEngine(binary, core.dir);
      setEngine(core);
    };
    const stages: Record<string, number> = {};
    // The core's peak only rises, so reading it after each stage shows which stage raised it.
    const corePeakAfterMb: Record<string, number> = {};
    const stage = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      const t = performance.now();
      const result = await work();
      stages[name] = Math.round((performance.now() - t) / 100) / 10;
      corePeakAfterMb[name] = MB((await core.testPrivateMemory()).peakPrivateBytes);
      return result;
    };

    const db = await freshNotebook();
    const built = await stage('build (seconds)', async () => {
      if (!BULK) return buildNotebook(db, largeSpec(SCALE));
      await bulkNotebook(db, largeSpec(SCALE));
      const counts: Record<string, number> = {};
      for (const table of ['preparations', 'formulations', 'formulationRevisions', 'ingredients', 'dishes', 'dishLines']) counts[table] = await db.table(table).count();
      return { counts };
    });
    const notebookName = db.name;
    db.close();
    const peaks: Record<string, number> = { build: MB((await core.testPrivateMemory()).peakPrivateBytes) };

    await freshCore();
    const notebook = new GusDatabase(notebookName);
    await notebook.open();
    await stage('back up (seconds)', () => writeBackupFile(notebook, out, { appVersion: 'scale' }));
    notebook.close();
    peaks['back up'] = MB((await core.testPrivateMemory()).peakPrivateBytes);

    await freshCore();
    const staging = new GusDatabase(`gus-staging-scale-${crypto.randomUUID()}`);
    await staging.open();
    try {
      await stage('restore (seconds)', () => restoreBackupFile(staging, out, { newEpoch: true }));
      const problems = await stage('deep integrity check (seconds)', () => checkIntegrity(staging, { deep: true }));
      expect(problems).toEqual([]);
      expect(await staging.preparations.count()).toBe(SCALE);
    } finally {
      staging.close();
      await GusDatabase.delete(staging.name);
    }
    peaks['restore and check'] = MB((await core.testPrivateMemory()).peakPrivateBytes);

    const memory = await core.testPrivateMemory();
    const report = { preparations: SCALE, builder: BULK ? 'bulk' : 'data layer', counts: built.counts, backupMb: MB(statSync(out).size), stages, corePeakAfterMb, corePeakByProcessMb: peaks, corePeakPrivateMb: MB(memory.peakPrivateBytes), pageHeapMb: MB(process.memoryUsage().heapUsed), testProcessPeakRssMb: Math.round(process.resourceUsage().maxRSS / 1000), core: process.env.GUS_STORE_RELEASE === '1' ? 'release' : 'debug', backup: process.env.GUS_SCALE_OUT ? out : '(temporary)' };
    console.log(JSON.stringify(report, null, 2));
    if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
  });
});
