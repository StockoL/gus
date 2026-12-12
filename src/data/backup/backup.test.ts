import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { addMedia, getBlob } from '../mediaStore';
import { ensureNotebook, setSetting, tombstone } from '../records';
import { SCHEMA_VERSION, type GusDatabase } from '../schema';
import { emptyDatabase, expectIntegrity, freshDatabase, syntheticImage } from '../testing';
import { BACKUP_FORMAT_VERSION, BackupError, type BackupManifest } from './format';
import { restoreBackup } from './restoreBackup';
import { backupToBlob, writeBackup } from './writeBackup';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const track = <T extends GusDatabase>(db: T) => (opened.push(db), db);

/** A synthetic notebook covering every S0 record kind and state. */
async function notebook(): Promise<GusDatabase> {
  const db = track(await freshDatabase());
  await setSetting(db, 'units', 'metric');
  await setSetting(db, 'kitchen.name', 'Example Kitchen');
  await setSetting(db, 'gone', true);
  await tombstone(db, 'settings', 'gone');
  await addMedia(db, syntheticImage(1, 4096), { restriction: 'personal' });
  await addMedia(db, syntheticImage(1, 4096), { restriction: 'workplace' }); // shares the blob
  await addMedia(db, syntheticImage(2, 2048), { inherentlyWorkplace: true });
  const deleted = await addMedia(db, syntheticImage(3, 1024));
  await tombstone(db, 'mediaRecords', deleted);
  return db;
}

/** Every canonical table, sorted, with blobs as their bytes. */
async function snapshot(db: GusDatabase) {
  const tables: Record<string, unknown[]> = {};
  for (const name of ['settings', 'mediaRecords', 'blobs']) {
    const rows = (await db.table(name).toArray()) as Record<string, unknown>[];
    tables[name] = await Promise.all(
      rows
        .sort((a, b) => String(a.id ?? a.hash).localeCompare(String(b.id ?? b.hash)))
        .map(async (row) => (name === 'blobs' ? { ...row, blob: [...new Uint8Array(await (await getBlob(db, String(row.hash)))!.arrayBuffer())], createdAt: 'any' } : row)),
    );
  }
  const notebookMeta = (await db.meta.get('notebook'))?.value;
  return { tables, notebookMeta };
}

async function bytesOf(db: GusDatabase): Promise<{ bytes: Uint8Array; manifest: BackupManifest }> {
  const { blob, manifest } = await backupToBlob(db, { appVersion: 'test' });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), manifest };
}

describe('backup format v1: round trip (§8.5)', () => {
  it('restores every record, tombstone, restriction and blob exactly', async () => {
    const source = await notebook();
    const { bytes, manifest } = await bytesOf(source);
    const target = track(await emptyDatabase());
    const result = await restoreBackup(target, bytes);

    expect(await snapshot(target)).toEqual(await snapshot(source));
    expect(result.counts).toMatchObject({ settings: 3, mediaRecords: 4 });
    expect(result.mediaRestored).toBe(3);
    expect(manifest).toMatchObject({ format: 'gus-backup', backupFormatVersion: BACKUP_FORMAT_VERSION, kind: 'complete', schemaVersion: SCHEMA_VERSION, omitted: [] });
    await expectIntegrity(target);
  });

  it('round-trips twice without drift', async () => {
    const source = await notebook();
    const once = track(await emptyDatabase());
    await restoreBackup(once, (await bytesOf(source)).bytes);
    const twice = track(await emptyDatabase());
    await restoreBackup(twice, (await bytesOf(once)).bytes);
    expect(await snapshot(twice)).toEqual(await snapshot(source));
  });

  it('streams: restores from a Blob, chunk by chunk', async () => {
    const source = await notebook();
    const { blob } = await backupToBlob(source, { appVersion: 'test' });
    const target = track(await emptyDatabase());
    await restoreBackup(target, blob);
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });

  it('writes in order: manifest, records, then each blob, as a stream of chunks', async () => {
    const source = await notebook();
    const chunks: number[] = [];
    const parts: Uint8Array[] = [];
    await writeBackup(source, (chunk) => void (chunks.push(chunk.length), parts.push(chunk)), { appVersion: 'test' });
    expect(chunks.length).toBeGreaterThan(3);
    const all = new Uint8Array(chunks.reduce((a, b) => a + b, 0));
    let at = 0;
    for (const p of parts) (all.set(p, at), (at += p.length));
    const names = Object.keys(unzipSync(all));
    expect(names.slice(0, 2)).toEqual(['manifest.json', 'data.json']);
    expect(names.slice(2).every((n) => n.startsWith('media/'))).toBe(true);
  });

  it('a restore can start a new epoch, and the device identity is never the backup’s', async () => {
    const source = await notebook();
    const target = track(await emptyDatabase());
    await restoreBackup(target, (await bytesOf(source)).bytes, { newEpoch: true });
    const before = await ensureNotebook(source);
    const after = await ensureNotebook(target);
    expect(after.notebook.notebookId).toBe(before.notebook.notebookId);
    expect(after.notebook.epoch).not.toBe(before.notebook.epoch);
    expect(after.device.deviceId).not.toBe(before.device.deviceId);
  });
});

