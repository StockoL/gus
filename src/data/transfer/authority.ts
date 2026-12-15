/**
 * Editing authority on this device (F9 checkpoint 2; FPU §5.1; D151, D178).
 *
 * Kept in the notebook's `meta` as `authority`: device-local, never in a
 * backup or package. The storage core enforces it (store/src/authority.rs):
 * records are written only while this device is the `holder` of this
 * notebook. The core carries this device's row into any notebook switched in
 * (restore, put-back), so restored contents never bring authority.
 *
 * The states:
 * - `holder`: this device edits. A notebook from before F9 has no row and is
 *   held implicitly.
 * - `relinquished`: handed over. It stays read-only from the moment the
 *   handover begins, whether or not the package arrives, until a package is
 *   received here or authority is deliberately taken here (exceptional recovery).
 *   Never restored by itself.
 */

import type { VersionVector } from '../../domain/versions/versionVector';
import { readNotebookIdentity } from '../records';
import type { GusDatabase } from '../schema';

/** A package this device received and applied. Its head is what the sender had: the base for handing back. */
export interface ReceivedMark {
  packageId: string;
  /** The package's handover turn (see Authority.turn). */
  turn: number;
  head: Record<string, number>;
  epoch: string;
  at: string;
}

/** A package this device handed over. */
export interface HandedMark {
  packageId: string;
  head: Record<string, number> | null;
  base: Record<string, number> | null;
  /** Where it was saved. */
  path: string;
  /** The package file is complete and was read back. */
  written: boolean;
  /** Writing it failed in this session, so no complete file exists: the handover may be cancelled. */
  writeFailed?: boolean;
  /** The receiving device's code was entered, or its next package came back. */
  confirmed: boolean;
  at: string;
}

export interface Authority {
  notebookId: string | null;
  state: 'holder' | 'relinquished';
  /** When this state began. */
  since: string | null;
  /** No row: a notebook from before F9, held implicitly. */
  implicit?: boolean;
  handed?: HandedMark;
  received?: ReceivedMark;
  /** Last transfer confirmed in either direction (shown after exceptional recovery). */
  lastConfirmed?: string;
  /** Taken here by exceptional recovery: a new branch began then. */
  recovered?: { at: string; branch: string };
  /**
   * The handover turn: how many handovers this device has taken part in for
   * the notebook's line of authority. Handing over writes turn + 1 into the
   * package; a package is received only if its turn is later than this, so a
   * package already received, or one this device wrote itself, is never
   * received again (replay), even when it changes nothing.
   */
  turn?: number;
}

export class AuthorityError extends Error {}

export async function readAuthority(db: GusDatabase): Promise<Authority> {
  const row = (await db.meta.get('authority'))?.value as Authority | undefined;
  if (row) return row;
  const notebook = await readNotebookIdentity(db);
  return { notebookId: notebook?.notebookId ?? null, state: 'holder', since: null, implicit: true };
}

/** Whether this device may edit the notebook (as the core judges it). */
export async function holdsAuthority(db: GusDatabase): Promise<boolean> {
  const a = await readAuthority(db);
  const notebook = await readNotebookIdentity(db);
  if (a.implicit) return true;
  return a.state === 'holder' && a.notebookId !== null && a.notebookId === (notebook?.notebookId ?? null);
}

async function write(db: GusDatabase, value: Authority): Promise<void> {
  const { implicit: _implicit, ...rest } = value;
  await db.meta.put({ key: 'authority', value: rest as unknown as Record<string, unknown> });
}

const now = () => new Date().toISOString();

/**
 * Gives up authority before a package is written: durable first, so no change
 * can be made after the package's snapshot, and an interrupted write leaves the
 * device read-only (authority in transit), never editing beside a package.
 */
export async function relinquish(db: GusDatabase, mark: { packageId: string; path: string; base: VersionVector | null }): Promise<Authority> {
  return db.transaction(async (db) => {
    const a = await readAuthority(db);
    if (!(await holdsAuthority(db))) throw new AuthorityError('This device doesn’t hold editing authority, so it can’t hand it over.');
    const next: Authority = { ...a, implicit: undefined, state: 'relinquished', since: now(), turn: (a.turn ?? 0) + 1, handed: { packageId: mark.packageId, head: null, base: mark.base ? { ...mark.base } : null, path: mark.path, written: false, confirmed: false, at: now() } };
    await write(db, next);
    return next;
  });
}

