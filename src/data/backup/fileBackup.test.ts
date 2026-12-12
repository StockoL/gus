import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { addMedia } from '../mediaStore';
import { setSetting, tombstone } from '../records';
import { RECORD_TABLES, type GusDatabase } from '../schema';
import { emptyDatabase, expectIntegrity, freshDatabase, seedDifficultCases, syntheticImage } from '../testing';
import { writeBackupFile, restoreBackupFile } from './fileBackup';
import { BackupError } from './format';
import { restoreBackup } from './restoreBackup';
import { backupToBlob } from './writeBackup';

/**
 * The storage core's backups (F1-6, W5.1–W5.6) against the TypeScript
 * reference: each restores the other's backups to the same notebook, every
 * refusal is the same, a full disk loses nothing, and damage is never restored.
 */
const dir = mkdtempSync(join(tmpdir(), 'gus-backup-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const track = <T extends GusDatabase>(db: T) => (opened.push(db), db);
let n = 0;
const file = (name = 'backup') => join(dir, `${name}-${++n}.zip`);

/** A synthetic notebook with every record kind, tombstones, shared and deleted media. */
async function notebook(): Promise<GusDatabase> {
  const db = track(await freshDatabase());
  await seedDifficultCases(db);
  await setSetting(db, 'units', 'metric');
  await setSetting(db, 'gone', true);
  await tombstone(db, 'settings', 'gone');
  await addMedia(db, syntheticImage(1, 4096), { restriction: 'personal' });
  await addMedia(db, syntheticImage(1, 4096), { restriction: 'workplace' });
  const deleted = await addMedia(db, syntheticImage(3, 1024));
  await tombstone(db, 'mediaRecords', deleted);
  return db;
}

/** The whole notebook as canonical JSON: every record table sorted, blobs by their bytes' hash, the identity. */
async function canonical(db: GusDatabase): Promise<string> {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sortKeys(x)])) : v;
  const tables: Record<string, unknown> = {};
  for (const name of RECORD_TABLES) tables[name] = ((await db.table(name).toArray()) as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
  const blobs = await Promise.all(
    ((await db.blobs.toArray()) as { hash: string; size: number; type: string; blob: Blob }[]).map(async (b) => ({
      hash: b.hash,
      size: b.size,
      type: b.type,
      bytes: createHash('sha256').update(new Uint8Array(await b.blob.arrayBuffer())).digest('hex'),
    })),
  );
  return JSON.stringify(sortKeys({ tables, blobs: blobs.sort((a, b) => a.hash.localeCompare(b.hash)), notebook: (await db.meta.get('notebook'))?.value }));
}

