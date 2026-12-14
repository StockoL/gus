/**
 * A database over the storage engine (F1_PLAN §5.1; D160, qualification 1).
 *
 * Its tables offer the small set of operations the data layer already used
 * (get, put, where…equals, filter, toArray…), so the culinary code keeps its
 * shape. What changed underneath is how a transaction works:
 *
 * - **Read, decide, commit.** Inside `transaction(fn)`, every read is recorded
 *   as an assumption: a row read by key carries its revision (or "absent"); a
 *   scan, query or count carries the table's revision, so a change in which
 *   rows *belong* (a new choice for the same kitchen, a new revision of the same
 *   formulation) invalidates it too. Writes are held back. At the end, the
 *   writes and every assumption go to the engine as one batch.
 * - **A conflict means deciding again, never replaying.** If any assumption no
 *   longer holds, nothing is written and `fn` runs again from the start on fresh
 *   reads, so the decision is remade on what's true now. A decision the chef
 *   must see (D135's "changed") is refused by the code in `fn` itself on its
 *   second run. After repeated conflicts the transaction gives up with
 *   `ConflictError`, having written nothing.
 * - **Reads inside a transaction see its own writes.**
 * - **Files first.** Putting a row with a `blob` stores the bytes (content-
 *   addressed, written and renamed into place) before the transaction commits.
 *   If the transaction then fails, the file is an orphan, swept later
 *   (qualification 4).
 * - **Rows never carry bytes.** A `blobs` row read back holds what's known
 *   about the file (hash, size, type), never the file itself: scans, counts,
 *   keys and copies of the table move no media through the page. A file's
 *   bytes come only from an explicit `getBlob` (mediaStore.ts), one at a time
 *   (F1 correction, media memory).
 *
 * Nested `transaction` calls on a transaction join it. Outside a transaction,
 * a read is one engine call and a write is its own small transaction.
 */

import { engine, notifyChange, StoreError, type Commit, type Decl, type OpenInfo, type Query, type TableDecl, type WriteOp } from './engine';

/** Repeated conflicts: nothing was written. Try again, or tell the chef something changed. */
export class ConflictError extends Error {
  constructor(name: string) {
    super(`The notebook kept changing while this was being saved (${name}); nothing was written.`);
    this.name = 'ConflictError';
  }
}

/** A row added where one with the same key exists (Dexie's ConstraintError). */
export class ConstraintError extends Error {
  constructor(table: string, key: string) {
    super(`${table}: a row with key ${key} already exists`);
    this.name = 'ConstraintError';
  }
}

const MAX_ATTEMPTS = 12;

type Json = Record<string, unknown>;
type Spec = Record<string, string | null>;

/** What one transaction wrote to one table: cleared, and the keys put or deleted. */
export interface TableChanges {
  table: string;
  cleared: boolean;
  keys: string[];
}

interface Step {
  version: number;
  stores: Spec;
  upgrade?: (db: Database) => Promise<void>;
  /** Tables this version retires (`table: null`): removed by its upgrade, after the upgrade function. */
  retires: string[];
}

interface Buffer {
  cleared: boolean;
  puts: Map<string, Json>;
  deletes: Set<string>;
}

/** What one attempt of a transaction has read and wants to write. */
class TxState {
  readonly rows = new Map<string, [string, string, number]>();
  readonly tables = new Map<string, number>();
  readonly buffers = new Map<string, Buffer>();
  setVersion?: number;
  /** Retired tables removed by this (upgrading) commit. */
  readonly drops: string[] = [];

  buffer(table: string): Buffer {
    let b = this.buffers.get(table);
    if (!b) this.buffers.set(table, (b = { cleared: false, puts: new Map(), deletes: new Set() }));
    return b;
  }

  expectRow(table: string, key: string, rev: number): void {
    const id = `${table}\u0000${key}`;
    if (!this.rows.has(id)) this.rows.set(id, [table, key, rev]);
  }

