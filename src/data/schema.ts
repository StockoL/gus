/**
 * Gus's database (GUS_ARCHITECTURE §8). F1 (D157, D160): a SQLite notebook in the
 * Rust storage core, reached through `Database` (./store/database.ts), plus
 * staging databases for import and restore candidates. The table declarations
 * below are the same as under Dexie, so the storage versions keep their meaning.
 *
 * S0 holds only the foundations every later table builds on:
 *   meta          this notebook and this device (singletons, by key)
 *   settings      the chef's settings that travel with the notebook
 *   mediaRecords  a photo, recording or file as a record: restriction, type, which blob
 *   blobs         the bytes, stored once per SHA-256 (§8.3); not records themselves
 *   runs          import and restore runs, for recovery and garbage-collection safety (§8.6)
 * Culinary tables arrive with S1.
 *
 * Schema changes are new versions with an upgrade; a released version is never edited.
 */

import { Database, type EntityTable, type TableChanges } from './store/database';
import type { SearchEntry } from '../domain/search/entries';
import { deriveAllSearch, deriveSearch, SEARCH_SOURCES } from './searchIndex';
import type * as C from '../domain/culinary/types';
import type { Restriction } from '../domain/restriction/restriction';
import type * as K from '../domain/capture/types';
import { ARCHIVABLE_V8, fixArchivedV8, fixFormulationV3, fixMediaV11 } from './rowFixes';
import { upgradeToV7 } from './upgrades/v7';

/**
 * The current schema version. Separate from the app version and the backup-format version (§8.5).
 *   1  S0: meta, settings, media, blobs, runs
 *   2  S1: the culinary core, legacy records, the import map, derived indexes
 *   3  S1 (D123): Formulation.personalPractice
 *   4  S2: formulationDrafts (additive)
 *   5  S2.1 (D136): no change of structure. Marks that records may carry meanings an
 *      earlier build would misread (qualifiers, kept wording, draft versions), so
 *      earlier builds refuse this database and its backups instead of misreading them.
 *   6  F2 (F2-Q1, W4): menus, menuDishes, menuSectionAssignments (additive). An earlier
 *      build would drop menus from backups it made of this notebook, so it refuses it.
 *   7  H (D169): Mep compatibility retired. Removes formulationChoiceSuggestions,
 *      legacyRecords and importMap; formulations lose `legacy` (kept as sources);
 *      choices gain `madeBy`. What the retired rule kept in force is kept as
 *      choices made by the upgrade (upgrades/v7.ts).
 *   8  W5 (W5.7): ingredients, products, suppliers, dishes and menus gain
 *      `archivedAt` (null: in use). An earlier build would show archived records
 *      as current, so it refuses this notebook (D136). A formulation's explicit
 *      choice may name an archived formulation kept in force.
 *   9  W6: searchEntries, a derived table with a full-text index in the storage core,
 *      built by the upgrade and kept current in every commit. An earlier build would
 *      write records without their entries, leaving search saying what the notebook
 *      no longer says, so it refuses this notebook (D136).
 *  10  W6 refinement: search entries hold types and tags (`tClass`), made again by the
 *      upgrade. A schema 9 build would write entries without them, so types and tags
 *      would silently stop finding what they name; it refuses this notebook (D136).
 *  11  F3: captures and associations (additive); media records gain where they came
 *      from (`origin`), `filename`, `capturedAt` (null: unknown) and `derivatives`.
 *      An earlier build would drop captures from its backups of this notebook and
 *      couldn't show what a photo is evidence for, so it refuses it (D136).
 * 12 — F3-C: `uncertainties` (additive). An earlier build would drop the chef's recorded
 *      doubts and disagreements from its backups, so it refuses the notebook (D136).
 * 13 — F9 checkpoint 3 (D178 U-1): `branchRecords` (additive): the other branch's
 *      versions of records that differ after two devices edited at once, kept beside
 *      the notebook until the chef settles each. An earlier build would drop them from
 *      its backups and packages, losing what is still to be reconciled, so it refuses
 *      the notebook (D136).
 *
 * The principle (D136): this version advances whenever an older build could interpret
 * newer records in a materially misleading or unsafe way, even when the stored
 * structure is still physically compatible.
 */
