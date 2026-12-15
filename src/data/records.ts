/**
 * Writing records (GUS_ARCHITECTURE §8.1–8.2). Every create, change and
 * deletion goes through here, so every record carries the same change
 * metadata: a new dot from this device, the aggregate's version vector moved
 * forward, the current epoch. Deletion is a tombstone, never a removal.
 *
 * Each function runs inside the caller's transaction when there is one (the
 * data layer joins it to the same commit), so an operation and its metadata
 * commit together or not at all.
 */

import type { Table } from './store/database';
import { engine } from './store/engine';
import type { DeviceMeta, Dot, GusDatabase, NotebookMeta, RecordBase, RecordTableName, Setting } from './schema';

export class RecordError extends Error {}

/** Read once per storage core (tests run two, as two installations, for transfer: F9). */
const installationIds = new WeakMap<object, Promise<string>>();

/** This installation's identity: kept by the storage core outside every database, read once. */
function thisInstallation(): Promise<string> {
  const core = engine();
  let id = installationIds.get(core);
  if (!id) {
    id = core
      .installation()
      .then((i) => i.installationId)
      .catch((error: unknown) => {
        installationIds.delete(core);
        throw error;
      });
    installationIds.set(core, id);
  }
  return id;
}

/**
 * Creates the notebook and device identity on first open. Safe to call every
 * time. The device identity belongs to this installation: in a notebook that
 * came from elsewhere (a restore, a copied file) this installation starts its
 * own, so a device id is never shared or reused (CONTINUITY.md §4, F1-8).
 */
export async function ensureNotebook(db: GusDatabase): Promise<{ notebook: NotebookMeta; device: DeviceMeta }> {
  const installationId = await thisInstallation();
  return db.transaction(async (db) => {
    let notebook = (await db.meta.get('notebook'))?.value as NotebookMeta | undefined;
    if (!notebook) {
      notebook = { notebookId: crypto.randomUUID(), epoch: crypto.randomUUID(), createdAt: now() };
      await db.meta.put({ key: 'notebook', value: notebook });
      // A notebook begun here is held here (F9): editing authority starts on the device that made it.
      await db.meta.put({ key: 'authority', value: { notebookId: notebook.notebookId, state: 'holder', since: notebook.createdAt } });
    }
    let device = (await db.meta.get('device'))?.value as DeviceMeta | undefined;
    if (!device || (device.installationId !== undefined && device.installationId !== installationId)) {
      device = { deviceId: crypto.randomUUID(), counter: 0, installationId };
      await db.meta.put({ key: 'device', value: device });
    } else if (device.installationId === undefined) {
      device = { ...device, installationId };
      await db.meta.put({ key: 'device', value: device });
    }
    return { notebook, device };
  });
}

/** The notebook's identity, read only (safe inside a live query). Undefined before the first start. */
export async function readNotebookIdentity(db: GusDatabase): Promise<NotebookMeta | undefined> {
  return (await db.meta.get('notebook'))?.value as NotebookMeta | undefined;
}

/** The next change by this device: its counter moves on by one. */
async function nextDot(db: GusDatabase): Promise<{ dot: Dot; epoch: string }> {
  const { notebook, device } = await ensureNotebook(db);
  const counter = device.counter + 1;
  await db.meta.put({ key: 'device', value: { ...device, counter } });
  return { dot: { deviceId: device.deviceId, counter }, epoch: notebook.epoch };
}

/**
 * `n` new changes by this device at once, for an operation that writes several
 * records with metadata it works out itself (receiving a package, reconciling:
 * data/transfer/). Joins the caller's transaction.
 */
export async function nextDots(db: GusDatabase, n: number): Promise<{ dots: Dot[]; epoch: string }> {
  return db.transaction(async (db) => {
    const { notebook, device } = await ensureNotebook(db);
    const dots = Array.from({ length: n }, (_, i) => ({ deviceId: device.deviceId, counter: device.counter + i + 1 }));
    if (n > 0) await db.meta.put({ key: 'device', value: { ...device, counter: device.counter + n } });
    return { dots, epoch: notebook.epoch };
  });
}

function now(): string {
  return new Date().toISOString();
}

export type Fields<T extends RecordBase> = Omit<T, keyof RecordBase> & { id?: string; aggregateId?: string };

function table<T extends RecordBase>(db: GusDatabase, name: RecordTableName): Table<T, string> {
  return db.table(name) as unknown as Table<T, string>;
}

