/**
 * The storage engine contract (F1_PLAN §5.1; D160). The engine is the Rust
 * storage core (src-tauri/store): in the app through Tauri's commands
 * (data/store/tauriEngine.ts, over platform/ipc.ts), in tests through its line bridge
 * (src/data/store/cliEngine.ts). There is one implementation of the storage
 * itself; these are only two ways of reaching it.
 *
 * The engine keeps data and checks structure. It never decides anything
 * culinary: TypeScript reads, decides, and commits a batch of writes together
 * with the assumptions it relied on (`Commit.expectRows`, `expectTables`).
 */

export interface TableDecl {
  name: string;
  /** The field holding the key (`id`, `key`, `hash`). */
  key: string;
  /** `field`, or `[a+b]` for a compound index. */
  indexes: string[];
  /** Rows are records: the engine checks their change metadata on every write. */
  record: boolean;
}

export interface Decl {
  version: number;
  tables: TableDecl[];
}

export interface OpenInfo {
  /** The storage version found on disk; 0 for a new database. */
  found: number;
  version: number;
  upgradePending: boolean;
}

/** A stored row: its key, its revision (the commit that last wrote it) and its value. */
export interface Row {
  key: string;
  rev: number;
  json: Record<string, unknown>;
}

/** Rows and the table's revision when they were read. */
export interface Rows {
  rows: Row[];
  rev: number;
}

export type Query = { kind: 'eq'; index: string; values: unknown[] } | { kind: 'prefix'; index: string; prefix: string };

export type WriteOp =
  | { op: 'put'; table: string; json: Record<string, unknown> }
  | { op: 'delete'; table: string; key: string }
  | { op: 'clear'; table: string };

export interface Commit {
  /** Rows read: table, key, revision (0 = it was absent). */
  expectRows: [string, string, number][];
  /** Tables scanned or queried: any change to them since invalidates the decision. */
  expectTables: [string, number][];
  writes: WriteOp[];
  /** Only an upgrade sets this. */
  setVersion?: number;
}

export type CommitResult = { result: 'ok'; seq: number; tables: string[] } | { result: 'stale'; table: string; key: string | null };

export interface BlobInfo {
  hash: string;
  size: number;
  created: boolean;
}

/** One file's check: `size` is null when there's no file; `intact` is set only by a deep check. */
export interface BlobCheck {
  hash: string;
  size: number | null;
  intact: boolean | null;
}