export const SCHEMA_VERSION = 13;

/** A change by one device: its id and its counter at that change (CONTINUITY.md §4). */
export interface Dot {
  deviceId: string;
  counter: number;
}

/**
 * Fields every syncable record has (§8.2, settled by the S0 continuity
 * investigation). Each S0 record is its own aggregate, so it carries its own
 * version vector; later aggregates keep the vector on their root.
 */
export interface RecordBase {
  id: string;
  /** The sync unit it belongs to; equals `id` for a single-record aggregate. */
  aggregateId: string;
  createdAt: string;
  updatedAt: string;
  /** Tombstone: deletion is a change, kept until every device has seen it. */
  deletedAt: string | null;
  deletedBy: Dot | null;
  /** The notebook epoch (a UUID) the record was written in. A restore starts a new epoch. */
  epoch: string;
  /** Version vector of the aggregate: device id → that device's counter at its latest change. */
  vv: Record<string, number>;
  /** The change that produced this state. */
  dot: Dot;
}

export interface MetaRow {
  /**
   * `upgrade-v7`: what the v7 upgrade did here (upgrades/v7.ts); local, never backed up.
   * `authority`: this device's editing authority (F9; data/transfer/authority.ts); local, never backed up or transferred.
   */
  key: 'notebook' | 'device' | 'upgrade-v7' | 'authority';
  value: NotebookMeta | DeviceMeta | Record<string, unknown>;
}

export interface NotebookMeta {
  notebookId: string;
  /** Changes when the notebook is replaced by a restore (§8.6). */
  epoch: string;
  createdAt: string;
}

export interface DeviceMeta {
  /** Random per installation; never reused after a restore. */
  deviceId: string;
  /** Monotonic: one more for every change this device makes. */
  counter: number;
  /**
   * The installation this device identity belongs to (F1-8). A notebook that
   * reaches another installation (restored or copied) gets a new device there.
   * Missing on device records made before F1: the first installation to open
   * the notebook claims them.
   */
  installationId?: string;
}

export interface Setting extends RecordBase {
  /** The setting's name; also its id. */
  key: string;
  value: unknown;
}

export interface MediaRecord extends RecordBase {
  /** SHA-256 of the bytes, hex: the key into `blobs`. Several records may share one blob. */
  blobHash: string;
  type: string;
  size: number;
  /** Its own restriction; the effective one also counts whatever uses it (§7.4). */
  restriction: Restriction;
  /** Label and sheet photos are always workplace material. */
  inherentlyWorkplace: boolean;
  /** As captured: originals are kept (D114). */
  original: boolean;
  /** How it came to be. Schema 11; `unknown` for media kept before it. */
  origin: K.MediaOrigin;
  /** The file's own name, when it had one. Schema 11. */
  filename: string | null;
  /** When it was taken or recorded; null when that isn't known. Schema 11. */
  capturedAt: string | null;
  /** Display copies and thumbnails, never in place of the original (D114). Schema 11. */
  derivatives: K.MediaDerivative[];
}

/**
 * Bytes are a content-addressed file in the storage core; the row holds what's
 * known about them. `blob` is given only when writing (the bytes are stored
 * before the row); a row read back never has it: use getBlob (mediaStore.ts).
 */
export interface BlobRow {
  hash: string;
  blob?: Blob;
  size: number;
  type: string;
  createdAt: string;
}

export type RunKind = 'import' | 'restore';
/** §8.6 lifecycle. Anything not `complete` or `failed` is unfinished and recovered at start-up. */
export type RunState = 'preparing' | 'staged' | 'verified' | 'committing' | 'committed' | 'verified-after' | 'complete' | 'failed';

export interface Run {
  id: string;
  kind: RunKind;
  state: RunState;
  startedAt: string;
  updatedAt: string;
  /** Blobs the run's candidate refers to: kept from garbage collection until the run ends. */
  blobHashes: string[];
  error: string | null;
  /** Import runs: the backup's logical identity (GUS_MIGRATION §8.5), the staging database, the report. */
  logicalHash?: string;
  stagingDb?: string | null;
  recoveryDb?: string | null;
  report?: unknown;
}

// ─── S1: the culinary core (GUS_ARCHITECTURE §4–§6) ──────────────────────

