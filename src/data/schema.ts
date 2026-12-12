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

import { Database, type EntityTable } from './store/database';
import type * as C from '../domain/culinary/types';
import type { Restriction } from '../domain/restriction/restriction';
import { fixFormulationV3 } from './rowFixes';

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
 *
 * The principle (D136): this version advances whenever an older build could interpret
 * newer records in a materially misleading or unsafe way, even when the stored
 * structure is still physically compatible.
 */
export const SCHEMA_VERSION = 6;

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
  key: 'notebook' | 'device';
  value: NotebookMeta | DeviceMeta;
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
export type FormulationChoiceSuggestion = C.FormulationChoiceSuggestion & RecordBase;
export type Ingredient = C.Ingredient & RecordBase;
/** Products and suppliers are always workplace material (DECISION 72). */
export type Product = C.Product & RecordBase;
export type Supplier = C.Supplier & RecordBase;
export type Dish = C.Dish & RecordBase;
export type DishLine = C.DishLine & RecordBase;
export type Menu = C.Menu & RecordBase;
export type MenuDish = C.MenuDish & RecordBase;
export type MenuSectionAssignment = C.MenuSectionAssignment & RecordBase;

/** A source (§6.3). From Mep: one per formulation with `sourceDetail`, kind unknown, the text kept. */
export interface Source extends RecordBase {
  kind: 'unknown' | 'book' | 'person' | 'workplace' | 'website' | 'other';
  title: string;
  restriction: Restriction;
  note: string;
}

/** Something from Mep with no Gus equivalent yet, kept readable (GUS_MIGRATION §7). */
export interface LegacyRecord extends RecordBase {
  importRunId: string;
  sourceTable: string;
  sourceId: string | null;
  reason: 'unexpected-table' | 'unmapped-field' | 'orphan' | 'superseded-setting' | 'no-equivalent';
  /** True when the record waits for a feature still to be built (named in every report). */
  temporary: boolean;
  /** The step planned to map it (F2-Q3: F3, F4, F8, FPU, after FPU, undecided); null for permanent legacy. Absent before F2. */
  plannedFor?: string | null;
  /** Its references, resolved to Gus records where their targets were mapped (F2 W4.3). Absent before F2. */
  links?: { field: string; mepTable: string; mepId: string; to: { kind: string; id: string } | null; resolution: string }[];
  data: unknown;
  related: { kind: string; id: string } | null;
  restriction: Restriction;
  state: 'unreviewed' | 'kept' | 'resolved' | 'archived';
  resolution: string;
}

/** For every Mep row, what it became in Gus (GUS_MIGRATION §4). */
export interface ImportMapEntry extends RecordBase {
  importRunId: string;
  mepTable: string;
  mepId: string;
  gusKind: string;
  gusId: string;
  /** For lines and steps: the revision and element they became. */
  element: { revisionId: string; elementId: string } | null;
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
  'formulationChoiceSuggestions',
  'ingredients',
  'products',
  'suppliers',
  'dishes',
  'dishLines',
  'menus',
  'menuDishes',
  'menuSectionAssignments',
  'sources',
  'legacyRecords',
  'importMap',
] as const;

/** Derived tables: rebuilt, never backed up (§8.4). */
export const DERIVED_TABLES = ['ingredientUses', 'preparationUses'] as const;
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
  declare formulationChoiceSuggestions: EntityTable<FormulationChoiceSuggestion, 'id'>;
  declare ingredients: EntityTable<Ingredient, 'id'>;
  declare products: EntityTable<Product, 'id'>;
  declare suppliers: EntityTable<Supplier, 'id'>;
  declare dishes: EntityTable<Dish, 'id'>;
  declare dishLines: EntityTable<DishLine, 'id'>;
  declare menus: EntityTable<Menu, 'id'>;
  declare menuDishes: EntityTable<MenuDish, 'id'>;
  declare menuSectionAssignments: EntityTable<MenuSectionAssignment, 'id'>;
  declare sources: EntityTable<Source, 'id'>;
  declare legacyRecords: EntityTable<LegacyRecord, 'id'>;
  declare importMap: EntityTable<ImportMapEntry, 'id'>;
  declare ingredientUses: EntityTable<IngredientUse, 'id'>;
  declare preparationUses: EntityTable<PreparationUse, 'id'>;

  /** @param options.maxVersion tests only: declare the database as an older build would. */
  constructor(name: string, options: { maxVersion?: number } = {}) {
    // The only place a database is opened. Never Mep's (tests/guards check; the engine refuses too).
    if (!name.startsWith('gus')) throw new Error(`Gus only opens its own databases (gus…), not "${name}"`);
    super(name, options);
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
  }

  protected override isRecordTable(table: string): boolean {
    return (RECORD_TABLES as readonly string[]).includes(table);
  }
}