describe('backup format v1: refuses what it can’t trust', () => {
  async function tampered(change: (files: Record<string, Uint8Array>) => void): Promise<Uint8Array> {
    const source = await notebook();
    const files = unzipSync((await bytesOf(source)).bytes);
    change(files);
    // Rebuild with the manifest first, as Gus writes it.
    const ordered: Record<string, Uint8Array> = {};
    if (files['manifest.json']) ordered['manifest.json'] = files['manifest.json'];
    for (const [name, value] of Object.entries(files)) if (name !== 'manifest.json') ordered[name] = value;
    return zipSync(ordered);
  }
  const manifestOf = (files: Record<string, Uint8Array>) => JSON.parse(strFromU8(files['manifest.json']!)) as BackupManifest;
  const setManifest = (files: Record<string, Uint8Array>, m: BackupManifest) => (files['manifest.json'] = strToU8(JSON.stringify(m)));

  const cases: [string, (files: Record<string, Uint8Array>) => void, string][] = [
    ['a changed record', (f) => (f['data.json'] = strToU8(strFromU8(f['data.json']!).replace('metric', 'imperial'))), 'data-hash-mismatch'],
    ['a damaged photo', (f) => {
      const name = Object.keys(f).find((n) => n.startsWith('media/'))!;
      f[name] = f[name]!.map((b, i) => (i === 10 ? b ^ 1 : b));
    }, 'media-hash-mismatch'],
    ['a missing photo', (f) => delete f[Object.keys(f).find((n) => n.startsWith('media/'))!], 'media-missing'],
    ['no manifest', (f) => delete f['manifest.json'], 'missing-manifest'],
    ['no records', (f) => delete f['data.json'], 'missing-data'],
    ['an unlisted file', (f) => (f['media/0000'] = new Uint8Array([1])), 'unexpected-file'],
    ['a newer schema', (f) => setManifest(f, { ...manifestOf(f), schemaVersion: 99 }), 'newer-schema'],
    ['an unknown format version', (f) => setManifest(f, { ...manifestOf(f), backupFormatVersion: 2 }), 'unsupported-format-version'],
    ['a Mep backup', (f) => setManifest(f, { ...manifestOf(f), format: 'mep-export' as never }), 'unknown-format'],
    ['counts that don’t match', (f) => setManifest(f, { ...manifestOf(f), counts: { settings: 99, mediaRecords: 4 } }), 'count-mismatch'],
  ];

  it.each(cases)('refuses %s', async (_label, change, problem) => {
    const bytes = await tampered(change);
    const target = track(await emptyDatabase());
    await expect(restoreBackup(target, bytes)).rejects.toMatchObject({ problem });
  });

  it('refuses something that isn’t a zip at all', async () => {
    const target = track(await emptyDatabase());
    await expect(restoreBackup(target, strToU8('not a zip file'))).rejects.toBeInstanceOf(BackupError);
  });

  it('never restores into a notebook that already holds records', async () => {
    const source = await notebook();
    const target = track(await notebook());
    await expect(restoreBackup(target, (await bytesOf(source)).bytes)).rejects.toMatchObject({ problem: 'target-not-empty' });
  });
});
