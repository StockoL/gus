/**
 * Bounded restore (F2 closure): the storage core streams a backup's records
 * straight into staging and the page applies the rules a batch at a time. The
 * result must be the notebook the reference reader restores (it holds the
 * backup whole and writes it in one transaction), derived tables included:
 * the uses indexes and the search entries, rebuilt in batches here and in one
 * transaction there. On the library fixture: preparations with formulations,
 * revisions and nested preparations, dishes with lines, menus, products,
 * suppliers, archived records, a plating photo.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackupFile, writeBackupFile } from '../../../src/data/backup/fileBackup';
import { restoreBackup } from '../../../src/data/backup/restoreBackup';
import { checkIntegrity } from '../../../src/data/integrity';
import { DERIVED_TABLES, GusDatabase, RECORD_TABLES } from '../../../src/data/schema';
import { searchNotebook } from '../../../src/data/search';
import { freshNotebook } from '../../../src/data/testing';
import { buildNotebook } from './build';
import { LIBRARY } from './library';

const opened: GusDatabase[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    if (db.name !== 'gus') await GusDatabase.delete(db.name);
  }
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function staging(): Promise<GusDatabase> {
  const db = new GusDatabase(`gus-staging-restore-${crypto.randomUUID()}`);
  await db.open();
  opened.push(db);
  return db;
}

/** Every record and derived table, each sorted by key, and the identity apart from the epoch. */
async function everything(db: GusDatabase): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const name of [...RECORD_TABLES, ...DERIVED_TABLES]) {
    const rows = (await db.table(name).toArray()) as Record<string, unknown>[];
    const key = (r: Record<string, unknown>) => String(r.id ?? r.key ?? r.hash ?? JSON.stringify(r));
    out[name] = rows.sort((a, b) => key(a).localeCompare(key(b)));
  }
  out.blobs = ((await db.blobs.toArray()) as { hash: string; size: number; type: string }[]).map((b) => ({ hash: b.hash, size: b.size, type: b.type })).sort((a, b) => a.hash.localeCompare(b.hash));
  const { epoch: _epoch, ...notebook } = ((await db.meta.get('notebook'))?.value ?? {}) as Record<string, unknown>;
  out.notebook = notebook;
  return out;
}

describe('bounded restore (F2 closure)', () => {
  it('restores the library fixture through the core, in batches, to exactly what the reference reader restores, derived tables included', async () => {
    const source = await freshNotebook();
    opened.push(source);
    await buildNotebook(source, LIBRARY);
    const dir = mkdtempSync(join(tmpdir(), 'gus-restore-'));
    dirs.push(dir);
    const path = join(dir, 'library.zip');
    const manifest = await writeBackupFile(source, path, { appVersion: 'test' });

    const bounded = await staging();
    const result = await restoreBackupFile(bounded, path);
    const reference = await staging();
    await restoreBackup(reference, new Uint8Array(readFileSync(path)));

    expect(result.counts).toEqual(manifest.counts);
    const [a, b] = [await everything(bounded), await everything(reference)];
    for (const table of Object.keys(b)) expect(a[table], table).toEqual(b[table]);
    // And the same as the notebook that was backed up.
    const original = await everything(source);
    for (const table of RECORD_TABLES) expect(a[table], `${table} as backed up`).toEqual(original[table]);
    for (const table of DERIVED_TABLES) expect(a[table], `${table} as derived in the notebook`).toEqual(original[table]);
    expect(await checkIntegrity(bounded, { deep: true })).toEqual([]);

    // The restored search answers as the original does.
    for (const text of ['hollandaise', 'romesco', 'butter', 'puree']) {
      const names = async (db: GusDatabase) => JSON.stringify(await searchNotebook(db, text, { archived: true, kitchenId: null }), (k, v: unknown) => (k === 'href' || k === 'recordId' || k === 'key' || k === 'opens' ? undefined : v));
      expect(await names(bounded), text).toBe(await names(source));
    }
  }, 120_000);

  it('a refused backup leaves staging empty: nothing is committed until the whole archive is checked', async () => {
    const source = await freshNotebook();
    opened.push(source);
    await buildNotebook(source, LIBRARY);
    const dir = mkdtempSync(join(tmpdir(), 'gus-restore-'));
    dirs.push(dir);
    const path = join(dir, 'library.zip');
    await writeBackupFile(source, path, { appVersion: 'test' });
    // Cut short in the media after data.json: the records were all read and checked, then the archive fails.
    const bytes = readFileSync(path);
    const cut = join(dir, 'cut.zip');
    writeFileSync(cut, bytes.subarray(0, bytes.length - 200));
    const target = await staging();
    await expect(restoreBackupFile(target, cut)).rejects.toThrow();
    for (const name of RECORD_TABLES) expect(await target.table(name).count(), name).toBe(0);
  }, 120_000);
});
