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
 * When both devices have changes the other hasn't seen (two branches), the
 * notebook stays as it is and the package's differing records are kept beside
 * it as the other branch's versions, to reconcile (checkpoint 3).
 */

import { stagingDatabaseName } from '../../config/deployment';
import { classifyReceipt, recordStep, type PackageFacts, type ReceiptKind } from '../../domain/transfer/receipt';
import { sameContent } from '../../domain/transfer/reconcile';
import type { Restriction } from '../../domain/restriction/restriction';
import { compareVersions, covers, joinVersions, mergeVersions, type VersionVector } from '../../domain/versions/versionVector';
import { finishStagedRestore } from '../backup/restoreBackup';
import type { BackupManifest } from '../backup/format';
import { rebuildIndexesInBatches, updateIndexesForDish, updateIndexesForFormulation } from '../indexes';
import { checkIntegrity } from '../integrity';
import { MORE_MEDIA } from '../mediaStore';
import { ensureNotebook, nextDots, readNotebookIdentity } from '../records';
import { confirmationCode, holdsAuthority, readAuthority, receivedAuthority, type ReceivedMark } from './authority';
import { incorporate, type Incorporation } from './captureStore';
import { tablesWithFixes, upgradeRows } from '../rowFixes';
import { GusDatabase, RECORD_TABLES, SCHEMA_VERSION, type BranchRecord, type NotebookMeta, type RecordBase, type RecordTableName } from '../schema';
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
  | Exclude<ReceiptKind, 'adopt' | 'apply' | 'diverged'>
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

const RECEIPT_TEXT: Record<Exclude<ReceiptKind, 'adopt' | 'apply' | 'diverged'> | 'other-epoch-replaceable', string> = {
  duplicate: 'This package has already been received here. Nothing was changed.',
  stale: 'This package is older than this notebook: it was made before changes this notebook already has. Nothing was changed.',
  'needs-complete': 'This package leaves out changes this notebook doesn’t have. Nothing was changed: make a complete package on the other device.',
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
    moreMedia: MORE_MEDIA,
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
  /**
   * `replace`: a complete package in place of a notebook replaced on one side, agreed (D178 U-2).
   * `diverged`: both devices had changes; the other's differing versions are kept beside this notebook.
   */
  kind: 'adopt' | 'apply' | 'replace' | 'diverged';
  manifest: PackageManifest;
  /** Records added or brought forward, by table. */
  changed: Record<string, number>;
  /** Versions of the other branch kept beside the notebook, to settle (and those that say the same, needing nothing). */
  kept: number;
  equivalent: number;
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
    if (kind !== 'adopt' && kind !== 'apply' && kind !== 'replace' && kind !== 'diverged') {
      const replaceable = kind === 'other-epoch' && whole;
      if (!replaceable) throw new TransferError(kind, kind === 'other-epoch' ? RECEIPT_TEXT['other-epoch'] : RECEIPT_TEXT[kind]);
      const { unshared, unsettled } = await unsharedRecords(db, pkg);
      const versions = unsettled ? ` They include ${unsettled} ${unsettled === 1 ? 'version from another device' : 'versions from other devices'} still to be settled.` : '';
      const counted = unshared
        ? ` ${unshared} ${unshared === 1 ? 'record here isn’t' : 'records here aren’t'} in the package: replaced, they would be only in the recovery copy.${versions}`
        : ' Everything here is in the package too.';
      throw new TransferError(kind, RECEIPT_TEXT['other-epoch-replaceable'] + counted, true, unshared);
    }

    const received: ReceivedMark = { packageId: manifest.transfer.packageId, turn: manifest.transfer.turn ?? 0, head: { ...manifest.transfer.head }, epoch: staged.notebook.epoch, at: new Date().toISOString() };
    // The notebook's commit counter now: the switch is refused if anything is written meanwhile.
    const { seq } = await engine().copyNotebook(copy.name);
    let changed: Record<string, number>;
    let kept = 0;
    let equivalent = 0;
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
      ({ changed, kept, equivalent } = await bringForward(copy, pkg, staged, kind === 'diverged' ? 'diverged' : 'apply', lap));
      switched = copy;
    }
    await switched.close();
    const { recovery } = await engine().adopt(switched.name, { expectSeq: seq, keepAuthority: true, reason: 'receive' });
    lap('switch');
    return { kind, manifest, changed, kept, equivalent, code: await confirmationCode(received.packageId), recovery, timings };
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
 *
 * `apply` (the package has seen everything this notebook has): every record
 * is made as the sender has it. Where the sender's record doesn't include this
 * notebook's (only possible when the sender kept this one as another branch's
 * version), this one must be kept as such a version too: if the package
 * doesn't keep it, it is kept here, so nothing is ever lost. A complete
 * package is the sender's whole notebook: a record here that it doesn't hold
 * at all, but keeps as another branch's version (one made only on this
 * device, still to be reconciled), moves out of the notebook into that kept
 * version, exactly as it is, so both devices show the same notebook and the
 * same choices. Anything here it neither holds nor keeps stays.
 *
 * `diverged` (two branches): the notebook's records stay as they are. Every
 * record the package holds that differs (added, changed or deleted there) is
 * kept beside it as the other branch's version, outstanding until the chef
 * settles it (data/transfer/reconcile.ts), unless a version already kept
 * includes it. Versions that say the same thing are kept as `equivalent`.
 *
 * Either way, versions kept earlier travel as records (`branchRecords`), and
 * an outstanding one the notebook's record now includes is `superseded`.
 */