  expectTable(table: string, rev: number): void {
    if (!this.tables.has(table)) this.tables.set(table, rev);
  }

  toCommit(): Commit {
    const writes: WriteOp[] = [];
    for (const [table, b] of this.buffers) {
      if (b.cleared) writes.push({ op: 'clear', table });
      for (const json of b.puts.values()) writes.push({ op: 'put', table, json: stripBlob(json) });
      if (!b.cleared) for (const key of b.deletes) writes.push({ op: 'delete', table, key });
    }
    for (const table of this.drops) writes.push({ op: 'drop', table });
    return { expectRows: [...this.rows.values()], expectTables: [...this.tables], writes, ...(this.setVersion ? { setVersion: this.setVersion } : {}) };
  }

  get empty(): boolean {
    return !this.rows.size && !this.tables.size && !this.buffers.size && !this.setVersion && !this.drops.length;
  }
}

function stripBlob(json: Json): Json {
  if (!('blob' in json)) return json;
  const { blob: _blob, ...rest } = json;
  return rest;
}

/**
 * Refuses a value JSON can't hold exactly (F1): IndexedDB kept Dates, typed
 * arrays, keys and Maps as they were; the storage core keeps JSON, so they
 * would come back changed without a word. Undefined properties are allowed:
 * they're dropped and read back as absent, as before.
 */
export function assertJson(value: unknown, path: string): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new StoreError('bad-row', `${path} is ${value}, which can't be stored`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      if (v === undefined) throw new StoreError('bad-row', `${path}[${i}] is undefined, which can't be stored in a list`);
      assertJson(v, `${path}[${i}]`);
    });
    return;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value) as unknown;
    if (proto !== Object.prototype && proto !== null) {
      const kind = (value as object).constructor?.name ?? 'an object';
      throw new StoreError('bad-row', `${path} is a ${kind}, which can't be stored (only text, numbers, true/false, lists and plain objects)`);
    }
    for (const [k, v] of Object.entries(value)) if (v !== undefined) assertJson(v, `${path}.${k}`);
    return;
  }
  throw new StoreError('bad-row', `${path} is a ${typeof value}, which can't be stored`);
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/** `id, aggregateId, [a+b]` into the key and indexes. */
/** `key, index, [a+b], ~text`: the key, its indexes, and its full-text fields (W6). */
function parseSpec(spec: string): { key: string; indexes: string[]; text: string[] } {
  const [key, ...rest] = spec.split(',').map((s) => s.trim()).filter(Boolean);
  if (!key) throw new StoreError('bad-table', `a table needs a key: "${spec}"`);
  return { key, indexes: rest.filter((f) => !f.startsWith('~')), text: rest.filter((f) => f.startsWith('~')).map((f) => f.slice(1)) };
}

function fieldsOf(index: string): string[] {
  return index.startsWith('[') ? index.slice(1, -1).split('+') : [index];
}