export type Kitchen = C.Kitchen & RecordBase;
export type ListValue = C.ListValue & RecordBase;
export type Preparation = C.Preparation & RecordBase;
export type Formulation = C.Formulation & RecordBase;
export type FormulationRevision = C.FormulationRevision & RecordBase;
/** S2: developing work, one per formulation (id = the formulation's id). Its own aggregate. */
export type FormulationDraft = C.FormulationDraft & RecordBase;
export type FormulationChoice = C.FormulationChoice & RecordBase;
export type Ingredient = C.Ingredient & RecordBase;
/** Products and suppliers are always workplace material (DECISION 72). */
export type Product = C.Product & RecordBase;
export type Supplier = C.Supplier & RecordBase;
export type Dish = C.Dish & RecordBase;
export type DishLine = C.DishLine & RecordBase;
export type Menu = C.Menu & RecordBase;
export type MenuDish = C.MenuDish & RecordBase;
export type MenuSectionAssignment = C.MenuSectionAssignment & RecordBase;

/** A source (§6.3). Kind unknown for text kept as recorded (an earlier import's `sourceDetail`, v7's earlier-notebook provenance). */
export interface Source extends RecordBase {
  kind: 'unknown' | 'book' | 'person' | 'workplace' | 'website' | 'other';
  title: string;
  restriction: Restriction;
  note: string;
}

/**
 * F9 checkpoint 3 (D178 U-1): another branch's version of one record, kept
 * beside the notebook's own after two devices edited at once (data/transfer/
 * reconcile.ts). The version is the record exactly as it arrived (its id,
 * aggregate, vector, dot, epoch, provenance, restriction, deletion), never
 * changed and never merged into the record it shadows. Its own vector joins
 * the version's with a change of the device that kept it, so it travels in
 * the next package and the notebook's vector says the version has been seen.
 */
export interface BranchRecord extends RecordBase {
  /** The record table the version belongs to. */
  table: RecordTableName;
  /** The version's own record id (unchanged). */
  recordId: string;
  /** `${table}:${recordId}`: indexed, so a record's alternatives are found from it. */
  recordKey: string;
  /** The other branch's record, exactly as it arrived. */
  version: RecordBase & Record<string, unknown>;
  /** The package it arrived in, the device that sent it and the device that kept it. */
  arrival: { packageId: string; senderDeviceId: string; keptBy: string; at: string };
  /**
   * - `outstanding`: still to be settled by the chef;
   * - `used`: the chef chose it: the notebook's record became this version;
   * - `not-used`: the chef kept another version; this one stays here, as history;
   * - `equivalent`: nothing differs (the same content, or deleted on both);
   * - `superseded`: the notebook's record has since taken it in (it covers this version).
   */
  state: 'outstanding' | 'used' | 'not-used' | 'equivalent' | 'superseded';
  /** When and on which device it was settled (null while outstanding). */
  settled: { at: string; by: string } | null;
  /** The version's restriction (unknown when it has none): kept with it, never loosened. */
  restriction: Restriction;
}

/** Derived (§8.4): rebuilt from adopted revisions and dish lines; never in a backup. */
export interface IngredientUse {
  id: string;
  ingredientId: string;
  ownerKind: 'formulation' | 'dish';
  ownerId: string;
  preparationId: string | null;
}
export interface PreparationUse {
  id: string;
  preparationId: string;
  ownerKind: 'formulation' | 'dish';
  ownerId: string;
  /** The using formulation's preparation (for cycle checks and "used in"). */
  usedByPreparationId: string | null;
  pinnedFormulationId: string | null;
}

// ─── F3: capture and evidence (GUS_ARCHITECTURE §7) ──────────────────────

/** Whatever the chef kept quickly (domain/capture/types.ts). Its own aggregate. */
export type Capture = K.Capture & RecordBase;
/** A supplementary link between two records, with a role (D111). Its own aggregate. */
export type Association = K.Association & RecordBase;
/** F3-C: an uncertainty or disagreement the chef recorded (D176). Its own aggregate. */
export type Uncertainty = K.Uncertainty & RecordBase;

export const TERMINAL_RUN_STATES: readonly RunState[] = ['complete', 'failed'];