async function bringForward(db: GusDatabase, staging: GusDatabase, staged: StagedPackage, mode: 'apply' | 'diverged', lap: (name: string) => void): Promise<{ changed: Record<string, number>; kept: number; equivalent: number }> {
  const from = staged.manifest.schemaVersion;
  const fixes = new Set(from < SCHEMA_VERSION ? tablesWithFixes(from) : []);
  const writes = new Map<string, RecordBase[]>();
  /** Records the package holds that differ here, to keep as the other branch's versions (diverged). */
  const toKeep: { table: RecordTableName; version: RecordBase; local: RecordBase | undefined }[] = [];
  /** This notebook's records the sender's replace without including (apply): kept unless the package keeps them. */
  const displaced: { table: RecordTableName; local: RecordBase }[] = [];
  /** Versions already kept, here or in the package, by record: what is kept needn't be kept twice. */
  const keptVersions = new Map<string, Record<string, number>[]>();
  const noteKept = (key: string, vv: Record<string, number>) => keptVersions.set(key, [...(keptVersions.get(key) ?? []), vv]);
  for await (const rows of db.branchRecords.batches(500)) for (const b of rows) noteKept(b.recordKey, b.version.vv);
  if (staged.counts.branchRecords) for await (const rows of staging.branchRecords.batches(500)) for (const b of rows) noteKept(b.recordKey, b.version.vv);
  const isKept = (key: string, vv: Record<string, number>) => (keptVersions.get(key) ?? []).some((k) => covers(k, vv));

  const branchMerges: { local: BranchRecord; incoming: BranchRecord }[] = [];
  for (const name of RECORD_TABLES) {
    if (!staged.counts[name]) continue;
    const out: RecordBase[] = [];
    for await (const batch of staging.table<RecordBase>(name).batches(500)) {
      const rows = fixes.has(name) ? (upgradeRows(name, batch, from) as RecordBase[]) : batch;
      const local = await db.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        const here = local[i];
        const step = recordStep(row.vv, here?.vv);
        // Versions kept from other branches are merged, never kept as versions of versions.
        if (name === 'branchRecords') {
          if (step === 'add' || step === 'replace') out.push(row);
          else if (step === 'conflict') branchMerges.push({ local: here as BranchRecord, incoming: row as BranchRecord });
          return;
        }
        if (mode === 'apply') {
          if (step === 'add' || step === 'replace') out.push(row);
          else if (here && compareVersions(row.vv, here.vv) !== 'same') {
            out.push(row);
            displaced.push({ table: name, local: here });
          }
        } else if (step !== 'keep' && !isKept(`${name}:${row.id}`, row.vv)) toKeep.push({ table: name, version: row, local: here });
      });
    }
    if (out.length) writes.set(name, out);
  }
  // A record of this notebook the sender replaced without including it must be kept by the package.
  const unkept = displaced.filter((d) => !isKept(`${d.table}:${d.local.id}`, d.local.vv));
  // A complete package: records here it doesn't hold but keeps as versions move into those versions.
  const moved = new Map<string, RecordBase[]>();
  if (mode === 'apply' && staged.manifest.transfer.base === null) {
    for (const name of RECORD_TABLES) {
      if (name === 'branchRecords') continue;
      const out: RecordBase[] = [];
      for await (const rows of db.table<RecordBase>(name).batches(500)) {
        const theirs = await staging.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
        rows.forEach((row, i) => {
          if (!theirs[i] && isKept(`${name}:${row.id}`, row.vv)) out.push(row);
        });
      }
      if (out.length) moved.set(name, out);
    }
  }
  lap('decide');

  const createdAt = new Date().toISOString();
  const { deviceId } = (await ensureNotebook(db)).device;
  const arrival = { packageId: staged.manifest.transfer.packageId, senderDeviceId: staged.manifest.transfer.senderDeviceId, keptBy: deviceId, at: createdAt };
  let kept = 0;
  let equivalent = 0;
  // Search entries are derived from the records in the commit, as for any edit (never carried: C5).
  await db.transaction(async (tx) => {
    kept = 0;
    equivalent = 0;
    for (const [name, rows] of writes) {
      const now = await tx.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        const before = now[i]?.vv;
        const step = recordStep(row.vv, before);
        const expected = name !== 'branchRecords' && mode === 'apply' && before && displaced.some((d) => d.local.id === row.id && d.table === name && compareVersions(d.local.vv, before) === 'same');
        if (step !== 'add' && step !== 'replace' && !expected) throw new TransferError('conflict', 'The notebook changed while the package was being received. Nothing was changed; receive it again.');
      });
      await tx.table(name).bulkPut(rows);
    }
    for (const [name, rows] of moved) {
      const now = await tx.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        if (!now[i] || compareVersions(now[i]!.vv, row.vv) !== 'same') throw new TransferError('conflict', 'The notebook changed while the package was being received. Nothing was changed; receive it again.');
      });
      await tx.table(name).bulkDelete(rows.map((r) => r.id));
    }
    // Versions of the other branch, and of this one where the package didn't keep them.
    const keeping = [
      ...toKeep.map((k) => ({ table: k.table, version: k.version, state: k.local && sameContent(k.local as never, k.version as never) ? ('equivalent' as const) : ('outstanding' as const), from: arrival })),
      ...unkept.map((d) => ({ table: d.table, version: d.local, state: 'outstanding' as const, from: { ...arrival, senderDeviceId: deviceId } })),
    ];
    const merges = branchMerges.length;
    const { dots, epoch } = await nextDots(tx, keeping.length + merges);
    const rows: BranchRecord[] = keeping.map((k, i) => {
      const dot = dots[i]!;
      const settled = k.state === 'outstanding' ? null : { at: createdAt, by: deviceId };
      if (k.state === 'equivalent') equivalent++;
      else kept++;
      return {
        id: crypto.randomUUID(),
        aggregateId: '',
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
        deletedBy: null,
        epoch,
        vv: mergeVersions(k.version.vv, { [dot.deviceId]: dot.counter }),
        dot,
        table: k.table,
        recordId: k.version.id,
        recordKey: `${k.table}:${k.version.id}`,
        version: { ...k.version },
        arrival: k.from,
        state: k.state,
        settled,
        restriction: (k.version as { restriction?: Restriction }).restriction ?? 'unknown',
      };
    });
    for (const r of rows) r.aggregateId = r.id;
    // The same kept version settled differently on the two branches: settled wins over outstanding.
    branchMerges.forEach(({ local, incoming }, i) => {
      const dot = dots[keeping.length + i]!;
      const chosen = local.state !== 'outstanding' ? local : incoming;
      rows.push({ ...chosen, vv: joinVersions([local.vv, incoming.vv, { [dot.deviceId]: dot.counter }]), dot, epoch, updatedAt: createdAt });
    });
    if (rows.length) await tx.branchRecords.bulkPut(rows);
    await supersedeIncluded(tx, createdAt, deviceId);
    // The media's bytes are already in the content store; their descriptions join them.
    const described = new Set((await tx.table<{ hash: string }>('blobs').bulkGet(staged.manifest.media.map((b) => b.hash))).filter(Boolean).map((b) => b!.hash));
    const missing = staged.manifest.media.filter((b) => !described.has(b.hash));
    if (missing.length) await tx.table('blobs').bulkPut(missing.map((b) => ({ hash: b.hash, size: b.size, type: b.type, createdAt })));
  });

  lap('commit');
  // The "used in" indexes, derived from formulations' adopted revisions and dish lines: brought up to
  // date for every formulation and dish the package touched (or rebuilt, when it touched many).
  const touched = (name: string) => [...(writes.get(name) ?? []), ...(moved.get(name) ?? [])];
  const formulations = new Set([...touched('formulations').map((r) => r.id), ...(touched('formulationRevisions') as unknown as { formulationId: string }[]).map((r) => r.formulationId)]);
  const dishes = new Set([...touched('dishes').map((r) => r.id), ...(touched('dishLines') as unknown as { dishId: string }[]).map((r) => r.dishId)]);
  if (formulations.size + dishes.size > 200) await rebuildIndexesInBatches(db);
  else {
    for (const id of formulations) await updateIndexesForFormulation(db, id);
    for (const id of dishes) await updateIndexesForDish(db, id);
  }
  lap('indexes');
  const problems = await checkIntegrity(db);
  lap('integrity');
  if (problems.length) throw new TransferError('integrity', `The notebook failed its integrity check after receiving: ${problems[0]!.table} ${problems[0]!.problem}.`);
  return { changed: Object.fromEntries([...writes].map(([name, rows]) => [name, rows.length])), kept, equivalent };
}