/** Adds a record with fresh metadata. Returns its id. */
export async function createRecord<T extends RecordBase>(db: GusDatabase, name: RecordTableName, fields: Fields<T>): Promise<string> {
  return db.transaction(async (db) => {
    const { dot, epoch } = await nextDot(db);
    const id = fields.id ?? crypto.randomUUID();
    const at = now();
    const record = {
      ...fields,
      id,
      aggregateId: fields.aggregateId ?? id,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      deletedBy: null,
      epoch,
      vv: { [dot.deviceId]: dot.counter },
      dot,
    } as unknown as T;
    await table<T>(db, name).add(record);
    return id;
  });
}

/**
 * Stamps many new records at once (import): each gets its own dot from this
 * device, so every change stays uniquely named (D121). Returns the full
 * records; the caller writes them in its own transaction. Timestamps can be
 * given (to keep the original's), otherwise now.
 */
export async function stampNew<T extends RecordBase>(
  db: GusDatabase,
  items: (Fields<T> & { id: string; createdAt?: string; updatedAt?: string })[],
): Promise<T[]> {
  return db.transaction(async (db) => {
    const { notebook, device } = await ensureNotebook(db);
    let counter = device.counter;
    const at = now();
    const out = items.map((item) => {
      counter += 1;
      const dot = { deviceId: device.deviceId, counter };
      return {
        ...item,
        aggregateId: item.aggregateId ?? item.id,
        createdAt: item.createdAt ?? at,
        updatedAt: item.updatedAt ?? item.createdAt ?? at,
        deletedAt: null,
        deletedBy: null,
        epoch: notebook.epoch,
        vv: { [device.deviceId]: counter },
        dot,
      } as unknown as T;
    });
    await db.meta.put({ key: 'device', value: { ...device, counter } });
    return out;
  });
}

/**
 * Changes a record: new dot, vector moved forward. Refuses a tombstoned record
 * unless `revive` is set, in which case the record comes back as a new change
 * in the same history (never a fresh record that forgets it was deleted).
 * `keepDeleted` changes a tombstoned record and leaves it deleted (schema
 * upgrades only: provenance moved on a deleted record, D169).
 */
export async function updateRecord<T extends RecordBase>(
  db: GusDatabase,
  name: RecordTableName,
  id: string,
  changes: Partial<Fields<T>>,
  options: { revive?: boolean; keepDeleted?: boolean } = {},
): Promise<void> {
  await db.transaction(async (db) => {
    const current = await table<T>(db, name).get(id);
    if (!current) throw new RecordError(`No ${name} record ${id}`);
    if (current.deletedAt && !options.revive && !options.keepDeleted) throw new RecordError(`${name} record ${id} was deleted`);
    const { dot, epoch } = await nextDot(db);
    const protectedFields = ['id', 'aggregateId', 'createdAt', 'deletedAt', 'deletedBy', 'epoch', 'vv', 'dot'];
    const safe = Object.fromEntries(Object.entries(changes).filter(([key]) => !protectedFields.includes(key)));
    await table<T>(db, name).put({
      ...current,
      ...safe,
      deletedAt: options.keepDeleted ? current.deletedAt : null,
      deletedBy: options.keepDeleted ? current.deletedBy : null,
      updatedAt: now(),
      epoch,
      vv: { ...current.vv, [dot.deviceId]: dot.counter },
      dot,
    } as T);
  });
}

/** Deletes by tombstone: the record stays, marked deleted by this change. */
export async function tombstone(db: GusDatabase, name: RecordTableName, id: string): Promise<void> {
  await db.transaction(async (db) => {
    const current = await table<RecordBase>(db, name).get(id);
    if (!current || current.deletedAt) return;
    const { dot, epoch } = await nextDot(db);
    const at = now();
    await table<RecordBase>(db, name).put({ ...current, deletedAt: at, deletedBy: dot, updatedAt: at, epoch, vv: { ...current.vv, [dot.deviceId]: dot.counter }, dot });
  });
}

/** Records that aren't deleted. */
export async function liveRecords<T extends RecordBase>(db: GusDatabase, name: RecordTableName): Promise<T[]> {
  return (await table<T>(db, name).toArray()).filter((r) => !r.deletedAt);
}

// ─── Settings ─────────────────────────────────────────────────────────────

/** A setting's value, or `fallback` when it's never been set (or was deleted). */
export async function getSetting<V>(db: GusDatabase, key: string, fallback: V): Promise<V> {
  const row = await db.settings.get(key);
  return row && !row.deletedAt ? (row.value as V) : fallback;
}

export async function setSetting(db: GusDatabase, key: string, value: unknown): Promise<void> {
  await db.transaction(async (db) => {
    const existing = await db.settings.get(key);
    if (existing) await updateRecord<Setting>(db, 'settings', key, { value }, { revive: true });
    else await createRecord<Setting>(db, 'settings', { id: key, key, value });
  });
}
