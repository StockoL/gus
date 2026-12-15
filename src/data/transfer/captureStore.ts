/**
 * The capture store (F9 checkpoint 2; FPU §5.1 e; D178 U-3).
 *
 * On a device without editing authority the notebook is a read-only copy, but
 * capture still works: new captures, their originals and media, and the
 * associations the chef intended (what they were looking at) are kept in a
 * separate database, `gus-captures`, beside the notebook. They are complete
 * records with their own identities and change metadata: this database has
 * its own device identity (a device id never used in the notebook), so its
 * dots can never collide with the notebook's.
 *
 * Nothing here changes a canonical record. When authority returns (a package
 * received, or exceptional recovery), the captures are INCORPORATED: added to
 * the notebook as they are, purely additively, with each association assessed
 * against its target now (changed, archived, deleted, or not in this notebook
 * at all). A capture-only package can also take them to the device with
 * authority at any time without moving authority (package.ts).
 *
 * The store is never part of a backup or restore of the notebook, so a restore
 * leaves it as it was; it survives restarts like the notebook.
 */

import { refKey, type RecordKind, type RecordRef } from '../../domain/capture/types';
import { recordStep } from '../../domain/transfer/receipt';
import { ensureNotebook, readNotebookIdentity } from '../records';
import { GusDatabase, RECORD_TABLES, type Association, type NotebookMeta, type RecordBase } from '../schema';
import { holdsAuthority } from './authority';

export const CAPTURE_STORE = 'gus-captures';

/** The tables a capture store may hold: captures, their media, their associations. */
export const CAPTURE_TABLES = ['captures', 'mediaRecords', 'associations'] as const;

export class CaptureStoreError extends Error {}

/**
 * The capture store for `notebook`, opened, with the notebook's identity and
 * its own device. Captures made for another notebook (one since replaced here)
 * stay where they are, kept, and are reported, never mixed in.
 */
export async function openCaptureStore(notebook: GusDatabase): Promise<GusDatabase> {
  const store = new GusDatabase(CAPTURE_STORE);
  await store.open();
  const identity = await readNotebookIdentity(notebook);
  if (!identity) throw new CaptureStoreError('There is no notebook here yet.');
  const own = await readNotebookIdentity(store);
  if (!own) {
    await store.meta.put({ key: 'notebook', value: { ...identity } });
    // Its own device: a new id, never the notebook's, so its changes are uniquely named (D121).
    await ensureNotebook(store);
  }
  return store;
}

/** Which notebook the store's captures were made for. */
export async function captureStoreNotebook(store: GusDatabase): Promise<NotebookMeta | undefined> {
  return readNotebookIdentity(store);
}

/** How many captures wait in the store (deleted ones aside). */
export async function waitingCaptures(store: GusDatabase): Promise<number> {
  return (await store.captures.toArray()).filter((c) => !c.deletedAt).length;
}

export type TargetState = 'current' | 'changed' | 'archived' | 'deleted' | 'missing';

export interface AssessedAssociation {
  associationId: string;
  captureId: string;
  to: RecordRef;
  state: TargetState;
}

export interface Incorporation {
  /** Records added to the notebook (or already there: a capture-only package brought them earlier), by table. */
  added: Record<string, number>;
  /** Every association, against its target now. */
  assessed: AssessedAssociation[];
  /** Associations whose target isn't in this notebook at all: kept in the store, with their captures, for review. */
  keptBack: number;
}

const TABLE_OF: Record<RecordKind, string> = {
  capture: 'captures',
  preparation: 'preparations',
  formulation: 'formulations',
  dish: 'dishes',
  ingredient: 'ingredients',
  menu: 'menus',
  product: 'products',
  supplier: 'suppliers',
};

async function assess(notebook: GusDatabase, a: Association, incoming: Set<string>): Promise<TargetState> {
  if (a.to.kind === 'capture' && incoming.has(a.to.id)) return 'current';
  const target = (await notebook.table<RecordBase & { archivedAt?: string | null; archived?: boolean }>(TABLE_OF[a.to.kind]).get(a.to.id)) ?? null;
  if (!target) return 'missing';
  if (target.deletedAt) return 'deleted';
  if (target.archivedAt || target.archived) return 'archived';
  return target.updatedAt > a.createdAt ? 'changed' : 'current';
}

