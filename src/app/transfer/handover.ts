/**
 * Checked handover between the chef's devices (F9 checkpoint 2; FPU §5.1; D151, D178).
 *
 * - `handOver`: disclosure checked first (D178 U-4); authority given up
 *   durably; then the package written and read back; only then reported as
 *   ready to carry. If writing fails, the device stays read-only (authority in
 *   transit) and may save it again, or, since no package exists, cancel.
 * - `saveAgain`: the same package (same id and base) written again: safe to
 *   receive twice, so a lost or damaged copy is simply replaced.
 * - `receiveHandover`: data/transfer/package.ts → receivePackage: checked in a
 *   copy and switched in with the authority it brings; the app starts again on
 *   it. The code to show is derived from the authority it ends with.
 * - `sendCapturesOnly` / a capture-only package received: captures made
 *   without authority, taken to the device that has it, authority unmoved.
 * - `settleTransfers` (at start): leftover staging from an interrupted receipt
 *   removed; captures waiting in the capture store incorporated once this
 *   device holds the notebook again.
 */

import { canDisclose, type PayloadItem } from '../../domain/restriction/restriction';
import type { Restriction } from '../../domain/restriction/restriction';
import { readNotebookIdentity } from '../../data/records';
import { GusDatabase, RECORD_TABLES } from '../../data/schema';
import { engine } from '../../data/store/engine';
import { readStored, removeStored, writeStored } from '../../platform/storage';
import {
  AuthorityError,
  confirmationCode,
  handoverBase,
  holdsAuthority,
  markWriteFailed,
  markWritten,
  readAuthority,
  relinquish,
  type Authority,
} from '../../data/transfer/authority';
import { CAPTURE_STORE, captureStoreNotebook, incorporate, openCaptureStore, waitingCaptures, type Incorporation } from '../../data/transfer/captureStore';
import { RECEIPT_STAGING, receivePackage, writePackage, type CapturesReceipt, type PackageManifest, type Receipt } from '../../data/transfer/package';

// ─── Disclosure (D178 U-4) ──────────────────────────────────────────────────

const CONFIRMED = 'transfer.privateConfirmed';

/** Whether the chef has confirmed, on this device, that packages may carry restricted material between their own devices. */
export function transferConfirmed(): boolean {
  return readStored<string | null>(CONFIRMED, null) !== null;
}
export function confirmTransfer(): void {
  writeStored(CONFIRMED, new Date().toISOString());
}
export function revokeTransferConfirmation(): void {
  removeStored(CONFIRMED);
}

/**
 * Every record the package would carry, with its restriction (none recorded
 * counts as unknown, which is restricted), checked for the `checked-transfer`
 * purpose. Any refusal refuses the whole handover: nothing is ever left out.
 */
export async function transferDecision(db: GusDatabase, confirmed: boolean) {
  const payload: PayloadItem[] = [];
  for (const name of RECORD_TABLES) {
    for await (const rows of db.table<{ id: string; restriction?: Restriction }>(name).batches(1000)) {
      for (const r of rows) payload.push({ id: r.id, restriction: r.restriction ?? 'unknown' });
    }
  }
  return canDisclose(payload, 'checked-transfer', { checkedTransferConfirmed: confirmed });
}

export class HandoverError extends Error {
  constructor(
    readonly problem: 'needs-confirmation' | 'not-held' | 'write-failed' | 'nothing-handed',
    message: string,
  ) {
    super(message);
  }
}

// ─── Handing over ───────────────────────────────────────────────────────────

export interface HandedOver {
  manifest: PackageManifest;
  path: string;
}

async function write(db: GusDatabase, path: string, appVersion: string, packageId: string, base: Record<string, number> | null, turn: number): Promise<HandedOver> {
  try {
    const manifest = await writePackage(db, path, { appVersion, base, packageId, turn });
    await markWritten(db, packageId, manifest.transfer.head);
    return { manifest, path };
  } catch (error) {
    await markWriteFailed(db, packageId);
    throw error;
  }
}

/**
 * Hands editing authority over: refused whole unless the disclosure is
 * confirmed (when anything restricted would travel). From the moment it starts
 * this device is read-only; success is reported only once the package is
 * complete and read back.
 */
export async function handOver(db: GusDatabase, path: string, appVersion: string): Promise<HandedOver> {
  if (!(await holdsAuthority(db))) throw new HandoverError('not-held', 'This device doesn’t hold editing authority, so it can’t hand it over.');
  const decision = await transferDecision(db, transferConfirmed());
  if (!decision.allowed) throw new HandoverError('needs-confirmation', 'Nothing was handed over: confirm first that this package may carry workplace material to your other device.');
  const packageId = crypto.randomUUID();
  const base = await handoverBase(db);
  const given = await relinquish(db, { packageId, path, base });
  return write(db, path, appVersion, packageId, base, given.turn ?? 1);
}