function indexValue(row: Json, index: string): unknown {
  const fields = fieldsOf(index);
  return fields.length === 1 ? row[fields[0]!] : fields.map((f) => row[f]);
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function compare(a: unknown, b: unknown): number {
  const x = JSON.stringify(a ?? null);
  const y = JSON.stringify(b ?? null);
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return x < y ? -1 : x > y ? 1 : 0;
}

export class Database {
  readonly name: string;
  /** Non-null in a transaction's view of the database. */
  protected txState: TxState | null = null;
  private steps: Step[] = [];
  private tableDecls = new Map<string, TableDecl>();
  private opening: Promise<void> | null = null;
  private onDisk = 0;
  private readonly maxVersion: number | undefined;

  /**
   * @param maxVersion Tests only: open as an older build would, declaring only the
   *   versions up to this one (to make an older notebook and then upgrade it).
   */
  constructor(name: string, options: { maxVersion?: number } = {}) {
    this.name = name;
    this.maxVersion = options.maxVersion;
  }

  /** Deletes a staging or test database by name (Dexie's static `delete`). */
  static async delete(name: string): Promise<void> {
    await engine().drop(name);
  }

  /** The databases in this installation's store. */
  static list(): Promise<string[]> {
    return engine().list();
  }

  /** Whether a table's rows are records (their change metadata is checked by the engine). */
  protected isRecordTable(_table: string): boolean {
    return false;
  }

  /**
   * Runs at the end of every transaction's attempt, before it commits, with
   * the tables it wrote and the keys it put or deleted. What `view` writes here
   * joins the same commit, so derived rows (W6: search entries) can never be
   * committed apart from the change they derive from.
   */
  protected async beforeCommit(_view: Database, _changes: readonly TableChanges[]): Promise<void> {}

  /** Declares a version's tables, as the schema did with Dexie. Released versions are never edited. */
  version(version: number): { stores(spec: Spec): { upgrade(fn: (db: Database) => Promise<void>): void } } {
    const step: Step = { version, stores: {}, retires: [] };
    const included = this.maxVersion === undefined || version <= this.maxVersion;
    if (included) this.steps.push(step);
    return {
      stores: (spec: Spec) => {
        step.stores = spec;
        if (included) {
          for (const [table, s] of Object.entries(spec)) {
            if (s === null) {
              // Retired from this version on: no longer declared, and removed by the upgrade.
              this.tableDecls.delete(table);
              step.retires.push(table);
              if (Object.prototype.hasOwnProperty.call(this, table)) delete (this as unknown as Record<string, unknown>)[table];
              continue;
            }
            const { key, indexes, text } = parseSpec(s);
            this.tableDecls.set(table, { name: table, key, indexes, record: this.isRecordTable(table), ...(text.length ? { text } : {}) });
            if (!(table in this)) Object.defineProperty(this, table, { value: new Table(this, table), enumerable: false, configurable: true, writable: true });
          }
        }
        return {
          upgrade: (fn) => {
            step.upgrade = fn;
          },
        };
      },
    };
  }

  private get declared(): number {
    return Math.max(0, ...this.steps.map((s) => s.version));
  }

  private decl(): Decl {
    return { version: this.declared, tables: [...this.tableDecls.values()] };
  }

  indexesOf(table: string): string[] {
    return [...(this.tableDecls.get(table)?.indexes ?? [])];
  }

  keyOf(table: string): string {
    const d = this.tableDecls.get(table);
    if (!d) throw new StoreError('no-table', `no table "${table}"`);
    return d.key;
  }

  /** The storage version on disk (after `open`). */
  get verno(): number {
    return this.onDisk || this.declared;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get tables(): Table<any>[] {
    return [...this.tableDecls.keys()].map((t) => this.table(t));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as Dexie's: callers know the row type
  table<T = any>(name: string): Table<T> {
    const own = (this as unknown as Record<string, unknown>)[name];
    if (own instanceof Table && own.db === this) return own as Table<T>;
    this.keyOf(name);
    return new Table<T>(this, name);
  }

  get inTransaction(): boolean {
    return this.txState !== null;
  }

  /** Opens the database; upgrades it (after a checked copy) when it's older than this build. */
  open(): Promise<void> {
    // The upgrade's own transaction runs while opening: it mustn't wait for itself.
    if (this.txState?.setVersion) return Promise.resolve();
    const root = this.root;
    if (!root.opening) {
      root.opening = root.doOpen().catch((e) => {
        root.opening = null;
        throw e;
      });
    }
    return root.opening;
  }

  private get root(): Database {
    let db: Database = this;
    while (db.txState) db = Object.getPrototypeOf(db) as Database;
    return db;
  }

  /**
   * Runs once the storage core has opened the file and before anything is
   * written, the upgrade's copy and the upgrade included. It may read through
   * the engine (not through tables: the database isn't open yet) and refuse by
   * throwing, which leaves the database exactly as it was. The working notebook
   * uses it to refuse a notebook an interrupted import left unverified (H).
   */
  beforeWrites?: (info: OpenInfo) => Promise<void>;

  private async doOpen(): Promise<void> {
    const info = await engine().open(this.name, this.decl());
    this.onDisk = info.found || info.version;
    if (this.beforeWrites) {
      try {
        await this.beforeWrites(info);
      } catch (error) {
        await engine().close(this.name);
        throw error;
      }
    }
    if (info.upgradePending) {
      // The copy is checked by the engine; if it can't be made (no space), nothing is changed.
      await engine().prepareUpgrade(this.name);
      const pending = this.steps.filter((s) => s.version > info.found && (s.upgrade || s.retires.length));
      await this.runTransaction(async (db) => {
        for (const step of pending) {
          if (step.upgrade) await step.upgrade(db);
          // The core removes it if it exists (a table declared and retired by versions both newer than the notebook never did).
          for (const table of step.retires) if (!db.txState!.drops.includes(table)) db.txState!.drops.push(table);
        }
      }, this.declared);
      this.onDisk = this.declared;
    }
  }

  async close(): Promise<void> {
    const root = this.root;
    root.opening = null;
    await engine().close(root.name);
  }

  /** Deletes the database (staging and test databases only; the engine refuses the notebook). */
  async delete(): Promise<void> {
    await this.close();
    await engine().drop(this.name);
  }

  /**
   * Runs `fn` as one transaction (see the file comment). `fn` must use the
   * database it's given, not the outer one: only that view records its reads
   * and holds its writes. Every table can be used.
   */
  transaction<R>(fn: (db: this) => Promise<R>): Promise<R> {
    if (this.txState) return fn(this);
    return this.runTransaction(fn as (db: Database) => Promise<R>);
  }

  private async runTransaction<R>(fn: (db: Database) => Promise<R>, setVersion?: number): Promise<R> {
    if (!setVersion) await this.open();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const view = Object.create(this) as Database;
      view.txState = new TxState();
      if (setVersion) view.txState.setVersion = setVersion;
      for (const t of this.tableDecls.keys()) {
        // The view's table inherits from the database's own (so a test's spy on it still applies) but reads and writes through the view.
        const own = (this as unknown as Record<string, unknown>)[t];
        const table = own instanceof Table ? (Object.create(own) as Table) : new Table(view, t);
        Object.defineProperty(table, 'db', { value: view });
        Object.defineProperty(view, t, { value: table, enumerable: false, configurable: true, writable: true });
      }
      const result = await fn(view);
      const written = [...view.txState.buffers].map(([table, b]) => ({ table, cleared: b.cleared, keys: [...b.puts.keys(), ...b.deletes] }));
      if (written.length) await this.beforeCommit(view, written);
      const state = view.txState;
      view.txState = null; // a view kept after its transaction can't be used to write into it
      if (state.empty) return result;
      const outcome = await engine().commit(this.name, state.toCommit());
      if (outcome.result === 'ok') {
        if (outcome.tables.length) notifyChange(this.name, outcome.tables);
        return result;
      }
      // Something read has changed: decide again on fresh reads (never replay the writes).
      if (attempt > 2) await new Promise((r) => setTimeout(r, Math.min(50, attempt * 5)));
    }
    throw new ConflictError(this.name);
  }

  // ─── Operations used by Table ───────────────────────────────────────

  /** @internal */
  _inTransaction(): boolean {
    return this.txState !== null && this.txState !== undefined;
  }

  /** @internal */
  async _get(table: string, key: string): Promise<Json | undefined> {
    await this.open();
    const tx = this.txState;
    if (tx) {
      const b = tx.buffers.get(table);
      if (b?.puts.has(key)) return clone(b.puts.get(key));
      if (b && (b.cleared || b.deletes.has(key))) return undefined;
    }
    const row = await engine().get(this.name, table, key);
    tx?.expectRow(table, key, row?.rev ?? 0);
    return row ? row.json : undefined;
  }

  /**
   * @internal Many rows by key in one call. In a transaction each key gets the
   * same row precondition `_get` gives it (its revision, or 0 when absent), and
   * the transaction's own writes are laid over the rows read.
   */
  async _bulkGet(table: string, keys: readonly string[]): Promise<(Json | undefined)[]> {
    await this.open();
    const rows = keys.length ? await engine().bulkGet(this.name, table, [...keys]) : [];
    const tx = this.txState;
    return keys.map((key, i) => {
      const row = rows[i] ?? null;
      tx?.expectRow(table, key, row?.rev ?? 0);
      const b = tx?.buffers.get(table);
      if (b?.puts.has(key)) return clone(b.puts.get(key));
      if (b && (b.cleared || b.deletes.has(key))) return undefined;
      return row ? row.json : undefined;
    });
  }

  /**
   * @internal The precondition a whole-table read records (the table unchanged
   * until the commit), without reading its rows. Outside a transaction it does nothing.
   */
  async _watch(table: string): Promise<void> {
    const tx = this.txState;
    if (!tx) return;
    await this.open();
    tx.expectTable(table, (await engine().count(this.name, table)).rev);
  }

  /** @internal Rows of a table, or of a query, with this transaction's own writes laid over them. */
  async _rows(table: string, query: Query | null): Promise<Json[]> {
    await this.open();
    const tx = this.txState;
    const read = query ? await engine().query(this.name, table, query) : await engine().all(this.name, table);
    tx?.expectTable(table, read.rev);
    const key = this.keyOf(table);
    const byKey = new Map<string, Json>();
    const b = tx?.buffers.get(table);
    if (!b?.cleared) for (const row of read.rows) byKey.set(row.key, row.json);
    if (b) {
      for (const k of b.deletes) byKey.delete(k);
      for (const [k, v] of b.puts) {
        if (!query || matches(v, query)) byKey.set(k, clone(v));
        else byKey.delete(k);
      }
    }
    const rows = [...byKey.values()];
    const index = query?.index;
    rows.sort((x, y) => (index ? compare(indexValue(x, index), indexValue(y, index)) : 0) || compare(x[key], y[key]));
    return rows;
  }

  /** @internal */
  async _write(table: string, op: 'put' | 'add' | 'delete' | 'clear', value?: Json | string): Promise<void> {
    if (!this.txState) {
      await this.runTransaction((db) => db._write(table, op, value));
      return;
    }
    await this.open();
    const b = this.txState.buffer(table);
    if (op === 'clear') {
      b.cleared = true;
      b.puts.clear();
      b.deletes.clear();
      return;
    }
    if (op === 'delete') {
      const key = value as string;
      b.puts.delete(key);
      b.deletes.add(key);
      return;
    }
    const row = value as Json;
    const key = row[this.keyOf(table)];
    if (typeof key !== 'string' || !key) throw new StoreError('bad-row', `a ${table} row needs a text key`);
    if (op === 'add' && (await this._get(table, key)) !== undefined) throw new ConstraintError(table, key);
    assertJson(stripBlob(row), `${table} ${key}`);
    if (row.blob instanceof Blob) await this.storeBlob(table, row);
    b.deletes.delete(key);
    // The bytes are stored; the transaction holds only the row, as a later read would see it.
    b.puts.set(key, clone(stripBlob(row)));
  }

  /** The bytes go to a content-addressed file before the row can refer to them. */
  private async storeBlob(table: string, row: Json): Promise<void> {
    const blob = row.blob as Blob;
    const info = await engine().putBlob(new Uint8Array(await blob.arrayBuffer()));
    const hash = row[this.keyOf(table)];
    if (info.hash !== hash) throw new StoreError('bad-hash', `the bytes' SHA-256 is ${info.hash}, not ${String(hash)}`);
  }

  /** @internal How many rows a table has: one engine call when this transaction hasn't written to it. */
  async _count(table: string): Promise<number> {
    await this.open();
    const tx = this.txState;
    if (tx?.buffers.has(table)) return (await this._rows(table, null)).length;
    const { count, rev } = await engine().count(this.name, table);
    tx?.expectTable(table, rev);
    return count;
  }
}

function matches(row: Json, query: Query): boolean {
  const v = indexValue(row, query.index);
  if (query.kind === 'prefix') return typeof v === 'string' && v.startsWith(query.prefix);
  return query.values.some((x) => sameValue(v, x));
}

// ─── Tables and collections ───────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class Table<T = any, K extends string = string> {
  constructor(
    readonly db: Database,
    readonly name: string,
  ) {}

  /** The table's declared indexes (`field` or `[a+b]`). */
  get indexes(): string[] {
    return this.db.indexesOf(this.name);
  }

  get(key: K | string): Promise<T | undefined> {
    return this.db._get(this.name, key) as Promise<T | undefined>;
  }

  async bulkGet(keys: (K | string)[]): Promise<(T | undefined)[]> {
    if (!this.db._inTransaction()) {
      // One call for the lot (no transaction's writes to lay over them).
      await this.db.open();
      return (await engine().bulkGet(this.db.name, this.name, keys as string[])).map((r) => (r ? (r.json as T) : undefined));
    }
    return (await this.db._bulkGet(this.name, keys as string[])) as (T | undefined)[];
  }

  /**
   * In a transaction: the commit is refused if anything in this table changes
   * before it, exactly as after reading the whole table, without reading it
   * (H, §2: reading what's needed by key while keeping the whole-table
   * precondition the earlier code had). Outside a transaction it does nothing.
   */
  watch(): Promise<void> {
    return this.db._watch(this.name);
  }

  /**
   * The table in key order, `size` rows at a time (F2 W2): a large table read
   * in bounded pieces, never whole. Outside transactions only: each piece is
   * read as it stands then, so a table changing meanwhile is read as it changes.
   */
  async *batches(size = 500): AsyncGenerator<T[]> {
    if (this.db._inTransaction()) throw new Error('batches() reads outside transactions only');
    await this.db.open();
    let after: string | null = null;
    for (;;) {
      const page = await engine().page(this.db.name, this.name, after, size);
      if (!page.rows.length) return;
      yield page.rows.map((r) => r.json as T);
      if (page.rows.length < size) return;
      after = page.rows[page.rows.length - 1]!.key;
    }
  }

  toArray(): Promise<T[]> {
    return this.toCollection().toArray();
  }

  count(): Promise<number> {
    return this.toCollection().count();
  }

  toCollection(): Collection<T> {
    return new Collection<T>(this, null, []);
  }

  filter(fn: (row: T) => boolean): Collection<T> {
    return this.toCollection().filter(fn);
  }

  orderBy(index: string): Collection<T> {
    return new Collection<T>(this, null, [], index);
  }

  where(index: string): WhereClause<T> {
    return new WhereClause<T>(this, index);
  }

  async put(row: T): Promise<string> {
    await this.db._write(this.name, 'put', row as Json);
    return (row as Json)[this.db.keyOf(this.name)] as string;
  }

  async add(row: T): Promise<string> {
    await this.db._write(this.name, 'add', row as Json);
    return (row as Json)[this.db.keyOf(this.name)] as string;
  }

  async bulkPut(rows: readonly T[]): Promise<void> {
    await this.db.transaction(async (db: Database) => {
      for (const r of rows) await db._write(this.name, 'put', r as Json);
    });
  }

  async bulkAdd(rows: readonly T[]): Promise<void> {
    await this.db.transaction(async (db: Database) => {
      for (const r of rows) await db._write(this.name, 'add', r as Json);
    });
  }

  delete(key: K | string): Promise<void> {
    return this.db._write(this.name, 'delete', key);
  }

  async bulkDelete(keys: readonly (K | string)[]): Promise<void> {
    await this.db.transaction(async (db: Database) => {
      for (const k of keys) await db._write(this.name, 'delete', k);
    });
  }

  /** Changes some fields; 1 if the row existed, else 0 (as Dexie). */
  async update(key: K | string, changes: Partial<T>): Promise<number> {
    return this.db.transaction(async (db: Database) => {
      const row = await db._get(this.name, key);
      if (!row) return 0;
      await db._write(this.name, 'put', { ...row, ...(changes as Json) });
      return 1;
    });
  }

  clear(): Promise<void> {
    return this.db._write(this.name, 'clear');
  }
}

export class WhereClause<T> {
  constructor(
    private readonly table: Table<T>,
    private readonly index: string,
  ) {}

  equals(value: unknown): Collection<T> {
    return new Collection<T>(this.table, { kind: 'eq', index: this.index, values: [value] }, []);
  }

  anyOf(values: readonly unknown[]): Collection<T> {
    return new Collection<T>(this.table, { kind: 'eq', index: this.index, values: [...values] }, []);
  }

  startsWith(prefix: string): Collection<T> {
    return new Collection<T>(this.table, { kind: 'prefix', index: this.index, prefix }, []);
  }
}

export class Collection<T> {
  constructor(
    private readonly table: Table<T>,
    private readonly query: Query | null,
    private readonly filters: ((row: T) => boolean)[],
    private readonly order?: string,
  ) {}

  filter(fn: (row: T) => boolean): Collection<T> {
    return new Collection<T>(this.table, this.query, [...this.filters, fn], this.order);
  }

  and(fn: (row: T) => boolean): Collection<T> {
    return this.filter(fn);
  }

  async toArray(): Promise<T[]> {
    const rows = (await this.table.db._rows(this.table.name, this.query)) as T[];
    const kept = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.order) {
      const o = this.order;
      kept.sort((a, b) => compare(indexValue(a as Json, o), indexValue(b as Json, o)));
    }
    return kept;
  }

  async first(): Promise<T | undefined> {
    return (await this.toArray())[0];
  }

  async count(): Promise<number> {
    if (!this.query && !this.filters.length) return this.table.db._count(this.table.name);
    return (await this.toArray()).length;
  }

  async primaryKeys(): Promise<string[]> {
    const key = this.table.db.keyOf(this.table.name);
    return (await this.toArray()).map((r) => (r as Json)[key] as string);
  }

  keys(): Promise<string[]> {
    return this.primaryKeys();
  }

  async each(fn: (row: T) => void): Promise<void> {
    for (const r of await this.toArray()) fn(r);
  }

  /** Deletes the matching rows; returns how many. */
  async delete(): Promise<number> {
    return this.table.db.transaction(async (db: Database) => {
      const view = db.table<T>(this.table.name);
      const keys = await new Collection<T>(view, this.query, this.filters).primaryKeys();
      for (const k of keys) await db._write(this.table.name, 'delete', k);
      return keys.length;
    });
  }

  /** Changes each matching row in place (`fn` mutates it), or merges fields. */
  async modify(change: ((row: T) => void) | Partial<T>): Promise<number> {
    return this.table.db.transaction(async (db: Database) => {
      const view = db.table<T>(this.table.name);
      const rows = await new Collection<T>(view, this.query, this.filters).toArray();
      for (const row of rows) {
        if (typeof change === 'function') change(row);
        else Object.assign(row as Json, change);
        await db._write(this.table.name, 'put', row as Json);
      }
      return rows.length;
    });
  }
}

/** Dexie's name for a table keyed by one of its fields. */
export type EntityTable<T, _Key extends keyof T = never> = Table<T>;