/** The package was written and read back: it can now be carried. */
export async function markWritten(db: GusDatabase, packageId: string, head: Record<string, number>): Promise<void> {
  await db.transaction(async (db) => {
    const a = await readAuthority(db);
    if (a.state !== 'relinquished' || a.handed?.packageId !== packageId) return;
    await write(db, { ...a, handed: { ...a.handed, head, written: true, writeFailed: false } });
  });
}

/** Writing the package failed: the core left no package file, so cancelling is safe. */
export async function markWriteFailed(db: GusDatabase, packageId: string): Promise<void> {
  await db.transaction(async (db) => {
    const a = await readAuthority(db);
    if (a.state !== 'relinquished' || a.handed?.packageId !== packageId || a.handed.written) return;
    await write(db, { ...a, handed: { ...a.handed, writeFailed: true } });
  });
}

/** Keeps editing here after a handover whose package was never written (and only then). */
export async function cancelHandover(db: GusDatabase): Promise<void> {
  await db.transaction(async (db) => {
    const a = await readAuthority(db);
    if (a.state !== 'relinquished' || !a.handed) throw new AuthorityError('There is no handover to cancel.');
    if (a.handed.written || !a.handed.writeFailed)
      throw new AuthorityError('The package may already exist, so editing can’t simply resume here. Save it again, or take editing authority here if the other device can’t receive it.');
    const { handed: _handed, ...rest } = a;
    await write(db, { ...rest, state: 'holder', since: now() });
  });
}

/** The code the receiving device shows and the sender enters: from the package's id, six letters and digits. */
export async function confirmationCode(packageId: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gus-transfer-confirm:${packageId}`)));
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  return [...bytes.slice(0, 6)].map((b) => alphabet[b % alphabet.length]).join('');
}

/** The sender confirms the handover with the receiver's code. Authority stays with the receiver. */
export async function confirmHandover(db: GusDatabase, code: string): Promise<void> {
  await db.transaction(async (db) => {
    const a = await readAuthority(db);
    if (a.state !== 'relinquished' || !a.handed) throw new AuthorityError('There is no handover waiting to be confirmed.');
    const expected = await confirmationCode(a.handed.packageId);
    if (code.trim().toUpperCase().replace(/[\s-]/g, '') !== expected) throw new AuthorityError('That code doesn’t match the package handed over. Check the code shown on the other device.');
    await write(db, { ...a, handed: { ...a.handed, confirmed: true }, lastConfirmed: now() });
  });
}

/**
 * Exceptional recovery (FPU §5.1 c): takes editing authority here, knowingly,
 * starting a new branch. Never done by itself; the chef has read the warning.
 */
export async function takeAuthorityHere(db: GusDatabase): Promise<Authority> {
  return db.transaction(async (db) => {
    const notebook = await readNotebookIdentity(db);
    if (!notebook) throw new AuthorityError('There is no notebook here to take authority over.');
    const a = await readAuthority(db);
    const next: Authority = {
      notebookId: notebook.notebookId,
      state: 'holder',
      since: now(),
      ...(a.received ? { received: a.received } : {}),
      ...(a.lastConfirmed ? { lastConfirmed: a.lastConfirmed } : {}),
      ...(a.turn ? { turn: a.turn } : {}),
      recovered: { at: now(), branch: crypto.randomUUID() },
    };
    await write(db, next);
    return next;
  });
}

/**
 * The authority a notebook will have once a received package is in place
 * (written into the checked copy before it is switched in).
 */
export function receivedAuthority(before: Authority, notebookId: string, mark: ReceivedMark): Authority {
  // Receiving the other device's package after handing over to it confirms that handover too.
  const confirmed = before.state === 'relinquished' && before.handed ? { lastConfirmed: mark.at } : before.lastConfirmed ? { lastConfirmed: before.lastConfirmed } : {};
  return { notebookId, state: 'holder', since: mark.at, received: mark, turn: mark.turn, ...confirmed };
}

/**
 * The base for the next handover: what the other device was known to have, if
 * still meaningful. While versions from another branch are still to be
 * reconciled, the package is complete: the receiver then has every record as
 * this notebook has it (including those it changed itself and this notebook
 * keeps beside its own), so both devices show the same notebook and the same
 * versions to choose between (package.ts → bringForward, `apply`).
 */
export async function handoverBase(db: GusDatabase): Promise<VersionVector | null> {
  const a = await readAuthority(db);
  const notebook = await readNotebookIdentity(db);
  if (!a.received || !notebook || a.received.epoch !== notebook.epoch || a.recovered) return null;
  if ((await db.branchRecords.where('state').equals('outstanding').count()) > 0) return null;
  return a.received.head;
}
