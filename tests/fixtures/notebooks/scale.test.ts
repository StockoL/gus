/**
 * A large structured notebook, native (H3; replaces the retired Mep import at
 * scale). LOCAL and on request: skipped unless GUS_SCALE names how many
 * preparations to make. Builds the notebook through Gus's own data layer (as
 * the small fixtures are built), writes a backup, restores it into a staging
 * notebook with the deep integrity check, and reports the time each stage took
 * and the storage core's peak private memory.
 *
 *   $env:GUS_SCALE = '5000'; $env:GUS_SCALE_OUT = 'F:\…\large.zip'; $env:GUS_SCALE_REPORT = 'F:\…\scale.json'
 *   npx vitest run tests/fixtures/notebooks/scale.test.ts
 *
 * GUS_SCALE_OUT keeps the backup (outside the repository), for the memory
 * journey (e2e/memory.spec.ts, GUS_MEASURE_JOURNEY=restore-file). Synthetic only.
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
import type { CliEngine } from '../../setup/cliEngine';
import { buildNotebook, type NotebookSpec } from './build';
import { KITCHEN } from './library';

const SCALE = Number(process.env.GUS_SCALE ?? 0);
const MB = (b: number) => Math.round(b / 1_000_000);

/** N preparations of 8 lines and 5 steps over a pool of 300 ingredients; every tenth uses an earlier one. */
function largeSpec(n: number): NotebookSpec {
  const ingredients = Array.from({ length: 300 }, (_, i) => ({ name: `Ingredient ${String(i + 1).padStart(3, '0')}`, allergens: i % 7 === 0 ? null : [] }));
  const preparations = Array.from({ length: n }, (_, i) => {
    const lines = Array.from({ length: 8 }, (_, j) => `${50 + ((i + j) % 20) * 10}g ingredient ${String(((i * 8 + j) % 300) + 1).padStart(3, '0')}`);
    if (i % 10 === 9) lines.push(`100ml preparation ${String(i - 8).padStart(5, '0')}`);
    const steps = Array.from({ length: 5 }, (_, j) => `Step ${j + 1}: combine, then cook at ${140 + j * 10}°C for ${5 + j} min`);
    return { name: `Preparation ${String(i + 1).padStart(5, '0')}`, formulations: [{ classification: 'workplace' as const, development: 'established' as const, revisions: [{ yield: '1 l', lines, steps }] }] };
  });
  return { kitchen: KITCHEN, ingredients, preparations };
}

describe.skipIf(!SCALE)('a large structured notebook (synthetic, on request)', () => {
  it('is built, backed up and restored with the deep integrity check, and reports time and memory', { timeout: 120 * 60_000 }, async () => {
    const out = process.env.GUS_SCALE_OUT ?? join(mkdtempSync(join(tmpdir(), 'gus-scale-')), 'large.zip');
    const core = engine() as unknown as CliEngine;
    const stages: Record<string, number> = {};
    const stage = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      const t = performance.now();
      const result = await work();
      stages[name] = Math.round((performance.now() - t) / 100) / 10;
      return result;
    };

    const db = await freshNotebook();
    const built = await stage('build (seconds)', () => buildNotebook(db, largeSpec(SCALE)));
    await stage('back up (seconds)', () => writeBackupFile(db, out, { appVersion: 'scale' }));
    db.close();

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

    const memory = await core.testPrivateMemory();
    const report = { preparations: SCALE, counts: built.counts, backupMb: MB(statSync(out).size), stages, corePeakPrivateMb: MB(memory.peakPrivateBytes), pageHeapMb: MB(process.memoryUsage().heapUsed), backup: process.env.GUS_SCALE_OUT ? out : '(temporary)' };
    console.log(JSON.stringify(report, null, 2));
    if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
  });
});
