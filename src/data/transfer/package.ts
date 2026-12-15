/**
 * Transfer packages (F9_PLAN §3, checkpoint 1): writing one, reading it into
 * staging, and bringing its records into a notebook.
 *
 * A package is the backup format's structure with its own format name, written
 * and read by the storage core's backup code (store/src/backup.rs), so it is
 * hashed, bounded and read back the same way. It carries records only: every
 * record table (schema.ts → RECORD_TABLES), never `meta` (this device, its
 * counter, authority) nor derived tables, which the receiver rebuilds (C5).
 * Device storage (working quantities, the kitchen, pending capture, import
 * runs) isn't in the database at all.
 *
 * What a receiver does is decided from vectors alone (domain/transfer/receipt.ts).
 * Bringing records forward is one commit: a record is added when absent, replaced
 * when the package's version has seen everything this one has, and otherwise kept.
 * A record changed on both sides stops the whole package (divergence: checkpoint 3).
 */

import { stagingDatabaseName } from '../../config/deployment';
import { classifyReceipt, recordStep, type PackageFacts, type ReceiptKind } from '../../domain/transfer/receipt';
import { covers, type VersionVector } from '../../domain/versions/versionVector';
import { finishStagedRestore } from '../backup/restoreBackup';
import type { BackupManifest } from '../backup/format';
import { rebuildIndexesInBatches, updateIndexesForDish, updateIndexesForFormulation } from '../indexes';
import { checkIntegrity } from '../integrity';
import { ensureNotebook, readNotebookIdentity } from '../records';
import { confirmationCode, holdsAuthority, readAuthority, receivedAuthority, type ReceivedMark } from './authority';
import { incorporate, type Incorporation } from './captureStore';
import { tablesWithFixes, upgradeRows } from '../rowFixes';
import { GusDatabase, RECORD_TABLES, SCHEMA_VERSION, type NotebookMeta, type RecordBase } from '../schema';
import { engine, StoreError } from '../store/engine';

/** Packages exist from schema 12; an older Gus can't write one. */
export const FIRST_PACKAGE_SCHEMA = 12;

export interface TransferHeader {
  packageId: string;
  /** The sending device's id in this notebook (meta.device). */
  senderDeviceId: string;
  head: Record<string, number>;
  base: Record<string, number> | null;
  /** Captures made without authority, sent to the device that has it: authority doesn't move. */
  captureOnly?: boolean;
  /** The handover turn it moves authority at (data/transfer/authority.ts → Authority.turn). */
  turn?: number;
}

export interface PackageManifest extends Omit<BackupManifest, 'format' | 'backupFormatVersion' | 'kind'> {
  format: 'gus-transfer';
  packageFormatVersion: 1;
  kind: 'complete' | 'changes';
  transfer: TransferHeader;
}

export type TransferProblem =
  | Exclude<ReceiptKind, 'adopt' | 'apply'>
  | 'not-a-package'
  | 'damaged'
  | 'newer-schema'
  | 'older-schema'
  | 'conflict'
  | 'integrity'
  | 'not-held';

export class TransferError extends Error {
  constructor(
    readonly problem: TransferProblem,
    message: string,
    /** The package is a complete notebook that may replace this one, if the chef agrees (D178 U-2). */
    readonly replaceable = false,
    /** For a replaceable package: records here that it doesn't have (kept only in the recovery copy if replaced). */
    readonly unshared = 0,
  ) {
    super(message);
  }
}

const RECEIPT_TEXT: Record<Exclude<ReceiptKind, 'adopt' | 'apply'> | 'other-epoch-replaceable', string> = {
  duplicate: 'This package has already been received here. Nothing was changed.',
  stale: 'This package is older than this notebook: it was made before changes this notebook already has. Nothing was changed.',
  'needs-complete': 'This package leaves out changes this notebook doesn’t have. Nothing was changed: make a complete package on the other device.',
  diverged: 'Both devices have changes the other hasn’t seen. Nothing was changed.',
  'other-notebook': 'This package is from a different notebook. Nothing was changed.',
  'other-epoch': 'This package is from the same notebook after it was replaced on one device (a restore). Nothing was changed: save a complete package on the other device.',
  'other-epoch-replaceable':
    'This package is from the same notebook after it was replaced on one device (a restore). Nothing was changed. It holds the whole notebook: it can replace the notebook here if you agree, and the notebook as it is now is kept as a recovery copy.',
};

