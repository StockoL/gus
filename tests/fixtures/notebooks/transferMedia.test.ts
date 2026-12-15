/**
 * Media-heavy transfer (F9 final verification; review of checkpoint 2, §6).
 * LOCAL and on request: skipped unless GUS_TRANSFER_MEDIA names how many
 * photos to make (GUS_MEDIA_KB: the size of each, default 2,500 KB, about a
 * phone photo; the bytes are pseudo-random, so they don't compress).
 *
 * Between independent storage cores, as the Transfer page runs it:
 * 1. a complete handover of a notebook of photo captures to a new device,
 *    every blob re-hashed there (deep integrity) and a sample compared byte
 *    for byte;
 * 2. new photos on that device, handed back by a changes-only package that
 *    carries only their bytes;
 * 3. two branches with photos on both (S-13): the other device's new photos
 *    are kept beside the notebook with their bytes, survive media cleanup, go
 *    into a backup, and come across with their captures when settled.
 * Reports each stage's time and each package's size.
 *
 *   $env:GUS_TRANSFER_MEDIA = '100'; $env:GUS_SCALE_REPORT = 'F:\…\transfer-media.json'
 *   npx vitest run tests/fixtures/notebooks/transferMedia.test.ts
 *
 * GUS_STORE_RELEASE=1 measures an optimised core. Synthetic only.
 */
import { statSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { confirmTransfer, handOver, receiveHandover, receivedCode } from '../../../src/app/transfer/handover';
import { writeBackupFile } from '../../../src/data/backup/fileBackup';
import { createCapture, editCapture } from '../../../src/data/captures';
import { checkIntegrity } from '../../../src/data/integrity';
import { addMedia, collectUnreferencedBlobs, getBlob, sha256Hex } from '../../../src/data/mediaStore';
import { ensureNotebook } from '../../../src/data/records';
import type { GusDatabase } from '../../../src/data/schema';
import { engine } from '../../../src/data/store/engine';
import { confirmHandover, takeAuthorityHere } from '../../../src/data/transfer/authority';
import { notebookVector, type Receipt } from '../../../src/data/transfer/package';
import { bringCapturesAcross, outstandingCount, reconciliationView } from '../../../src/data/transfer/reconcile';
import { deviceSet } from '../../setup/devices';

const COUNT = Number(process.env.GUS_TRANSFER_MEDIA ?? 0);
const KB = Number(process.env.GUS_MEDIA_KB ?? 2500);
const MB = (b: number) => Math.round(b / 100_000) / 10;

/** A synthetic photo of `kb` kilobytes: a JPEG marker, then pseudo-random bytes (xorshift), different per seed. */
function photo(seed: number, kb: number): Blob {
  const bytes = new Uint8Array(kb * 1024);
  let x = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < bytes.length; i += 4) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    bytes[i] = x & 0xff;
    bytes[i + 1] = (x >>> 8) & 0xff;
    bytes[i + 2] = (x >>> 16) & 0xff;
    bytes[i + 3] = (x >>> 24) & 0xff;
  }
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  return new Blob([bytes], { type: 'image/jpeg' });
}

async function photoCaptures(db: GusDatabase, from: number, n: number, label: string): Promise<string[]> {
  const hashes: string[] = [];
  for (let i = from; i < from + n; i++) {
    const id = await addMedia(db, photo(i, KB), { restriction: i % 5 === 0 ? 'workplace' : 'personal', origin: 'camera' });
    hashes.push((await db.mediaRecords.get(id))!.blobHash);
    await createCapture(db, { body: `${label} ${i}`, mediaRecordIds: [id] });
  }
  return hashes;
}