/**
 * Outstanding versions the notebook's record now includes (its vector covers
 * theirs) need no choice: marked `superseded`, as a change of this device.
 */
export async function supersedeIncluded(db: GusDatabase, at: string, deviceId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const outstanding = await tx.branchRecords.where('state').equals('outstanding').toArray();
    const done: BranchRecord[] = [];
    for (const b of outstanding) {
      const current = await tx.table<RecordBase>(b.table).get(b.recordId);
      if (current && covers(current.vv, b.version.vv)) done.push(b);
    }
    if (!done.length) return 0;
    const { dots, epoch } = await nextDots(tx, done.length);
    await tx.branchRecords.bulkPut(done.map((b, i) => ({ ...b, state: 'superseded' as const, settled: { at, by: deviceId }, vv: mergeVersions(b.vv, { [dots[i]!.deviceId]: dots[i]!.counter }), dot: dots[i]!, epoch, updatedAt: at })));
    return done.length;
  });
}

/**
 * How many records the notebook has that a staged complete package doesn't
 * (absent from it, or changed here beyond its version): what replacing the
 * notebook with the package would leave only in the recovery copy (U-2),
 * counting separately the versions still to be settled, so they are named.
 */
async function unsharedRecords(db: GusDatabase, pkg: GusDatabase): Promise<{ unshared: number; unsettled: number }> {
  let unshared = 0;
  let unsettled = 0;
  for (const name of RECORD_TABLES) {
    for await (const rows of db.table<RecordBase>(name).batches(500)) {
      const theirs = await pkg.table<RecordBase>(name).bulkGet(rows.map((r) => r.id));
      rows.forEach((row, i) => {
        const other = theirs[i];
        if (!other || !covers(other.vv ?? {}, row.vv ?? {})) {
          unshared++;
          // A version from another branch, still to be settled here, that the package doesn't carry as such.
          if (name === 'branchRecords' && (row as BranchRecord).state === 'outstanding' && (other as BranchRecord | undefined)?.state !== 'outstanding') unsettled++;
        }
      });
    }
  }
  return { unshared, unsettled };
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