/** The core's refusals of a file, in the chef's words. */
const CORE_PROBLEMS: Record<string, TransferProblem> = {
  'not-a-package': 'not-a-package',
  'unknown-format': 'not-a-package',
  'unsupported-format-version': 'not-a-package',
  'newer-schema': 'newer-schema',
  'not-a-backup': 'damaged',
  'missing-manifest': 'not-a-package',
  'missing-data': 'damaged',
  'data-hash-mismatch': 'damaged',
  'malformed-data': 'damaged',
  'count-mismatch': 'damaged',
  'media-missing': 'damaged',
  'media-hash-mismatch': 'damaged',
  'unexpected-file': 'damaged',
};

function asTransferError(error: unknown): unknown {
  if (!(error instanceof StoreError) || !(error.code in CORE_PROBLEMS)) return error;
  const problem = CORE_PROBLEMS[error.code]!;
  if (problem === 'damaged') return new TransferError('damaged', `The package is damaged or incomplete, so nothing was changed. Make it again on the other device. (${error.message})`);
  if (problem === 'newer-schema') return new TransferError('newer-schema', 'This package was made by a newer version of Gus. Update Gus here, then receive it. Nothing was changed.');
  return new TransferError(problem, error.message);
}

/** Everything a notebook has seen: the join of every record's vector, tombstones included. */
export async function notebookVector(db: GusDatabase): Promise<Record<string, number>> {
  await db.open();
  return engine().notebookVector(db.name, RECORD_TABLES);
}

/** Whether a notebook holds no records at all. */
async function isEmpty(db: GusDatabase): Promise<boolean> {
  for (const name of RECORD_TABLES) if ((await db.table(name).count()) > 0) return false;
  return true;
}

/**
 * Writes a package of `db` to `path`. With a base, only the records whose vector
 * it doesn't cover (and the media of the media records among them); without one,
 * every record. The core reads the file back before keeping it.
 */
export async function writePackage(db: GusDatabase, path: string, options: { appVersion: string; base?: VersionVector | null; packageId?: string; captureOnly?: boolean; turn?: number }): Promise<PackageManifest> {
  const { device } = await ensureNotebook(db);
  await db.open();
  const header = { packageId: options.packageId ?? crypto.randomUUID(), senderDeviceId: device.deviceId, ...(options.captureOnly ? { captureOnly: true } : {}), ...(options.turn !== undefined ? { turn: options.turn } : {}) };
  const written = (await engine().writeBackup({
    name: db.name,
    out: path,
    tables: RECORD_TABLES,
    mediaTable: 'mediaRecords',
    mediaField: 'blobHash',
    blobsTable: 'blobs',
    metaTable: 'meta',
    appVersion: options.appVersion,
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    transfer: { header, ...(options.base ? { base: { ...options.base } } : {}) },
  })) as PackageManifest & { readBack?: string };
  const { readBack, ...manifest } = written;
  if (readBack !== 'structural') throw new TransferError('damaged', 'The package was written but not read back, so it can’t be trusted.');
  return manifest;
}

export interface StagedPackage {
  manifest: PackageManifest;
  notebook: NotebookMeta;
  counts: Record<string, number>;
  mediaRestored: number;
}

/** Reads a package into an empty staging database: every hash checked, its media in the content store. */
export async function stagePackage(staging: GusDatabase, path: string): Promise<StagedPackage> {
  try {
    const read = await engine().readBackup({ path, maxSchema: SCHEMA_VERSION, tables: RECORD_TABLES, into: staging.name, package: true });
    const manifest = read.manifest as PackageManifest;
    if (manifest.schemaVersion < FIRST_PACKAGE_SCHEMA) throw new TransferError('older-schema', 'This package was made by a version of Gus too old to transfer. Nothing was changed.');
    return { manifest, notebook: read.notebook as NotebookMeta, counts: read.counts ?? {}, mediaRestored: read.mediaRestored };
  } catch (error) {
    throw asTransferError(error);
  }
}