/** A refusal from the engine, with a stable code (`newer`, `no-space`, `bad-record`…). */
export class StoreError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export interface Engine {
  open(name: string, decl: Decl): Promise<OpenInfo>;
  close(name: string): Promise<void>;
  /** Staging and test databases only: the engine refuses the working notebook. */
  drop(name: string): Promise<void>;
  list(): Promise<string[]>;
  get(name: string, table: string, key: string): Promise<Row | null>;
  bulkGet(name: string, table: string, keys: string[]): Promise<(Row | null)[]>;
  all(name: string, table: string): Promise<Rows>;
  /** Up to `limit` rows with keys after `after` (null: from the start), in key order: a large table read in bounded pieces. */
  page(name: string, table: string, after: string | null, limit: number): Promise<Rows>;
  /** How many rows, and the table's revision (for a transaction's assumptions). */
  count(name: string, table: string): Promise<{ count: number; rev: number }>;
  query(name: string, table: string, query: Query): Promise<Rows>;
  commit(name: string, commit: Commit): Promise<CommitResult>;
  /** `page`, each row cut to the named top-level fields (F2-6): ids and links, not whole rows. */
  pageFields(name: string, table: string, fields: readonly string[], after: string | null, limit: number): Promise<Rows>;
  /** Every record's change metadata in `table`, checked in the core (integrity.ts's rules); only problems come back (F2-6). */
  checkRecords(name: string, table: string): Promise<{ id: string; problem: string }[]>;
  /** A checked copy of the notebook before an upgrade; its file name. */
  prepareUpgrade(name: string): Promise<string>;
  /** Stores bytes by their SHA-256, before any transaction refers to them. */
  /** One piece of a file sent a piece at a time (F2 W2.7): `offset` is where it starts. */
  blobPiece(token: string, offset: number, bytes: Uint8Array): Promise<void>;
  /** The pieces are complete: the core hashes and stores the file. */
  blobFinish(token: string): Promise<BlobInfo>;
  /** Abandons a file sent in pieces. */
  blobAbort(token: string): Promise<void>;
  putBlob(bytes: Uint8Array): Promise<BlobInfo>;
  /** One file's bytes. The only call that brings media bytes into the page: rows of `blobs` never carry them. */
  getBlob(hash: string): Promise<Uint8Array>;
  hasBlob(hash: string): Promise<boolean>;
  verifyBlob(hash: string): Promise<boolean>;
  /** Each file's presence and size (metadata only), and with `deep` whether its bytes match, hashed natively and streamed. */
  checkBlobs(hashes: readonly string[], deep: boolean): Promise<BlobCheck[]>;
  /** Removes files nothing refers to, older than the grace period. */
  sweep(graceMs: number): Promise<string[]>;
  /** Writes a backup file (format 1) from one snapshot; answers its manifest. */
  writeBackup(request: WriteBackupRequest): Promise<unknown>;
  /** Reads and checks a backup file, storing its media; answers what TypeScript needs to finish the restore. */
  readBackup(request: ReadBackupRequest): Promise<{ manifest: unknown; data: unknown; mediaRestored: number }>;
  /**
   * Makes a checked staging database the working notebook, by a recorded step
   * that a restart finishes if the app ends part-way. The old notebook is kept;
   * answers its recovery copy's file name.
   */
  /**
   * Switches a staging database in. An import's candidate is switched in only
   * with `seal`, the seal of the state that was checked: the core seals it again
   * and refuses (`changed`) if it differs (F2 W4 review B1).
   */
  adopt(from: string, reason?: 'restore' | 'import', seal?: string): Promise<{ recovery: string }>;
  /** A digest of every row of a database except the import's run records (store/src/seal.rs). */
  seal(name: string): Promise<{ seal: string }>;
  /** Whether the notebook an import switched in is still waiting to be checked (writes other than runs are refused). */
  verifying(): Promise<boolean>;
  /** The import has ended: ordinary writes to the notebook may begin. */
  settleImport(): Promise<void>;
  /** Puts a recovery copy back as the notebook, keeping the one it replaces as another (F2 W2). */
  putBack(recovery: string): Promise<{ recovery: string }>;
  /** Every recovery copy, with its reason, date, size and the media only it refers to (F2 W3). */
  recoveryCopies(): Promise<RecoveryListing>;
  /** Removes one recovery copy; the app calls it only once the chef has confirmed (F2 W3). */
  removeRecoveryCopy(file: string): Promise<void>;
  /** Reads a Mep export into a scratch database, row by row, its media into the content store (store/src/mep.rs, F2 W2). */
  readMepExport(request: ReadMepExportRequest): Promise<MepExportSummary>;
  /**
   * Keeps up to `limit` rows of one Mep table whole as legacy records in staging,
   * with their import-map entries, by the plan TypeScript gives (store/src/mep_legacy.rs; F2-6 Option A).
   * Answers what the mapping needs to account for them, and where to carry on.
   */
  mepKeepWhole(request: KeepWholeRequest): Promise<KeepWholePart>;
  /** Writes import-map records into staging from compact entries, ids made as uuidv5.ts makes them (F2-6 Option A). */
  mepImportMap(request: ImportMapRequest): Promise<{ written: number }>;
  /**
   * Up to `limit` rows of one table of a Mep scratch database after row `after`,
   * each cut down to `fields` (a field the row lacks is left out; `len:<f>` is the
   * length of the list in `f`, or null). Mechanical only (F2 W4 review B2).
   */
  mepProject(scratch: string, table: string, fields: readonly string[], after: number | null, limit: number): Promise<{ rows: { s: number; v: Record<string, unknown> }[] }>;
  /** Streams a file the chef chose into the content store; answers its hash and size (F2 W2.7). */
  addFile(path: string): Promise<{ hash: string; size: number }>;
  /** Bytes free on the notebook's disk, or null where the system doesn't say (F2 W2.6). */
  diskFree(): Promise<number | null>;
  /** This installation's identity, kept outside every database (F1-8). */
  installation(): Promise<{ installationId: string; createdAt: string }>;
  /** Durable background jobs, carried out by the core (store/src/jobs.rs). */
  startJob(name: string, kind: JobKind): Promise<Job>;
  /** Resumes the jobs that were running when the app last stopped; answers them. */
  resumeJobs(name: string): Promise<Job[]>;
  job(name: string, id: string): Promise<Job | null>;
  cancelJob(name: string, id: string): Promise<void>;
}

export type JobKind = 'verifyMedia';

/** How the core keeps one Mep table whole (store/src/mep_legacy.rs → TablePlan). Every decision in it is TypeScript's. */
export interface KeepWholeTablePlan {
  table: string;
  reason: string;
  /** The planned step: `field`'s text value in `values`, else `otherwise` (null: permanent). */
  plannedFor: { field?: string; values?: Record<string, string>; otherwise: string | null };
  /** The restriction: from `field` when the row has it, else `whenAbsent`. */
  mark: { field: string; whenTrue: string; whenFalse: string; otherwise: string; whenAbsent: string };
  links: { field: string; target: string }[];
  listLinks?: { field: string; kindField: string; idField: string; kinds: Record<string, string> };
  mediaField?: string;
}

