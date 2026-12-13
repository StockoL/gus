/**
 * Where the mapping reads a Mep export from (F2 W2; D165 obligation 2).
 *
 * The mapping (map.ts) never holds the export: it asks a `MepSource` for one
 * table at a time, in batches, and for the rows related to one record (a
 * version's lines, a variation's versions). Two sources give the same rows:
 *
 * - `nativeSource`: the export as the storage core read it into a scratch
 *   database (store/src/mep.rs): streamed, bounded, used by the app.
 * - `memorySource`: the reference reader's result (readMepExport.ts), whole
 *   in memory: the frozen reference the tests compare the native path with.
 *
 * Rows come out as Mep v14 rows, exactly as the reference reader makes them:
 * the frozen row fixes (upgradeRow), then the fixes that need other tables
 * (v10 assignment links, v14 workplace marks, the v8 dish kitchens), the dish
 * line rules, and the reader's checks. The cross-table fixes are worked out
 * from compact projections (ids and the few fields each rule reads), never
 * from whole tables, and applied to each row as it's read.
 *
 * Mechanical reading is the core's (F2 W4 review B2): it checks every row's
 * key as it streams the file in, and cuts rows down to the fields a rule reads
 * where no frozen row fix changes that table for this export. The rules, the
 * row fixes, the refusals and their words stay here.
 */

import { Database } from '../store/database';
import { engine, StoreError, type MepExportSummary } from '../store/engine';
import { inferDishKitchens } from './legacy/dishKitchens';
import { linkAssignmentsToLines, markWorkplaceV14, ROW_FIXES, upgradeRow } from './legacy/migrations';
import { MEP_SCHEMA_VERSION, MEP_V14_TABLES, MepImportError, type MepBackup, type MepRow } from './legacy/readMepExport';

/** A photo or recording: what the mapping needs, no bytes (they're in the content store, or in `bytes` for the reference). */
export interface MepMediaInfo {
  id: string;
  type: string;
  workplace: boolean | null;
  createdAt: string;
  updatedAt: string;
  hash: string;
  size: number;
  /** The reference source only: the bytes, for staging without the core. */
  bytes?: Uint8Array;
}

export interface MepSource {
  schemaVersion: number;
  exportedAt: string | null;
  logicalHash: string;
  /** Tables in the export that Mep v14 didn't know, kept as legacy. */
  unexpectedTables: string[];
  transformations: string[];
  media: MepMediaInfo[];
  count(table: string): number;
  /** The table's rows as v14 rows, in order, `size` at a time. */
  batches(table: string, size?: number): AsyncGenerator<MepRow[]>;
  /** The rows of `table` whose grouping field (GROUP_BY) equals `value`, in order. */
  group(table: string, value: string): Promise<MepRow[]>;
  /**
   * The native source only: its scratch database, and the tables whose rows
   * there are already exactly the rows `batches` gives (no frozen row fix for
   * this export's version, no cross-table fix). Only those can be kept whole
   * by the core without passing through the page (F2-6 Option A).
   */
  scratch?: { name: string; unchanged: ReadonlySet<string> };
}

/** The related rows the mapping asks for together: lines and steps by version, versions by variation. */
export const GROUP_BY: Record<string, string> = { lines: 'versionId', steps: 'versionId', versions: 'variationId' };

// ─── The reference source ─────────────────────────────────────────────────