describe('backups through the storage core, against the TypeScript reference (W5.1)', () => {
  it('a backup written by the core restores, by the reference reader, to the same notebook', async () => {
    const source = await notebook();
    const path = file();
    const manifest = await writeBackupFile(source, path, { appVersion: 'test' });
    expect(manifest.media.length).toBe(2);
    const target = track(await emptyDatabase());
    await restoreBackup(target, new Uint8Array(readFileSync(path)));
    expect(await canonical(target)).toBe(await canonical(source));
    await expectIntegrity(target);
  });

  it('a backup written by the reference restores, through the core, to the same notebook', async () => {
    const source = await notebook();
    const path = file();
    writeFileSync(path, new Uint8Array(await (await backupToBlob(source, { appVersion: 'test' })).blob.arrayBuffer()));
    const target = track(await emptyDatabase());
    const result = await restoreBackupFile(target, path);
    expect(result.mediaRestored).toBe(2);
    expect(await canonical(target)).toBe(await canonical(source));
    await expectIntegrity(target);
  });

  it('core to core, and the two writers agree on everything but the time', async () => {
    const source = await notebook();
    const path = file();
    const core = await writeBackupFile(source, path, { appVersion: 'test' });
    const { blob, manifest: reference } = await backupToBlob(source, { appVersion: 'test' });
    // data.json's bytes differ (key order), so its hash and size do; its content doesn't.
    const same = (m: typeof core) => ({ ...m, createdAt: '', data: { file: m.data.file } });
    expect(same(core)).toEqual(same(reference));
    const sorted = (bytes: Uint8Array) => JSON.stringify(JSON.parse(strFromU8(bytes)), (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
    expect(sorted(unzipSync(new Uint8Array(readFileSync(path)))['data.json']!)).toBe(sorted(unzipSync(new Uint8Array(await blob.arrayBuffer()))['data.json']!));
    const target = track(await emptyDatabase());
    await restoreBackupFile(target, path);
    expect(await canonical(target)).toBe(await canonical(source));
  });

  it('Zip64 records, as a backup over 4 GiB has, restore through the core; the in-page reader refuses them as too large', async () => {
    const source = await notebook();
    const path = file();
    const manifest = await writeBackupFile(source, path, { appVersion: 'test', forceZip64: true });
    expect(manifest).not.toHaveProperty('readBack');
    const target = track(await emptyDatabase());
    expect((await restoreBackupFile(target, path)).mediaRestored).toBe(2);
    expect(await canonical(target)).toBe(await canonical(source));
    await expect(restoreBackup(track(await emptyDatabase()), new Uint8Array(readFileSync(path)))).rejects.toMatchObject({ problem: 'too-large' });
  });

  it('a new epoch when asked; never the backup’s device identity', async () => {
    const source = await notebook();
    const path = file();
    await writeBackupFile(source, path, { appVersion: 'test' });
    const target = track(await emptyDatabase());
    await restoreBackupFile(target, path, { newEpoch: true });
    const [a, b] = [(await source.meta.get('notebook'))!.value, (await target.meta.get('notebook'))!.value] as { notebookId: string; epoch: string }[];
    expect(b!.notebookId).toBe(a!.notebookId);
    expect(b!.epoch).not.toBe(a!.epoch);
    expect(await target.meta.get('device')).toBeUndefined();
  });
});

describe('refusals, as the reference gives them (W5.2–W5.4)', () => {
  /** Rewrites a backup's entries, keeping it a valid zip. */
  async function altered(change: (files: Record<string, Uint8Array>) => void): Promise<string> {
    const source = await notebook();
    const path = file();
    await writeBackupFile(source, path, { appVersion: 'test' });
    const files = unzipSync(new Uint8Array(readFileSync(path)));
    change(files);
    const out = file('altered');
    // Manifest first, as Gus writes it; media stored.
    const ordered = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a === 'manifest.json' ? -1 : b === 'manifest.json' ? 1 : a === 'data.json' ? -1 : b === 'data.json' ? 1 : a.localeCompare(b))));
    writeFileSync(out, zipSync(Object.fromEntries(Object.entries(ordered).map(([k, v]) => [k, [v, { level: k.startsWith('media/') ? 0 : 6 }]]))));
    return out;
  }
  const manifestOf = (files: Record<string, Uint8Array>) => JSON.parse(strFromU8(files['manifest.json']!)) as Record<string, unknown>;
  const both = async (path: string) => {
    const outcome = async (restore: () => Promise<unknown>) => {
      try {
        await restore();
        return 'restored';
      } catch (e) {
        expect(e).toBeInstanceOf(BackupError);
        return (e as BackupError).problem;
      }
    };
    const viaCore = await outcome(async () => restoreBackupFile(track(await emptyDatabase()), path));
    const viaReference = await outcome(async () => restoreBackup(track(await emptyDatabase()), new Uint8Array(readFileSync(path))));
    return { viaCore, viaReference };
  };

  it.each([
    ['newer-schema', (f: Record<string, Uint8Array>) => (f['manifest.json'] = strToU8(JSON.stringify({ ...manifestOf(f), schemaVersion: 999 })))],
    ['unknown-format', (f: Record<string, Uint8Array>) => (f['manifest.json'] = strToU8(JSON.stringify({ ...manifestOf(f), format: 'other' })))],
    ['unsupported-format-version', (f: Record<string, Uint8Array>) => (f['manifest.json'] = strToU8(JSON.stringify({ ...manifestOf(f), backupFormatVersion: 2 })))],
    ['data-hash-mismatch', (f: Record<string, Uint8Array>) => (f['data.json'] = strToU8(strFromU8(f['data.json']!).replace('metric', 'imperi')))],
    ['unexpected-file', (f: Record<string, Uint8Array>) => (f['extra.txt'] = strToU8('hidden'))],
    ['media-missing', (f: Record<string, Uint8Array>) => delete f[Object.keys(f).find((k) => k.startsWith('media/'))!]],
    ['media-hash-mismatch', (f: Record<string, Uint8Array>) => {
      const k = Object.keys(f).find((x) => x.startsWith('media/'))!;
      const b = f[k]!.slice();
      b[10]! ^= 1;
      f[k] = b;
    }],
    ['missing-manifest', (f: Record<string, Uint8Array>) => delete f['manifest.json']],
  ])('%s', async (problem, change) => {
    expect(await both(await altered(change))).toEqual({ viaCore: problem, viaReference: problem });
  });

  it('a backup is only restored into an empty notebook', async () => {
    const source = await notebook();
    const path = file();
    await writeBackupFile(source, path, { appVersion: 'test' });
    await expect(restoreBackupFile(source, path)).rejects.toMatchObject({ problem: 'target-not-empty' });
  });

  it('a file that isn’t there, or isn’t a zip, says so', async () => {
    await expect(restoreBackupFile(track(await emptyDatabase()), join(dir, 'nowhere.zip'))).rejects.toMatchObject({ code: 'not-found' });
    const junk = file('junk');
    writeFileSync(junk, 'not a zip at all, just some words that go on for a while');
    await expect(restoreBackupFile(track(await emptyDatabase()), junk)).rejects.toMatchObject({ problem: 'not-a-backup' });
  });
});