export interface KeepWholeRequest {
  scratch: string;
  staging: string;
  runId: string;
  namespace: string;
  mappedKind: Record<string, string>;
  noKitchen: string;
  table: KeepWholeTablePlan;
  after: string | null;
  limit: number;
}

export interface KeepWholePart {
  rows: number;
  planned: Record<string, number>;
  permanent: number;
  fields: Record<string, number>;
  marks: { mep: unknown; gus: string; rows: number; ids: string[] }[];
  media: { mediaId: string; mep: unknown; gus: string }[];
  next: string | null;
}

/** `[mepTable, mepId, gusKind, gusId, element]`. */
export type CompactMapEntry = [string, string, string, string, { revisionId: string; elementId: string } | null];

export interface ImportMapRequest {
  staging: string;
  runId: string;
  namespace: string;
  rows: CompactMapEntry[];
}

export interface Job {
  id: string;
  kind: JobKind;
  state: 'running' | 'cancelled' | 'finished' | 'failed';
  done: number;
  total: number;
  /** verifyMedia: the hashes of files damaged or missing (and an error, if it failed). */
  result: { damaged: string[]; missing: string[]; error?: string };
}

/** What a backup holds is decided here, in TypeScript; Rust streams it (src-tauri/store/src/backup.rs). */
export interface WriteBackupRequest {
  name: string;
  out: string;
  tables: readonly string[];
  mediaTable: string;
  mediaField: string;
  blobsTable: string;
  metaTable: string;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  /** Test builds only: a full disk after this many bytes. */
  simulateFullAfter?: number;
  /** Test builds only: Zip64 sizes on every media entry, as a file over 4 GiB has. */
  forceZip64?: boolean;
}

/** A recovery copy kept beside the notebook (store/src/recovery.rs). */
export interface RecoveryCopy {
  file: string;
  reason: 'pre-upgrade' | 'restore' | 'import' | 'put-back';
  madeAtMs: number;
  storageVersion: number | null;
  databaseBytes: number;
  /** Media only this copy refers to; null when they can't be counted. */
  reclaimableFiles: number | null;
  reclaimableBytes: number | null;
}

export interface RecoveryListing {
  copies: RecoveryCopy[];
  /** Why media couldn't be counted, if so. */
  mediaUnknown: string | null;
}

/** A Mep export read by the core: what TypeScript asks (mep.rs → MepReadRequest). */
export interface ReadMepExportRequest {
  path: string;
  /** A staging database opened with the `mepRows` and `mepMedia` tables, empty. */
  into: string;
  /** Per table, the field whose value groups its rows. */
  groupBy: Record<string, string>;
  mediaTable: string;
  mediaFileField: string;
  maxSchema: number;
  /** Per table, the field each row must hold as text; the summary marks tables with a row that doesn't (`keyless`). */
  keyFields?: Record<string, string>;
}

export interface MepExportSummary {
  format: string;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string | null;
  logicalHash: string;
  /**
   * Every table in the export, in file order: its row count, or -1 for a value
   * that isn't a list; `keyless` when a row isn't an object with its key field
   * (`keyFields`) as text.
   */
  tables: { name: string; count: number; keyless?: boolean }[];
  media: number;
  mediaBytes: number;
  dataBytes: number;
}

export interface ReadBackupRequest {
  path: string;
  maxSchema: number;
  tables: readonly string[];
}

let current: Engine | null = null;

/** Set once: by the app at start-up, or by the test setup. */
export function setEngine(engine: Engine): void {
  current = engine;
}

export function engine(): Engine {
  if (!current) throw new Error('No storage engine: the app or the test setup must call setEngine first');
  return current;
}

// ─── Changes ──────────────────────────────────────────────────────────────

type Listener = (tables: string[]) => void;
const listeners = new Map<string, Set<Listener>>();

/** Called after a commit (here or, through the app, in another window). */
export function notifyChange(name: string, tables: string[]): void {
  for (const l of listeners.get(name) ?? []) l(tables);
  for (const l of anyListeners) l(name, tables);
}

const anyListeners = new Set<(name: string, tables: string[]) => void>();

/** Listens for committed changes to any database; returns the way to stop. */
export function onAnyChange(listener: (name: string, tables: string[]) => void): () => void {
  anyListeners.add(listener);
  return () => anyListeners.delete(listener);
}

/** Listens for committed changes to a database; returns the way to stop. */
export function onChange(name: string, listener: Listener): () => void {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name)!.add(listener);
  return () => listeners.get(name)?.delete(listener);
}