/**
 * Brings the store's records into the notebook, which this device must hold.
 * Additive only: a record is added, or replaced by a later version of itself;
 * nothing in the notebook is otherwise changed. Associations whose target is
 * missing from the notebook are kept back in the store with their capture.
 * Safe to repeat: what is already in the notebook is recognised by its vector.
 */
export async function incorporate(notebook: GusDatabase, store: GusDatabase): Promise<Incorporation> {
  if (!(await holdsAuthority(notebook))) throw new CaptureStoreError('Captures are brought into the notebook only on the device that holds editing authority.');
  const [mine, theirs] = [await readNotebookIdentity(notebook), await readNotebookIdentity(store)];
  if (!mine || !theirs || mine.notebookId !== theirs.notebookId) throw new CaptureStoreError('These captures were made for a different notebook, so they are kept where they are.');

  const rows: Record<string, RecordBase[]> = {};
  for (const name of CAPTURE_TABLES) rows[name] = (await store.table<RecordBase>(name).toArray()) as RecordBase[];
  const unknown = RECORD_TABLES.filter((t) => !(CAPTURE_TABLES as readonly string[]).includes(t));
  for (const name of unknown) if ((await store.table(name).count()) > 0) throw new CaptureStoreError(`The capture store holds ${name}, which it never should. Nothing was changed.`);

  const captureIds = new Set(rows.captures!.map((c) => c.id));
  const assessed: AssessedAssociation[] = [];
  const keptBack = new Set<string>();
  for (const a of rows.associations as unknown as (Association & RecordBase)[]) {
    if (a.deletedAt) continue;
    const state = await assess(notebook, a, captureIds);
    assessed.push({ associationId: a.id, captureId: a.from.id, to: a.to, state });
    if (state === 'missing') {
      keptBack.add(a.id);
      keptBack.add(a.from.id);
    }
  }
  // A capture kept back keeps its media back with it.
  for (const c of rows.captures as unknown as (RecordBase & { mediaRecordIds: string[] })[]) if (keptBack.has(c.id)) for (const m of c.mediaRecordIds) keptBack.add(m);

  const added: Record<string, number> = {};
  const moved: Record<string, string[]> = {};
  await notebook.transaction(async (tx) => {
    for (const name of CAPTURE_TABLES) {
      const list = rows[name]!.filter((r) => !keptBack.has(r.id));
      const local = await tx.table<RecordBase>(name).bulkGet(list.map((r) => r.id));
      const put = list.filter((r, i) => {
        // Deleted before it ever reached the notebook: nothing to bring (a deletion of something
        // the notebook has, such as a capture sent earlier by a capture-only package, still travels).
        if (r.deletedAt && !local[i]) return false;
        const step = recordStep(r.vv, local[i]?.vv);
        if (step === 'conflict') throw new CaptureStoreError('A capture here was also changed in the notebook. Nothing was changed.');
        return step === 'add' || step === 'replace';
      });
      if (put.length) await tx.table(name).bulkPut(put);
      added[name] = put.length;
      moved[name] = list.map((r) => r.id);
    }
    // The bytes are in this installation's content store already; their descriptions join the notebook.
    const hashes = (rows.mediaRecords as unknown as { id: string; blobHash: string; deletedAt: string | null }[]).filter((m) => !keptBack.has(m.id) && !m.deletedAt).map((m) => m.blobHash);
    const blobs = (await store.blobs.bulkGet(hashes)).filter((b): b is NonNullable<typeof b> => Boolean(b));
    const there = new Set((await tx.blobs.bulkGet(blobs.map((b) => b.hash))).filter(Boolean).map((b) => b!.hash));
    const missing = blobs.filter((b) => !there.has(b.hash)).map(({ blob: _blob, ...b }) => b);
    if (missing.length) await tx.table('blobs').bulkPut(missing);
  });
  // Only once they are durably in the notebook are they removed from the store.
  await store.transaction(async (tx) => {
    for (const name of CAPTURE_TABLES) if (moved[name]!.length) await tx.table(name).bulkDelete(moved[name]!);
  });
  return { added, assessed, keptBack: [...keptBack].filter((id) => rows.associations!.some((a) => a.id === id)).length };
}

/** The intended context of a capture in the store, as a reference key (for showing it). */
export const contextKey = (a: Association) => refKey(a.to);
