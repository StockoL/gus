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
  /**
   * Text fields with a full-text index beside the table (W6), declared `~field`.
   * The engine keeps the index in step with the rows in every commit and rebuilds
   * it from them when they differ; it decides nothing about what a match means.
   */
  text?: string[];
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

/** Rows a full-text query found, best first, and how many match in all. */
export interface TextHits {
  rows: Row[];
  total: number;
  rev: number;
}

export type Query = { kind: 'eq'; index: string; values: unknown[] } | { kind: 'prefix'; index: string; prefix: string };

export type WriteOp =
  | { op: 'put'; table: string; json: Record<string, unknown> }
  | { op: 'delete'; table: string; key: string }
  | { op: 'clear'; table: string }
  /** Removes a retired table: only in an upgrading commit, for a table no longer declared. */
  | { op: 'drop'; table: string };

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
  /** The rows whose stored JSON text contains `needle` (a superset: confirm each), at most `limit`, in key order (W5). */
  rowsContaining(name: string, table: string, needle: string, limit: number): Promise<Rows>;
  /**
   * The rows whose text index matches `query` (FTS5 query syntax), best first by
   * BM25 with one weight per text field (empty: equal), at most `limit` (W6 search).
   * Rows come back without their text fields (the index's words, not the record's).
   */
  textSearch(name: string, table: string, query: string, weights: number[], limit: number): Promise<TextHits>;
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
  readBackup(request: ReadBackupRequest): Promise<ReadBackupResult>;
  /** The join of every record's version vector in these tables, read in one snapshot (F9). */
  notebookVector(name: string, tables: readonly string[]): Promise<Record<string, number>>;
  /**
   * Makes a checked staging database the working notebook (a restore), by a
   * recorded step that a restart finishes if the app ends part-way. The old
   * notebook is kept; answers its recovery copy's file name.
   */
  adopt(from: string, how?: Adoption): Promise<{ recovery: string }>;
  /** A copy of the working notebook as a staging database (F9 receipt); answers its commit counter then. */
  copyNotebook(to: string): Promise<{ seq: number }>;
  /** Puts a recovery copy back as the notebook, keeping the one it replaces as another (F2 W2). */
  putBack(recovery: string): Promise<{ recovery: string }>;
  /** Every recovery copy, with its reason, date, size and the media only it refers to (F2 W3). */
  recoveryCopies(): Promise<RecoveryListing>;
  /** Removes one recovery copy; the app calls it only once the chef has confirmed (F2 W3). */
  removeRecoveryCopy(file: string): Promise<void>;
  /** Streams a file the chef chose into the content store; answers its hash and size (F2 W2.7). */
  addFile(path: string): Promise<{ hash: string; size: number }>;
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
  /** Rows that keep a media record inside them (a preserved version: F9), by JSON pointer to the hash. */
  moreMedia?: { table: string; pointer: string }[];
  blobsTable: string;
  metaTable: string;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  /** Test builds only: a full disk after this many bytes. */
  simulateFullAfter?: number;
  /** Test builds only: Zip64 sizes on every media entry, as a file over 4 GiB has. */
  forceZip64?: boolean;
  /**
   * A transfer package instead of a backup (F9): the header goes into the manifest
   * as given; `base` leaves out every record whose vector it covers (none: complete).
   */
  transfer?: { header: Record<string, unknown>; base?: Record<string, number> };
}

/** A recovery copy kept beside the notebook (store/src/recovery.rs). */
export interface RecoveryCopy {
  file: string;
  reason: 'pre-upgrade' | 'restore' | 'import' | 'put-back' | 'receive';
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


export interface ReadBackupRequest {
  path: string;
  maxSchema: number;
  tables: readonly string[];
  /** Bounded restore: an open, empty staging database the core writes the records into as they stream. */
  into?: string;
  /** Read a transfer package (F9), not a backup: each refuses the other. */
  package?: boolean;
}

/**
 * What the core read. Without `into`: the records (`data`). With it (`staged`): the
 * records are in the staging database, and only the notebook's identity and each
 * table's count come back.
 */
export interface ReadBackupResult {
  manifest: unknown;
  data?: unknown;
  notebook?: unknown;
  counts?: Record<string, number>;
  staged?: boolean;
  mediaRestored: number;
}

/**
 * How a staging database is switched in (F9). By default this device's editing
 * authority is carried into it, so restored contents never bring authority
 * (D178 U-2). A checked receipt keeps the authority it wrote, and is refused
 * if the notebook changed (its commit counter) since it was copied.
 */
export interface Adoption {
  expectSeq?: number;
  keepAuthority?: boolean;
  reason?: 'restore' | 'receive';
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