/** A capture-only package received: its captures joined the notebook here. */
export interface CapturesReceipt {
  kind: 'captures';
  manifest: PackageManifest;
  incorporation: Incorporation;
}

export interface Receipt {
  /** `replace`: a complete package in place of a notebook replaced on one side, agreed (D178 U-2). */
  kind: 'adopt' | 'apply' | 'replace';
  manifest: PackageManifest;
  /** Records added or brought forward, by table. */
  changed: Record<string, number>;
  /** The code to show, for the sender to confirm the handover. */
  code: string;
  /** The notebook as it was, kept beside it (a recovery copy). */
  recovery: string;
  /** Seconds each step took (for measurement). */
  timings: Record<string, number>;
}

/** Staging databases a receipt makes; any left by an interrupted receipt are removed at the next start. */
export const RECEIPT_STAGING = ['package-', 'receive-'] as const;

/**
 * Receives a package into the working notebook `db` (FPU §5.1 a–b; D178).
 * Nothing is changed in the notebook until everything has been checked:
 *
 * 1. the package is read into a staging database, every hash checked;
 * 2. it is classified from vectors against the notebook; refusals stop here;
 * 3. the changes are applied to a COPY of the notebook (or, for an empty
 *    notebook, the whole package is finished like a restore), together with
 *    the authority this device takes by receiving, and the result is checked
 *    by the integrity checker;
 * 4. only then is it switched in, by the core's recorded switch, which keeps
 *    the notebook as it was as a recovery copy and is refused if the notebook
 *    changed since step 3 began.
 *
 * If the process ends at any point before step 4 records the switch, the
 * notebook is as it was, with its authority (the staging databases are
 * removed at the next start). From the record on, the switch is finished at
 * the next start, authority included: it travels in the switched-in notebook.
 * A failed check discards the copy: the notebook, still read-only if it was,
 * is untouched. The caller reopens the notebook afterwards (the app starts again).
 */
