/**
 * Transfer at scale (F9; FPU §5.1's "under a minute", a target to measure).
 * LOCAL and on request: skipped unless GUS_TRANSFER_SCALE names how many
 * preparations to make. Builds a large synthetic notebook with the checked
 * native generator (bulk.ts), then between two independent storage cores:
 * a complete package written and taken whole by an empty notebook, one
 * change made, a changes-only package written and received. Reports the time
 * of each stage and each package's size.
 *
 *   $env:GUS_TRANSFER_SCALE = '5000'; $env:GUS_SCALE_REPORT = 'F:\…\transfer-scale.json'
 *   npx vitest run tests/fixtures/notebooks/transferScale.test.ts
 *
 * GUS_STORE_RELEASE=1 measures an optimised core. Synthetic only.
 */
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCapture } from '../../../src/data/captures';
import { checkIntegrity } from '../../../src/data/integrity';
import { ensureNotebook } from '../../../src/data/records';
import { GusDatabase } from '../../../src/data/schema';
import { engine, setEngine } from '../../../src/data/store/engine';
import { freshNotebook } from '../../../src/data/testing';
import { notebookVector, receivePackage, writePackage } from '../../../src/data/transfer/package';
import { CliEngine } from '../../setup/cliEngine';
import { binary } from '../../setup/store';
import { bulkNotebook, largeSpec } from './bulk';

const SCALE = Number(process.env.GUS_TRANSFER_SCALE ?? 0);
const MB = (b: number) => Math.round(b / 100_000) / 10;

describe.skipIf(!SCALE)('transfer of a large notebook between two stores (synthetic, on request)', () => {
  it('is written, taken whole, changed and received, and reports time and size', { timeout: 120 * 60_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gus-transfer-scale-'));
    const tabletCore = engine();
    const deskCore = new CliEngine(binary, mkdtempSync(join(tmpdir(), 'gus-transfer-desk-')));
    const on = async <T>(core: typeof tabletCore, fn: () => Promise<T>) => {
      setEngine(core);
      try {
        return await fn();
      } finally {
        setEngine(tabletCore);
      }
    };
    const stages: Record<string, number> = {};
    const stage = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      const t = performance.now();
      const result = await work();
      stages[name] = Math.round((performance.now() - t) / 100) / 10;
      return result;
    };
    try {
      const tablet = await freshNotebook();
      await stage('build (seconds)', () => bulkNotebook(tablet, largeSpec(SCALE)));
      await ensureNotebook(tablet);

      const whole = join(dir, 'whole.gus-transfer');
      const wholeManifest = await stage('write complete package (seconds)', () => writePackage(tablet, whole, { appVersion: 'scale' }));
      const desk = await on(deskCore, async () => {
        const db = new GusDatabase('gus');
        await db.open();
        await stage('receive complete package into an empty notebook (seconds)', () =>
          receivePackage(db, whole, {
            adoptInto: async (staging) => {
              db.close();
              await engine().adopt(staging.name);
            },
          }),
        );
        const adopted = new GusDatabase('gus');
        await adopted.open();
        return adopted;
      });

      await createCapture(tablet, { body: 'One change after the hand-over' });
      const changes = join(dir, 'changes.gus-transfer');
      await stage('write changes-only package (seconds)', () => writePackage(tablet, changes, { appVersion: 'scale', base: wholeManifest.transfer.head }));
      const received = await on(deskCore, () => stage('receive changes-only package (seconds)', () => receivePackage(desk, changes)));

      expect(await on(deskCore, () => notebookVector(desk))).toEqual(await notebookVector(tablet));
      expect(await on(deskCore, () => checkIntegrity(desk))).toEqual([]);
      expect(await on(deskCore, () => desk.preparations.count())).toBe(SCALE);

      const report = {
        preparations: SCALE,
        completePackageMb: MB(statSync(whole).size),
        changesPackageKb: Math.round(statSync(changes).size / 100) / 10,
        stages,
        changesReceiptSteps: received.timings,
        core: process.env.GUS_STORE_RELEASE === '1' ? 'release' : 'debug',
      };
      console.log(JSON.stringify(report, null, 2));
      if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
    } finally {
      deskCore.stop();
      await deskCore.ended;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
