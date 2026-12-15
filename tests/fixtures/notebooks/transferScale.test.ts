/**
 * Transfer at scale (F9; FPU §5.1's "under a minute", a target to measure).
 * LOCAL and on request: skipped unless GUS_TRANSFER_SCALE names how many
 * preparations to make. Builds a large synthetic notebook with the checked
 * native generator (bulk.ts), then measures the chef's whole handover between
 * two independent storage cores, as the Transfer page runs it (D178 §6):
 *
 * 1. the tablet hands over: disclosure checked over every record, authority
 *    given up durably, the complete package written and read back;
 * 2. the empty desk receives it: staged with every hash checked, classified,
 *    finished in staging and switched in by the recorded switch (keeping a
 *    recovery copy), with the authority it brings;
 * 3. the tablet confirms with the desk's code;
 * 4. one change on the desk, which hands back a changes-only package;
 * 5. the tablet receives it: applied to a copy of its notebook, indexes
 *    brought up to date, the integrity checker run on the copy, switched in
 *    (keeping a recovery copy), then started again (staging settled).
 *
 * Reports each stage's time, the receipt's own steps, and each package's size.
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
import { confirmTransfer, handOver, receiveHandover, receivedCode, settleTransfers } from '../../../src/app/transfer/handover';
import { createCapture } from '../../../src/data/captures';
import { checkIntegrity } from '../../../src/data/integrity';
import { ensureNotebook } from '../../../src/data/records';
import { GusDatabase } from '../../../src/data/schema';
import { engine, setEngine } from '../../../src/data/store/engine';
import { freshNotebook } from '../../../src/data/testing';
import { confirmHandover, holdsAuthority } from '../../../src/data/transfer/authority';
import { notebookVector } from '../../../src/data/transfer/package';
import { CliEngine } from '../../setup/cliEngine';
import { binary } from '../../setup/store';
import { bulkNotebook, largeSpec } from './bulk';

const SCALE = Number(process.env.GUS_TRANSFER_SCALE ?? 0);
const MB = (b: number) => Math.round(b / 100_000) / 10;

/** Device-local storage as a page has it (the disclosure confirmation lives there). */
class MemoryStorage {
  private items = new Map<string, string>();
  getItem(k: string) {
    return this.items.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.items.set(k, v);
  }
  removeItem(k: string) {
    this.items.delete(k);
  }
}

describe.skipIf(!SCALE)('the whole handover of a large notebook between two stores (synthetic, on request)', () => {
  it('hands over, receives, confirms, and hands back, and reports time and size', { timeout: 120 * 60_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gus-transfer-scale-'));
    const tabletCore = engine();
    const deskCore = new CliEngine(binary, mkdtempSync(join(tmpdir(), 'gus-transfer-desk-')));
    const storage = { tablet: new MemoryStorage(), desk: new MemoryStorage() };
    const on = async <T>(who: 'tablet' | 'desk', fn: (db: GusDatabase) => Promise<T>) => {
      setEngine(who === 'tablet' ? tabletCore : deskCore);
      (globalThis as { window?: unknown }).window = { localStorage: storage[who], sessionStorage: new MemoryStorage() };
      try {
        // Opened afresh each time, as the app is after a switch.
        const db = new GusDatabase('gus');
        await db.open();
        return await fn(db);
      } finally {
        delete (globalThis as { window?: unknown }).window;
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
      const built = await freshNotebook();
      await stage('build (seconds)', () => bulkNotebook(built, largeSpec(SCALE)));
      await ensureNotebook(built);
      await on('tablet', async () => confirmTransfer());
      await on('desk', async () => confirmTransfer());

      const whole = join(dir, 'whole.gus-transfer');
      await stage('1. hand over: disclosure, relinquish, write and read back complete package (seconds)', () => on('tablet', (db) => handOver(db, whole, 'scale')));
      const adopted = await stage('2. receive complete package into an empty notebook, checked and switched in (seconds)', () => on('desk', (db) => receiveHandover(db, whole)));
      expect(adopted.kind).toBe('adopt');
      const code = await on('desk', async (db) => (await receivedCode(db))!);
      await stage('3. confirm with the code (seconds)', () => on('tablet', (db) => confirmHandover(db, code)));

      await on('desk', (db) => createCapture(db, { body: 'One change after the hand-over' }));
      const changes = join(dir, 'changes.gus-transfer');
      await stage('4. hand back: disclosure, relinquish, write and read back changes-only package (seconds)', () => on('desk', (db) => handOver(db, changes, 'scale')));
      const received = await stage('5. receive changes-only package: copy, apply, indexes, integrity, switch (seconds)', () => on('tablet', (db) => receiveHandover(db, changes)));
      expect(received.kind).toBe('apply');
      await stage('5b. start again on the received notebook (settle) (seconds)', () => on('tablet', (db) => settleTransfers(db)));

      const [tabletVector, holds, problems, count] = await on('tablet', async (db) => [await notebookVector(db), await holdsAuthority(db), await checkIntegrity(db), await db.preparations.count()] as const);
      expect(tabletVector).toEqual(await on('desk', (db) => notebookVector(db)));
      expect(holds).toBe(true);
      expect(problems).toEqual([]);
      expect(count).toBe(SCALE);

      const report = {
        preparations: SCALE,
        completePackageMb: MB(statSync(whole).size),
        changesPackageKb: Math.round(statSync(changes).size / 100) / 10,
        stages,
        completeReceiptSteps: 'timings' in adopted ? adopted.timings : null,
        changesReceiptSteps: 'timings' in received ? received.timings : null,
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