export async function receivePackage(db: GusDatabase, path: string, options: { replace?: boolean } = {}): Promise<Receipt | CapturesReceipt> {
  const pkg = new GusDatabase(stagingDatabaseName(`package-${crypto.randomUUID()}`));
  const copy = new GusDatabase(stagingDatabaseName(`receive-${crypto.randomUUID()}`));
  let switched: GusDatabase | null = null;
  const timings: Record<string, number> = {};
  let mark = performance.now();
  const lap = (name: string) => {
    const t = performance.now();
    timings[name] = Math.round(t - mark) / 1000;
    mark = t;
  };
  try {
    await pkg.open();
    const staged = await stagePackage(pkg, path);
    lap('stage');
    const { manifest } = staged;
    // Captures made without authority: added here, where authority is held; nothing else moves.
    if (manifest.transfer.captureOnly) return { kind: 'captures', manifest, incorporation: await incorporateStaged(db, pkg, staged) };
    const facts: PackageFacts = { notebookId: staged.notebook.notebookId, epoch: staged.notebook.epoch, head: manifest.transfer.head, base: manifest.transfer.base, turn: manifest.transfer.turn };
    await db.open();
    const empty = await isEmpty(db);
    const identity = empty ? undefined : await readNotebookIdentity(db);
    const before = await readAuthority(db);
    const classified = classifyReceipt(facts, {
      notebookId: identity?.notebookId ?? '',
      epoch: identity?.epoch ?? '',
      vector: empty ? {} : await notebookVector(db),
      empty,
      turn: before.turn ?? 0,
    });
    lap('classify');
    // The same notebook, replaced on one side (a restore): a complete package may replace this
    // notebook wholly, but only with the chef's explicit agreement, keeping it as a recovery copy (D178 U-2).
    const whole = manifest.transfer.base === null && manifest.transfer.turn !== undefined && manifest.transfer.turn > (before.turn ?? 0);
    const kind = classified === 'other-epoch' && whole && options.replace ? 'replace' : classified;
    if (kind !== 'adopt' && kind !== 'apply' && kind !== 'replace') {
      const replaceable = kind === 'other-epoch' && whole;
      if (!replaceable) throw new TransferError(kind, kind === 'other-epoch' ? RECEIPT_TEXT['other-epoch'] : RECEIPT_TEXT[kind]);
      const unshared = await unsharedRecords(db, pkg);
      const counted = unshared
        ? ` ${unshared} ${unshared === 1 ? 'record here isn’t' : 'records here aren’t'} in the package: replaced, they would be only in the recovery copy.`
        : ' Everything here is in the package too.';
      throw new TransferError(kind, RECEIPT_TEXT['other-epoch-replaceable'] + counted, true, unshared);
    }

    const received: ReceivedMark = { packageId: manifest.transfer.packageId, turn: manifest.transfer.turn ?? 0, head: { ...manifest.transfer.head }, epoch: staged.notebook.epoch, at: new Date().toISOString() };
    // The notebook's commit counter now: the switch is refused if anything is written meanwhile.
    const { seq } = await engine().copyNotebook(copy.name);
    let changed: Record<string, number>;
    if (kind === 'adopt' || kind === 'replace') {
      // A whole notebook into an empty one (or, agreed, in place of this one): finished like a restore that keeps its epoch.
      await finishStagedRestore(pkg, manifest as unknown as BackupManifest, { notebook: staged.notebook, counts: staged.counts }, { mediaRestored: staged.mediaRestored, blobRows: manifest.media }, { newEpoch: false });
      await pkg.meta.put({ key: 'authority', value: receivedAuthority(kind === 'adopt' ? { notebookId: null, state: 'holder', since: null } : before, staged.notebook.notebookId, received) as unknown as Record<string, unknown> });
      changed = { ...staged.counts };
      switched = pkg;
      lap('apply and check');
    } else {
      await copy.open();
      await copy.meta.put({ key: 'authority', value: receivedAuthority(before, staged.notebook.notebookId, received) as unknown as Record<string, unknown> });
      changed = await bringForward(copy, pkg, staged, lap);
      switched = copy;
    }
    await switched.close();
    const { recovery } = await engine().adopt(switched.name, { expectSeq: seq, keepAuthority: true, reason: 'receive' });
    lap('switch');
    return { kind, manifest, changed, code: await confirmationCode(received.packageId), recovery, timings };
  } catch (error) {
    throw asTransferError(error);
  } finally {
    // A switched-in database is the notebook now: its staging name no longer exists, and removing it does nothing.
    for (const staging of [pkg, copy]) {
      await staging.close().catch(() => undefined);
      await GusDatabase.delete(staging.name).catch(() => undefined);
    }
  }
}

/**
 * Brings the staged records into `db` in one commit. Decided first, outside
 * the commit, a batch at a time (nothing is held but what will be written);
 * then, in the commit, each record about to be written is read again so the
 * commit fails if it changed in between.
 */