export function memorySource(backup: MepBackup): MepSource {
  const tables: Record<string, MepRow[]> = { ...backup.tables, ...backup.unexpectedTables };
  const groups = new Map<string, MepRow[]>();
  for (const [table, field] of Object.entries(GROUP_BY)) {
    for (const row of tables[table] ?? []) {
      const key = `${table}:${String(row[field])}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
  }
  return {
    schemaVersion: backup.schemaVersion,
    exportedAt: backup.exportedAt,
    logicalHash: backup.logicalHash,
    unexpectedTables: Object.keys(backup.unexpectedTables),
    transformations: backup.transformations,
    media: backup.media.map((m) => ({ id: m.id, type: m.type, workplace: m.workplace, createdAt: m.createdAt, updatedAt: m.updatedAt, hash: m.hash, size: m.size, bytes: m.bytes })),
    count: (table) => (tables[table] ?? []).length,
    async *batches(table, size = 500) {
      const rows = tables[table] ?? [];
      for (let i = 0; i < rows.length; i += size) yield rows.slice(i, i + size);
    },
    group: async (table, value) => groups.get(`${table}:${value}`) ?? [],
  };
}

// ─── The native source ────────────────────────────────────────────────────

/** The scratch database the core reads an export into (store/src/mep.rs). */
export class MepScratch extends Database {
  constructor(name: string) {
    if (!name.startsWith('gus-staging-')) throw new Error('A Mep scratch database is a staging database.');
    super(name);
    // blobs: the media the core copied, referenced while the scratch database exists (cleanup keeps them).
    this.version(1).stores({ mepRows: 'k, t, g', mepMedia: 'k', blobs: 'hash' });
  }
}

interface ScratchEntry {
  k: string;
  t: string;
  s: number;
  g: string | null;
  row: unknown;
}

/** The field every row of a Mep v14 table holds as its key (the reference reader's check). */
const keyField = (table: string) => (table === 'settings' ? 'key' : 'id');
const KEY_FIELDS: Record<string, string> = Object.fromEntries(MEP_V14_TABLES.map((t) => [t, keyField(t)]));

/** Rows per projection page: a few small fields each. */
const PROJECT_PAGE = 5000;

/**
 * Has the core read the export at `path` into a new scratch database, then
 * checks and prepares it as the reference reader does. Refusals are the
 * reference reader's (MepImportError). The caller drops the scratch database.
 */
export async function readMepExportNative(path: string, scratchName: string): Promise<MepSource> {
  const scratch = new MepScratch(scratchName);
  await scratch.open();
  let summary: MepExportSummary;
  try {
    summary = await engine().readMepExport({ path, into: scratchName, groupBy: GROUP_BY, mediaTable: 'media', mediaFileField: 'file', maxSchema: MEP_SCHEMA_VERSION, keyFields: KEY_FIELDS });
  } catch (error) {
    if (error instanceof StoreError && ['not-a-mep-backup', 'unsupported-format', 'newer-schema', 'damaged', 'missing-key', 'missing-media'].includes(error.code)) {
      throw new MepImportError(error.code as MepImportError['problem'], error.message);
    }
    throw error;
  }
  return prepareNative(scratch, summary);
}

async function prepareNative(scratch: MepScratch, summary: MepExportSummary): Promise<MepSource> {
  const fileVersion = summary.schemaVersion;
  const counts = new Map(summary.tables.map((t) => [t.name, t.count]));
  const known = MEP_V14_TABLES as readonly string[];
  const transformations: string[] = [];
  const unexpectedTables = summary.tables.map((t) => t.name).filter((t) => !known.includes(t));
  for (const name of unexpectedTables) transformations.push(`Table “${name}” isn’t one Mep v14 knew: kept as legacy.`);

  const rawBatches = async function* (table: string, size: number): AsyncGenerator<MepRow[]> {
    const n = counts.get(table) ?? 0;
    for (let i = 0; i < n; i += size) {
      const keys = Array.from({ length: Math.min(size, n - i) }, (_, j) => `${table}/${String(i + j).padStart(10, '0')}`);
      const entries = (await scratch.table<ScratchEntry>('mepRows').bulkGet(keys)) as (ScratchEntry | undefined)[];
      yield entries.map((e) => (e?.row ?? null) as MepRow);
    }
  };

  // The reference reader's checks, table by table (it refuses before anything is changed).
  // The core checked every row's key as it read the file; the refusal, its order and words are these.
  const keyless = new Set(summary.tables.filter((t) => t.keyless).map((t) => t.name));
  for (const name of known) {
    const n = counts.get(name);
    if (n === -1) throw new MepImportError('damaged', `The backup’s “${name}” data is damaged.`);
    if (keyless.has(name)) throw new MepImportError('missing-key', `The backup’s “${name}” data has a row without an ${keyField(name)}.`);
  }
  if (fileVersion < MEP_SCHEMA_VERSION) transformations.push(`Rows upgraded from schema ${fileVersion} to 14 with Mep’s own row fixes.`);

  /** Tables a frozen row fix changes between this export's version and 14. */
  const rowFixed = new Set<string>();
  for (let v = fileVersion + 1; v <= MEP_SCHEMA_VERSION; v++) for (const table of Object.keys(ROW_FIXES[v] ?? {})) rowFixed.add(table);

  const upgraded = (table: string, row: MepRow): MepRow => (known.includes(table) ? upgradeRow(table, structuredClone(row), fileVersion, MEP_SCHEMA_VERSION) : row);
  /**
   * Projects a table's upgraded rows to the few fields a rule reads (`fields`,
   * which `pick` reads). Where no row fix changes the table, the core cuts the
   * stored rows down (no whole rows into the page); where one does, the rows
   * are upgraded here, by the frozen fixes, as before.
   */
  const project = async <T>(table: string, fields: readonly string[], pick: (row: MepRow) => T): Promise<T[]> => {
    const out: T[] = [];
    if (rowFixed.has(table)) {
      for await (const rows of rawBatches(table, 1000)) for (const row of rows) out.push(pick(upgraded(table, row)));
      return out;
    }
    let after: number | null = null;
    for (;;) {
      const { rows } = await engine().mepProject(scratch.name, table, fields, after, PROJECT_PAGE);
      for (const r of rows) out.push(pick(r.v as MepRow));
      if (rows.length < PROJECT_PAGE) return out;
      after = rows[rows.length - 1]!.s;
    }
  };

  // Fixes that need other tables, worked out from projections and applied as rows are read.
  const patches = new Map<string, Map<string, Partial<MepRow>>>();
  const patch = (table: string, id: string, fields: Partial<MepRow>) => {
    const byId = patches.get(table) ?? new Map<string, Partial<MepRow>>();
    byId.set(id, { ...(byId.get(id) ?? {}), ...fields });
    patches.set(table, byId);
  };
  const id = (r: MepRow) => String(r.id);

  if (fileVersion < 10) {
    const assignments = await project('menuSectionAssignments', ['id', 'menuDishId', 'dishLineId', 'componentId'], (r) => ({ id: id(r), menuDishId: String(r.menuDishId), dishLineId: (r.dishLineId as string | null | undefined) ?? null, componentId: (r.componentId as string | null | undefined) ?? null }));
    const { links, orphans } = linkAssignmentsToLines({
      menuSectionAssignments: assignments,
      menuDishes: await project('menuDishes', ['id', 'dishId'], (r) => ({ id: id(r), dishId: String(r.dishId) })),
      dishComponents: await project('dishComponents', ['id', 'dishId', 'componentId', 'order'], (r) => ({ id: id(r), dishId: String(r.dishId), componentId: (r.componentId as string | null) ?? null, order: r.order as number | undefined })),
    });
    for (const a of assignments) patch('menuSectionAssignments', a.id, { dishLineId: links.get(a.id) ?? a.dishLineId ?? null });
    transformations.push(`Section assignments linked to dish lines (v10): ${links.size} linked, ${orphans.length} with no matching line.`);
  }
  if (fileVersion < 14) {
    const mediaRows = await project('media', ['id', 'workplace'], (r) => ({ id: id(r), workplace: (r.workplace as boolean | null) ?? null }));
    const variations = await project('variations', ['id', 'forkedFromId', 'workplace'], (r) => ({ id: id(r), forkedFromId: (r.forkedFromId as string | null) ?? null, workplace: r.workplace as boolean }));
    const { workplaceMedia, restoredForks } = markWorkplaceV14({
      media: mediaRows,
      products: await project('products', ['labelPhotoId'], (r) => ({ labelPhotoId: (r.labelPhotoId as string | null) ?? null })),
      sheets: await project('sheets', ['photoId'], (r) => ({ photoId: (r.photoId as string | null) ?? null })),
      dishes: await project('dishes', ['platingPhotoId', 'workplace'], (r) => ({ platingPhotoId: (r.platingPhotoId as string | null) ?? null, workplace: r.workplace as boolean })),
      variations,
    });
    for (const m of workplaceMedia) patch('media', m, { workplace: true });
    for (const v of restoredForks) patch('variations', v, { workplace: true });
    transformations.push(`Workplace marks (v14): ${workplaceMedia.length} photos marked workplace, ${restoredForks.length} copies of workplace recipes made workplace again.`);
  }

  // Mep filled a dish's kitchen after import when it had none (v8).
  const missing = (await project('dishes', ['id', 'kitchenId'], (r) => ({ id: id(r), has: r.kitchenId !== undefined }))).filter((d) => !d.has).map((d) => ({ id: d.id }));
  if (missing.length) {
    const inferred = inferDishKitchens({
      dishes: missing,
      menus: await project('menus', ['id', 'kitchenId', 'createdAt'], (r) => ({ id: id(r), kitchenId: r.kitchenId as string, createdAt: r.createdAt as string })),
      menuDishes: await project('menuDishes', ['menuId', 'dishId'], (r) => ({ menuId: String(r.menuId), dishId: String(r.dishId) })),
      dishComponents: await project('dishComponents', ['dishId', 'componentId'], (r) => ({ dishId: String(r.dishId), componentId: (r.componentId as string | null) ?? null })),
      variations: await project('variations', ['componentId', 'source', 'kitchenId'], (r) => ({ componentId: String(r.componentId), source: String(r.source ?? ''), kitchenId: (r.kitchenId as string | null) ?? null })),
    });
    for (const d of missing) patch('dishes', d.id, { kitchenId: inferred.get(d.id) ?? null });
    transformations.push(`Kitchens filled in for ${missing.length} dishes from their menus and house recipes (Mep’s v8 rule).`);
  }

  // Whether a step has readings needs only the length of its parts: the core gives that (`len:parts`, null if not a list).
  const unread = (await project('steps', ['len:parts'], (r) => (rowFixed.has('steps') ? !Array.isArray(r.parts) || (r.parts as unknown[]).length === 0 : !r['len:parts']))).filter(Boolean).length;
  if (unread) transformations.push(`${unread} steps have no readings yet (Mep read these at start-up); kept as text.`);

  // Mep's dish-line rules on the whole file (rules 1–3), from projections.
  const productIngredient = new Map(await project('products', ['id', 'ingredientId'], (r) => [id(r), String(r.ingredientId)] as const));
  for (const line of await project('dishComponents', ['id', 'componentId', 'ingredientId', 'inPrep', 'productId'], (r) => ({ id: id(r), componentId: r.componentId ? String(r.componentId) : '', ingredientId: r.ingredientId ? String(r.ingredientId) : '', inPrep: r.inPrep, productId: r.productId ? String(r.productId) : '' }))) {
    const problem =
      Boolean(line.componentId) === Boolean(line.ingredientId)
        ? `a dish line must use exactly one component or ingredient (${line.id}).`
        : line.componentId && line.inPrep != null
          ? `a component dish line has an in-prep choice (${line.id}).`
          : line.productId && line.componentId
            ? `a component dish line has a product (${line.id}).`
            : line.productId && productIngredient.get(line.productId) !== line.ingredientId
              ? `a dish line uses a product from a different ingredient (${line.id}).`
              : null;
    if (problem) throw new MepImportError('dish-line-rule', `This backup can’t be imported: ${problem}`);
  }

  const finished = (table: string, raw: MepRow): MepRow => {
    if (!known.includes(table)) return raw;
    const row = upgraded(table, raw);
    const fix = patches.get(table)?.get(String(row.id));
    if (fix) Object.assign(row, fix);
    if (table === 'media') delete row.file;
    return row;
  };

  // Media: the core's hash and size per row, with the (fixed) row's own fields.
  const files = new Map<string, { hash: string; size: number }>();
  for await (const rows of scratch.table<{ id: string; hash: string; size: number }>('mepMedia').batches(1000)) for (const m of rows) files.set(m.id, { hash: m.hash, size: m.size });
  const media: MepMediaInfo[] = [];
  for await (const rows of rawBatches('media', 1000)) {
    for (const raw of rows) {
      const row = finished('media', raw);
      const file = files.get(String(row.id));
      if (!file) throw new MepImportError('missing-media', 'The backup is missing a photo or voice note.');
      media.push({ id: String(row.id), type: String(row.type ?? ''), workplace: (row.workplace as boolean | null | undefined) ?? null, createdAt: String(row.createdAt ?? ''), updatedAt: String(row.updatedAt ?? ''), hash: file.hash, size: file.size });
    }
  }

  // Tables `finished` leaves as they are: no frozen fix between this export's version and 14, no cross-table fix.
  const fixed = new Set<string>(['media', ...patches.keys(), ...rowFixed]);
  const unchanged = new Set(known.filter((t) => !fixed.has(t) && (counts.get(t) ?? 0) >= 0));

  return {
    schemaVersion: fileVersion,
    exportedAt: typeof summary.exportedAt === 'string' ? summary.exportedAt : null,
    logicalHash: summary.logicalHash,
    unexpectedTables,
    transformations,
    media,
    scratch: { name: scratch.name, unchanged },
    count: (table) => Math.max(0, counts.get(table) ?? 0),
    async *batches(table, size = 500) {
      if (!known.includes(table) && counts.get(table) === -1) return; // an unknown table that isn't a list: kept as nothing, as the reference reader keeps []
      for await (const rows of rawBatches(table, size)) yield rows.map((r) => finished(table, r));
    },
    async group(table, value) {
      const entries = await scratch.table<ScratchEntry>('mepRows').where('g').equals(`${table}:${value}`).toArray();
      return entries.sort((a, b) => a.s - b.s).map((e) => finished(table, e.row as MepRow));
    },
  };
}