/** Tables whose rows are records (RecordBase), in backup order. */
export const RECORD_TABLES = [
  'settings',
  'mediaRecords',
  'kitchens',
  'listValues',
  'preparations',
  'formulations',
  'formulationRevisions',
  'formulationDrafts',
  'formulationChoices',
  'ingredients',
  'products',
  'suppliers',
  'dishes',
  'dishLines',
  'menus',
  'menuDishes',
  'menuSectionAssignments',
  'sources',
  'captures',
  'associations',
  'uncertainties',
  'branchRecords',
] as const;

/** Tables schema v7 retired (D169): accepted in an older backup and discarded. */
export const RETIRED_TABLES_V7 = ['formulationChoiceSuggestions', 'legacyRecords', 'importMap'] as const;

/** Derived tables: rebuilt, never backed up or transferred (§8.4; F9 C5). */
export const DERIVED_TABLES = ['ingredientUses', 'preparationUses', 'searchEntries'] as const;
export type RecordTableName = (typeof RECORD_TABLES)[number];

export class GusDatabase extends Database {
  declare meta: EntityTable<MetaRow, 'key'>;
  declare settings: EntityTable<Setting, 'id'>;
  declare mediaRecords: EntityTable<MediaRecord, 'id'>;
  declare blobs: EntityTable<BlobRow, 'hash'>;
  declare runs: EntityTable<Run, 'id'>;
  declare kitchens: EntityTable<Kitchen, 'id'>;
  declare listValues: EntityTable<ListValue, 'id'>;
  declare preparations: EntityTable<Preparation, 'id'>;
  declare formulations: EntityTable<Formulation, 'id'>;
  declare formulationRevisions: EntityTable<FormulationRevision, 'id'>;
  declare formulationDrafts: EntityTable<FormulationDraft, 'id'>;
  declare formulationChoices: EntityTable<FormulationChoice, 'id'>;
  declare ingredients: EntityTable<Ingredient, 'id'>;
  declare products: EntityTable<Product, 'id'>;
  declare suppliers: EntityTable<Supplier, 'id'>;
  declare dishes: EntityTable<Dish, 'id'>;
  declare dishLines: EntityTable<DishLine, 'id'>;
  declare menus: EntityTable<Menu, 'id'>;
  declare menuDishes: EntityTable<MenuDish, 'id'>;
  declare menuSectionAssignments: EntityTable<MenuSectionAssignment, 'id'>;
  declare sources: EntityTable<Source, 'id'>;
  declare ingredientUses: EntityTable<IngredientUse, 'id'>;
  declare preparationUses: EntityTable<PreparationUse, 'id'>;
  declare searchEntries: EntityTable<SearchEntry, 'id'>;
  declare captures: EntityTable<Capture, 'id'>;
  declare associations: EntityTable<Association, 'id'>;
  declare uncertainties: EntityTable<Uncertainty, 'id'>;
  declare branchRecords: EntityTable<BranchRecord, 'id'>;

  /**
   * Search entries are kept current in every commit (searchIndex.ts). A restore
   * turns this off for its one large transaction and rebuilds them afterwards.
   */
  derivesSearch: boolean;
  private readonly hasSearch: boolean;