/**
 * Writes the package handed over again: the same package, safe to receive
 * twice. `complete` writes it with every record (for a device whose notebook
 * was replaced since, by a restore): the same handover, the same turn.
 */
export async function saveAgain(db: GusDatabase, path: string, appVersion: string, options: { complete?: boolean } = {}): Promise<HandedOver> {
  const a = await readAuthority(db);
  if (a.state !== 'relinquished' || !a.handed) throw new HandoverError('nothing-handed', 'There is no handover here to save again.');
  // Nothing has changed since (the notebook is read-only), so the same id names the same changes.
  return write(db, path, appVersion, a.handed.packageId, options.complete ? null : a.handed.base, a.turn ?? 1);
}

// ─── Receiving ──────────────────────────────────────────────────────────────

/**
 * Receives a package. A handover package is checked in a copy and switched in
 * (the app then starts again); a capture-only package adds its captures here,
 * where authority is held, and moves nothing else.
 */
export async function receiveHandover(db: GusDatabase, path: string, options: { replace?: boolean } = {}): Promise<Receipt | CapturesReceipt> {
  return receivePackage(db, path, options);
}

/** The code for the sender, from the last package received here (shown after the app starts again). */
export async function receivedCode(db: GusDatabase): Promise<string | null> {
  const a = await readAuthority(db);
  return a.received ? confirmationCode(a.received.packageId) : null;
}

// ─── Captures without authority ─────────────────────────────────────────────

/** Writes the captures waiting in the capture store as a capture-only package. Authority doesn't move. */
export async function sendCapturesOnly(db: GusDatabase, path: string, appVersion: string): Promise<PackageManifest> {
  const store = await openCaptureStore(db);
  if ((await waitingCaptures(store)) === 0) throw new HandoverError('nothing-handed', 'There are no captures waiting here to send.');
  const decision = await transferDecision(store, transferConfirmed());
  if (!decision.allowed) throw new HandoverError('needs-confirmation', 'Nothing was sent: confirm first that this package may carry workplace material to your other device.');
  return writePackage(store, path, { appVersion, captureOnly: true });
}

const INCORPORATED = 'transfer.lastIncorporation';

/** What happened when captures last joined the notebook here (kept on this device for the Transfer page). */
export function lastIncorporation(): (Incorporation & { at: string }) | null {
  return readStored<(Incorporation & { at: string }) | null>(INCORPORATED, null);
}

/**
 * At start: removes staging left by an interrupted receipt (the notebook was
 * never changed by it), then, if this device holds the notebook, brings in the
 * captures waiting in the capture store.
 */
export async function settleTransfers(db: GusDatabase): Promise<Incorporation | null> {
  for (const name of await GusDatabase.list()) {
    if (RECEIPT_STAGING.some((prefix) => name.startsWith(`gus-staging-${prefix}`))) await GusDatabase.delete(name).catch(() => undefined);
  }
  if (!(await GusDatabase.list()).includes(CAPTURE_STORE)) return null;
  if (!(await holdsAuthority(db))) return null;
  const store = await openCaptureStore(db);
  const theirs = await captureStoreNotebook(store);
  const mine = await readNotebookIdentity(db);
  if (!theirs || !mine || theirs.notebookId !== mine.notebookId || (await waitingCaptures(store)) === 0) return null;
  const result = await incorporate(db, store);
  writeStored(INCORPORATED, { ...result, at: new Date().toISOString() });
  return result;
}

/** How many captures wait in this device's capture store (none if it was never made; it isn't made by asking). */
export async function capturesWaiting(db: GusDatabase): Promise<number> {
  if (!(await GusDatabase.list()).includes(CAPTURE_STORE)) return 0;
  return waitingCaptures(await openCaptureStore(db));
}

/** This device's capture store, if it was ever made (opening it here never makes it). */
export async function waitingStore(db: GusDatabase): Promise<GusDatabase | null> {
  if (!(await GusDatabase.list()).includes(CAPTURE_STORE)) return null;
  return openCaptureStore(db);
}

/** Where captures go on this device: the notebook when it is held here, otherwise the capture store. */
export async function captureTarget(db: GusDatabase): Promise<GusDatabase> {
  return (await holdsAuthority(db)) ? db : openCaptureStore(db);
}

export { AuthorityError, engine, type Authority };