describe('damage and interruption (W5.3, W5.5, F1-20)', () => {
  it('never restores anything different when one byte is wrong, or the file is cut short or added to', async () => {
    const source = track(await freshDatabase());
    await addMedia(source, syntheticImage(7, 512), { restriction: 'personal' });
    const path = file();
    await writeBackupFile(source, path, { appVersion: 'test' });
    const good = new Uint8Array(readFileSync(path));
    const right = await canonical(source);
    // One target, kept while restores are refused (a refusal leaves it empty) and replaced after one that restored.
    let target: GusDatabase | null = null;
    const outcome = async (bytes: Uint8Array) => {
      const p = file('damaged');
      writeFileSync(p, bytes);
      target ??= await emptyDatabase();
      try {
        await restoreBackupFile(target, p);
        const result = await canonical(target);
        await target.delete();
        target = null;
        return result;
      } catch (e) {
        expect(e).toBeInstanceOf(BackupError);
        expect(await target!.mediaRecords.count()).toBe(0);
        return 'refused';
      } finally {
        rmSync(p, { force: true });
      }
    };
    for (let i = 0; i < good.length; i += 3) {
      const bad = good.slice();
      bad[i]! ^= 1 << (i % 8);
      // A changed byte in a zip's own bookkeeping (a timestamp) can leave the content intact; anything else is refused.
      expect(['refused', right], `byte ${i}`).toContain(await outcome(bad));
    }
    for (const cut of [1, 10, 100, good.length >> 1]) expect(await outcome(good.subarray(0, good.length - cut))).toBe('refused');
    expect(await outcome(Uint8Array.from([...good, 0]))).toBe('refused');
    expect(await outcome(Uint8Array.from([0, ...good]))).toBe('refused');
    await (target as GusDatabase | null)?.delete();
  }, 120_000);

  it('a full disk while writing reports no-space, leaves the earlier backup as it was, and no partial file', async () => {
    const source = await notebook();
    const path = file();
    await writeBackupFile(source, path, { appVersion: 'test' });
    const before = readFileSync(path);
    await setSetting(source, 'units', 'imperial');
    await expect(writeBackupFile(source, path, { appVersion: 'test', simulateFullAfter: 2000 })).rejects.toMatchObject({ code: 'no-space' });
    expect(readFileSync(path).equals(before)).toBe(true);
    expect(existsSync(`${path}.partial`)).toBe(false);
    expect(readdirSync(dir).filter((f) => f.endsWith('.partial'))).toEqual([]);
    // The notebook itself is untouched, and a later backup works.
    await writeBackupFile(source, path, { appVersion: 'test' });
    const target = track(await emptyDatabase());
    await restoreBackupFile(target, path);
    expect(await canonical(target)).toBe(await canonical(source));
  });
});