async function bringForward(db: GusDatabase, staging: GusDatabase, staged: StagedPackage, lap: (name: string) => void): Promise<Record<string, number>> {
  const from = staged.manifest.schemaVersion;
  const fixes = new Set(from < SCHEMA_VERSION ? tablesWithFixes(from) : []);
  const writes = new Map<string, RecordBase[]>();
  const conflicts: string[] = [];
  for (const name of RECORD_TABLES) {
    if (!staged.counts[name]) continue;
    const out: RecordBase[] = [];
    for await (const batch of staging.table<RecordBase>(name).batches(500)) {
      const rows = fixes.has(name) ? (upgradeRows(name, batch, from) as RecordBase[]) : batch;
      const local = await db.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        const step = recordStep(row.vv, local[i]?.vv);
        if (step === 'add' || step === 'replace') out.push(row);
        else if (step === 'conflict') conflicts.push(`${name} ${row.id}`);
      });
    }
    if (out.length) writes.set(name, out);
  }
  if (conflicts.length) throw new TransferError('diverged', RECEIPT_TEXT.diverged);
  lap('decide');

  const createdAt = new Date().toISOString();
  // Search entries are derived from the records in the commit, as for any edit (never carried: C5).
  await db.transaction(async (tx) => {
      for (const [name, rows] of writes) {
        const now = await tx.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
        rows.forEach((row, i) => {
          const step = recordStep(row.vv, now[i]?.vv);
          if (step !== 'add' && step !== 'replace') throw new TransferError('conflict', 'The notebook changed while the package was being received. Nothing was changed; receive it again.');
        });
        await tx.table(name).bulkPut(rows);
      }
      // The media's bytes are already in the content store; their descriptions join them.
      const described = new Set((await tx.table<{ hash: string }>('blobs').bulkGet(staged.manifest.media.map((b) => b.hash))).filter(Boolean).map((b) => b!.hash));
      const missing = staged.manifest.media.filter((b) => !described.has(b.hash));
      if (missing.length) await tx.table('blobs').bulkPut(missing.map((b) => ({ hash: b.hash, size: b.size, type: b.type, createdAt })));
    });

  lap('commit');
  // The "used in" indexes, derived from formulations' adopted revisions and dish lines: brought up to
  // date for every formulation and dish the package touched (or rebuilt, when it touched many).
  const formulations = new Set([...(writes.get('formulations') ?? []).map((r) => r.id), ...((writes.get('formulationRevisions') ?? []) as unknown as { formulationId: string }[]).map((r) => r.formulationId)]);
  const dishes = new Set([...(writes.get('dishes') ?? []).map((r) => r.id), ...((writes.get('dishLines') ?? []) as unknown as { dishId: string }[]).map((r) => r.dishId)]);
  if (formulations.size + dishes.size > 200) await rebuildIndexesInBatches(db);
  else {
    for (const id of formulations) await updateIndexesForFormulation(db, id);
    for (const id of dishes) await updateIndexesForDish(db, id);
  }
  lap('indexes');
  const problems = await checkIntegrity(db);
  lap('integrity');
  if (problems.length) throw new TransferError('integrity', `The notebook failed its integrity check after receiving: ${problems[0]!.table} ${problems[0]!.problem}.`);
  return Object.fromEntries([...writes].map(([name, rows]) => [name, rows.length]));
}

/**
 * How many records the notebook has that a staged complete package doesn't
 * (absent from it, or changed here beyond its version): what replacing the
 * notebook with the package would leave only in the recovery copy (U-2).
 */
async function unsharedRecords(db: GusDatabase, pkg: GusDatabase): Promise<number> {
  let count = 0;
  for (const name of RECORD_TABLES) {
    for await (const rows of db.table<RecordBase>(name).batches(500)) {
      const theirs = await pkg.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        const other = theirs[i];
        if (!other || !covers(other.vv ?? {}, row.vv ?? {})) count++;
      });
    }
  }
  return count;
}

/**
 * A staged capture-only package (captures made on a device without
 * authority): its captures, media and associations are added here, where
 * authority is held, by the capture store's incorporation (additive;
 * associations assessed). Authority doesn't move. The package is read once,
 * like any other (the desktop app lets a chosen file be read only so).
 */
async function incorporateStaged(db: GusDatabase, pkg: GusDatabase, staged: StagedPackage): Promise<Incorporation> {
  if (!(await holdsAuthority(db))) throw new TransferError('not-held', 'Captures are added on the device that holds editing authority. Receive this package there.');
  await pkg.meta.put({ key: 'notebook', value: { ...staged.notebook } });
  const blobRows = staged.manifest.media.map((b) => ({ hash: b.hash, size: b.size, type: b.type, createdAt: new Date().toISOString() }));
  if (blobRows.length) await pkg.table('blobs').bulkPut(blobRows);
  return incorporate(db, pkg);
}