  /** @param options.maxVersion tests only: declare the database as an older build would. */
  constructor(name: string, options: { maxVersion?: number } = {}) {
    // The only place a database is opened. Never Mep's (tests/guards check; the engine refuses too).
    if (!name.startsWith('gus')) throw new Error(`Gus only opens its own databases (gus…), not "${name}"`);
    super(name, options);
    this.hasSearch = options.maxVersion === undefined || options.maxVersion >= 9;
    this.derivesSearch = true;
    this.version(1).stores({
      meta: 'key',
      settings: 'id, aggregateId, updatedAt',
      mediaRecords: 'id, aggregateId, blobHash, updatedAt',
      blobs: 'hash',
      runs: 'id, state',
    });
    // S1: additive only, so existing data needs no upgrade.
    this.version(2).stores({
      runs: 'id, state, logicalHash',
      kitchens: 'id, aggregateId',
      listValues: 'id, aggregateId, list',
      preparations: 'id, aggregateId, name',
      formulations: 'id, aggregateId, preparationId, kitchenId',
      formulationRevisions: 'id, aggregateId, formulationId',
      formulationChoices: 'id, aggregateId, [contextId+preparationId]',
      formulationChoiceSuggestions: 'id, aggregateId, [contextId+preparationId]',
      ingredients: 'id, aggregateId, name',
      products: 'id, aggregateId, ingredientId, kitchenId',
      suppliers: 'id, aggregateId, kitchenId',
      dishes: 'id, aggregateId, name',
      dishLines: 'id, aggregateId, dishId',
      sources: 'id, aggregateId',
      legacyRecords: 'id, aggregateId, importRunId, sourceTable, reason',
      importMap: 'id, aggregateId, importRunId, [mepTable+mepId]',
      ingredientUses: 'id, ingredientId, ownerId',
      preparationUses: 'id, preparationId, ownerId',
    });
    // S1 (D123): formulations gain personalPractice, not indexed. Same fix as restoring an older backup.
    this.version(3)
      .stores({})
      .upgrade((db) => db.table('formulations').toCollection().modify((row: Record<string, unknown>) => void fixFormulationV3(row)).then(() => undefined));
    // S2: drafts (D101). Additive: existing data needs no upgrade.
    this.version(4).stores({
      formulationDrafts: 'id, aggregateId, formulationId',
    });
    // S2.1 (D136): a compatibility marker only. No stores or rows change.
    this.version(5).stores({});
    // F2 (W4): menus. Additive: existing data needs no upgrade.
    this.version(6).stores({
      menus: 'id, aggregateId, kitchenId',
      menuDishes: 'id, aggregateId, menuId, dishId',
      menuSectionAssignments: 'id, aggregateId, menuDishId, dishLineId',
    });
    // H (D169): Mep compatibility retired. The upgrade keeps what was in force and where
    // formulations came from; the three tables are removed after it, in the same commit.
    this.version(7)
      .stores({ formulationChoiceSuggestions: null, legacyRecords: null, importMap: null })
      .upgrade(upgradeToV7);
    // W5 (W5.7): archiving for more kinds. Row fixes only; the same fix as restoring an older backup.
    this.version(8)
      .stores({})
      .upgrade(async (db) => {
        for (const table of ARCHIVABLE_V8) await db.table(table).toCollection().modify((row: Record<string, unknown>) => void fixArchivedV8(row));
      });
    // W6: search. A derived table and its full-text index (the `~` fields), built from the records.
    this.version(9)
      .stores({ searchEntries: 'id, kind, ~tName, ~tAliases, ~tContent, ~tState' })
      .upgrade(async (db) => void (await deriveAllSearch(db as GusDatabase)));
    // W6 refinement: types and tags are searched too (`tClass`). The entries are made again with them.
    this.version(10)
      .stores({ searchEntries: 'id, kind, ~tName, ~tAliases, ~tClass, ~tContent, ~tState' })
      .upgrade(async (db) => void (await deriveAllSearch(db as GusDatabase)));
    // F3: captures and associations (additive), and where each media record came from.
    this.version(11)
      .stores({
        captures: 'id, aggregateId, status, capturedAt, importRunId',
        associations: 'id, aggregateId, fromKey, toKey',
      })
      .upgrade(async (db) => {
        await db.table('mediaRecords').toCollection().modify((row: Record<string, unknown>) => void fixMediaV11(row));
      });
    // F3-C (D176): uncertainties and disagreements. Additive: existing data needs no upgrade.
    this.version(12).stores({
      uncertainties: 'id, aggregateId, aboutKey, status',
    });
    // F9 checkpoint 3 (D178 U-1): the other branch's versions, kept until reconciled. Additive.
    this.version(13).stores({
      branchRecords: 'id, aggregateId, recordKey, state',
    });
  }

  protected override isRecordTable(table: string): boolean {
    return (RECORD_TABLES as readonly string[]).includes(table);
  }

  protected override async beforeCommit(view: Database, changes: readonly TableChanges[]): Promise<void> {
    if (!this.hasSearch || !this.derivesSearch) return;
    const relevant = changes.filter((c) => SEARCH_SOURCES.has(c.table));
    if (relevant.length) await deriveSearch(view as GusDatabase, relevant);
  }
}
