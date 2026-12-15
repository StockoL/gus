/**
 * Schema 8 (W5.7): archiving for ingredients, products, suppliers, dishes and menus.
 *
 * The upgrade is a row fix only (`rowFixes.ts → fixArchivedV8`): rows written before it
 * get `archivedAt: null`, nothing else changes, and restoring a schema 7 backup applies
 * the same fix.
 */
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../backup/restoreBackup';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, DATA_FILE, MANIFEST_FILE, type BackupManifest } from '../backup/format';
import { sha256Hex } from '../mediaStore';
import { ensureNotebook, stampNew } from '../records';
import { ARCHIVABLE_V8 } from '../rowFixes';
import { GusDatabase, RECORD_TABLES, SCHEMA_VERSION, type NotebookMeta } from '../schema';
import { emptyDatabase, expectIntegrity } from '../testing';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});

type Row = Record<string, unknown> & { id: string };

/** One row of each archivable kind, as a schema 7 build wrote it: no `archivedAt`. */
const V7_ROWS: Record<(typeof ARCHIVABLE_V8)[number], Row[]> = {
  ingredients: [{ id: 'i-1', name: 'Shallot', aliases: [], kind: 'basic', allergens: null, density: null, unitWeights: {}, yieldLossPercent: null }],
  suppliers: [{ id: 's-1', kitchenId: null, name: 'Example Greengrocer', contact: '', cutOff: null, minimumOrder: null, deliveryDays: [] }],
  products: [{ id: 'pr-1', ingredientId: 'i-1', kitchenId: null, supplierId: 's-1', brand: '', pack: null, contains: [], mayContain: [], labelPhotoId: null, checkedOn: null, price: null, priceDate: null }],
  dishes: [{ id: 'd-1', name: 'Example dish', description: '', kitchenId: null, restriction: 'personal', platingPhotoId: null, platingSpec: '', tagIds: [] }],
  menus: [{ id: 'm-1', name: 'Example menu', kitchenId: null, restriction: 'personal', typeId: null, status: 'coming-up', starts: null, ends: null, copiedFromId: null, days: [], serviceIds: [] }],
};

async function v7Notebook(name: string): Promise<void> {
  const db = new GusDatabase(name, { maxVersion: 7 });
  await db.open();
  await ensureNotebook(db);
  for (const table of ARCHIVABLE_V8) await db.table(table).bulkAdd(await stampNew(db, V7_ROWS[table] as never));
  db.close();
}

async function rowsOf(name: string, maxVersion: number): Promise<Record<string, Row[]>> {
  const db = new GusDatabase(name, { maxVersion });
  await db.open();
  const out: Record<string, Row[]> = {};
  // Tables added after the version being read (F3's captures) don't exist there yet: empty.
  const declared = new Set(db.tables.map((t) => t.name));
  for (const table of RECORD_TABLES) out[table] = declared.has(table) ? ((await db.table(table).toArray()) as Row[]) : [];
  out.meta = (await db.meta.toArray()) as unknown as Row[];
  db.close();
  return out;
}

describe('a schema 7 notebook', () => {
  it('upgrades by adding archivedAt: null to the five kinds, every other field and the change metadata as they were', async () => {
    const name = `gus-unit-v8-${crypto.randomUUID()}`;
    await v7Notebook(name);
    const before = await rowsOf(name, 7);
    for (const table of ARCHIVABLE_V8) expect(before[table]![0], table).not.toHaveProperty('archivedAt');
    const db = new GusDatabase(name);
    opened.push(db);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    for (const table of ARCHIVABLE_V8) expect(await db.table(table).toArray(), table).toEqual(before[table]!.map((r) => ({ ...r, archivedAt: null })));
    await expectIntegrity(db);
  });
});

describe('restoring a schema 7 backup', () => {
  it('applies the same row fix', async () => {
    const name = `gus-unit-v8-backup-${crypto.randomUUID()}`;
    await v7Notebook(name);
    const rows = await rowsOf(name, 7);
    const notebook = rows.meta!.find((m) => m.key === 'notebook')!.value as NotebookMeta;
    const tables = Object.fromEntries(RECORD_TABLES.map((t) => [t, rows[t]!]));
    const data = strToU8(JSON.stringify({ notebook, tables }));
    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      backupFormatVersion: BACKUP_FORMAT_VERSION,
      appVersion: 'v7-test',
      schemaVersion: 7,
      kind: 'complete',
      createdAt: new Date().toISOString(),
      notebookId: notebook.notebookId,
      epoch: notebook.epoch,
      counts: Object.fromEntries(Object.entries(tables).map(([t, r]) => [t, r.length])),
      data: { file: DATA_FILE, sha256: await sha256Hex(data), size: data.length },
      media: [],
      omitted: [],
    };
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, zipSync({ [MANIFEST_FILE]: strToU8(JSON.stringify(manifest)), [DATA_FILE]: data }));
    for (const table of ARCHIVABLE_V8) expect(await target.table(table).toArray(), table).toEqual(rows[table]!.map((r) => ({ ...r, archivedAt: null })));
    await expectIntegrity(target);
    await new GusDatabase(name).delete();
  });
});