describe.skipIf(!COUNT)('media-heavy transfer between two stores (synthetic, on request)', () => {
  it('carries every photo exactly, only new ones in a changes-only package, and keeps the other branch’s photos with their bytes', { timeout: 120 * 60_000 }, async () => {
    const set = deviceSet('gus-transfer-media');
    const stages: Record<string, number> = {};
    const sizes: Record<string, number> = {};
    const stage = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      const t = performance.now();
      const result = await work();
      stages[name] = Math.round((performance.now() - t) / 100) / 10;
      return result;
    };
    try {
      const tablet = set.device('tablet');
      const desk = set.device('desk');
      const made = await stage('0. build: photo captures (seconds)', () =>
        tablet.run(async (db) => {
          await ensureNotebook(db);
          confirmTransfer();
          return photoCaptures(db, 1, COUNT, 'Plate photo');
        }),
      );
      await desk.run(async () => confirmTransfer());

      // 1. The whole notebook, photos and all, to a new device.
      const whole = set.file('whole');
      await stage('1a. hand over complete package (seconds)', () => tablet.run((db) => handOver(db, whole, 'media')));
      sizes['complete package (MB)'] = MB(statSync(whole).size);
      const adopted = await stage('1b. receive complete package into a new device (seconds)', () => desk.run((db) => receiveHandover(db, whole)));
      expect(adopted.kind).toBe('adopt');
      await stage('1c. deep integrity on the receiver: every blob re-hashed (seconds)', () =>
        desk.run(async (db) => {
          expect(await checkIntegrity(db, { deep: true })).toEqual([]);
          for (const hash of [made[0]!, made[Math.floor(made.length / 2)]!, made[made.length - 1]!]) {
            const blob = await getBlob(db, hash);
            expect(await sha256Hex(await blob!.arrayBuffer())).toBe(hash);
          }
          expect(await db.mediaRecords.count()).toBe(COUNT);
        }),
      );
      const code = await desk.run(async (db) => (await receivedCode(db))!);
      await tablet.run((db) => confirmHandover(db, code));

      // 2. New photos on the desk travel back alone.
      const extra = Math.max(2, Math.round(COUNT / 10));
      await desk.run((db) => photoCaptures(db, 10_000, extra, 'Desk photo'));
      const changes = set.file('changes');
      await stage('2a. hand back changes-only package (seconds)', () => desk.run((db) => handOver(db, changes, 'media')));
      sizes['changes-only package (MB)'] = MB(statSync(changes).size);
      sizes['new photos (MB)'] = MB(extra * KB * 1024);
      const applied = (await stage('2b. receive changes-only package (seconds)', () => tablet.run((db) => receiveHandover(db, changes)))) as Receipt;
      expect(applied.kind).toBe('apply');
      expect(applied.manifest.media).toHaveLength(extra);
      expect(await tablet.run(notebookVector)).toEqual(await desk.run(notebookVector));

      // 3. Two branches, photos on both: the tablet hands over, takes editing back, and both take photos.
      const third = set.file('third');
      await tablet.run((db) => handOver(db, third, 'media'));
      await desk.run((db) => receiveHandover(db, third));
      await tablet.run((db) => takeAuthorityHere(db));
      const branch = Math.max(2, Math.round(COUNT / 20));
      await tablet.run((db) => photoCaptures(db, 20_000, branch, 'Tablet branch photo'));
      const theirs = await desk.run(async (db) => {
        const first = (await db.captures.toArray()).find((c) => c.body === 'Plate photo 1')!;
        await editCapture(db, first.id, { body: 'Plate photo 1, corrected at the desk' });
        return photoCaptures(db, 30_000, branch, 'Desk branch photo');
      });
      const back = set.file('back');
      await desk.run((db) => handOver(db, back, 'media'));
      sizes['diverged package (MB)'] = MB(statSync(back).size);
      const diverged = (await stage('3a. receive two branches: keep the other branch’s versions (seconds)', () => tablet.run((db) => receiveHandover(db, back)))) as Receipt;
      expect(diverged.kind).toBe('diverged');
      await tablet.run(async (db) => {
        expect(await outstandingCount(db)).toBeGreaterThan(0);
        await collectUnreferencedBlobs(db);
        await engine().sweep(0);
        for (const hash of theirs) expect(await sha256Hex(await (await getBlob(db, hash))!.arrayBuffer())).toBe(hash);
      });
      const backup = set.file('backup').replace('.gus-transfer', '.zip');
      const written = await stage('3b. back up with versions outstanding (seconds)', () => tablet.run((db) => writeBackupFile(db, backup, { appVersion: 'media' })));
      for (const hash of theirs) expect(written.media.map((m) => m.hash)).toContain(hash);
      sizes['backup with versions outstanding (MB)'] = MB(statSync(backup).size);
      await stage('3c. bring the other branch’s new photo captures across (seconds)', () =>
        tablet.run(async (db) => {
          const view = await reconciliationView(db);
          await bringCapturesAcross(db, Object.fromEntries(view.subjects.filter((s) => s.additive).map((s) => [s.key, s.fingerprint])));
          for (const hash of theirs) expect((await db.mediaRecords.where('blobHash').equals(hash).toArray()).some((m) => !m.deletedAt)).toBe(true);
          expect(await checkIntegrity(db, { deep: true })).toEqual([]);
        }),
      );

      const report = {
        photos: COUNT,
        photoKb: KB,
        stages,
        sizes,
        completeReceiptSteps: 'timings' in adopted ? adopted.timings : null,
        changesReceiptSteps: applied.timings,
        divergedReceiptSteps: diverged.timings,
        core: process.env.GUS_STORE_RELEASE === '1' ? 'release' : 'debug',
      };
      if (process.env.GUS_SCALE_REPORT) writeFileSync(process.env.GUS_SCALE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
    } finally {
      await set.close();
    }
  });
});
