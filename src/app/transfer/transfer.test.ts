/**
 * F9 checkpoint 1: package integrity, identity and canonical completeness.
 *
 * Two genuinely independent notebook stores: this file's storage core (the
 * tablet) and a second core in its own folder (the desk), each its own
 * installation with its own content store. Packages pass between them only as
 * files. Synthetic data only.
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CliEngine } from '../../../tests/setup/cliEngine';
import { recordOutcome, useAsEvidence } from '../capture/interpret';
import { restoreBackupFile, writeBackupFile } from '../../data/backup/fileBackup';
import { readZip } from '../../data/backup/readZip';
import { createCapture, deleteCapture, setCaptureRestriction } from '../../data/captures';
import { importFolder } from '../../data/captureImport';
import { chooseFormulation } from '../../data/culinary';
import { checkIntegrity } from '../../data/integrity';
import { findOrAddListValue } from '../../data/lists';
import { addMedia } from '../../data/mediaStore';
import { createRecord, ensureNotebook, setSetting, updateRecord } from '../../data/records';
import { DERIVED_TABLES, GusDatabase, RECORD_TABLES, type BranchRecord, type DeviceMeta, type MenuSectionAssignment, type RecordBase, type Source } from '../../data/schema';
import { engine, setEngine, type Engine } from '../../data/store/engine';
import { freshNotebook, syntheticImage } from '../../data/testing';
import { takeAuthorityHere } from '../../data/transfer/authority';
import { deleteUncertainty, recordUncertainty, reopenUncertainty, resolveUncertainty } from '../../data/uncertainties';
import { notebookVector, receivePackage, TransferError, writePackage, type PackageManifest } from '../../data/transfer/package';

const binary = fileURLToPath(new URL(`../../../src-tauri/target/debug/gus-store-cli${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url));
const files = mkdtempSync(join(tmpdir(), 'gus-transfer-'));
const deskDir = mkdtempSync(join(tmpdir(), 'gus-desk-'));
let tabletCore: Engine;
let deskCore: CliEngine;

beforeAll(() => {
  tabletCore = engine();
  deskCore = new CliEngine(binary, deskDir);
});
afterAll(async () => {
  setEngine(tabletCore);
  deskCore.stop();
  await deskCore.ended;
  for (const d of [files, deskDir]) rmSync(d, { recursive: true, force: true });
});

/** Runs `fn` against one device's storage core. */
async function on<T>(core: Engine, fn: () => Promise<T>): Promise<T> {
  const was = engine();
  setEngine(core);
  try {
    return await fn();
  } finally {
    setEngine(was);
  }
}
const tablet = <T>(fn: () => Promise<T>) => on(tabletCore, fn);
const desk = <T>(fn: () => Promise<T>) => on(deskCore, fn);
const file = (name: string) => join(files, `${name}-${crypto.randomUUID()}.gus-transfer`);
const APP = { appVersion: '0.0.0-test' };

/**
 * A notebook with a record in every record table, and a history: revisions,
 * drafts, choices, menus with assignments, sources, settings, list values,
 * captures with media, evidence (navigational and evidential), a disagreement,
 * uncertainties resolved, reopened and deleted, restricted records, tombstones.
 */
async function wholeNotebook(): Promise<{ db: GusDatabase; ids: Record<string, string> }> {
  // The tablet's working notebook: the library fixture restored into it, then authority taken here
  // deliberately (a restored notebook never brings authority with it: D178 U-2).
  const db = await freshNotebook();
  await restoreBackupFile(db, join(__dirname, '..', '..', '..', 'tests', 'fixtures', 'notebooks', 'library.zip'), { newEpoch: true });
  await expect(createCapture(db, { body: 'Before authority is taken' })).rejects.toMatchObject({ code: 'read-only' });
  await takeAuthorityHere(db);
  await ensureNotebook(db);
  const formulation = (await db.formulations.toArray()).find((f) => f.adoptedRevisionId && !f.deletedAt)!;
  const revision = (await db.formulationRevisions.get(formulation.adoptedRevisionId!))!;
  const lineId = revision.content.groups[0]!.lines[0]!.id;
  const kitchen = (await db.kitchens.toArray())[0]!;
  await chooseFormulation(db, kitchen.id, formulation.preparationId, formulation.id);
  await setSetting(db, 'example.setting', { on: true });
  const course = await findOrAddListValue(db, 'courses', 'Starters');
  const menuDish = (await db.menuDishes.toArray())[0]!;
  const dishLine = (await db.dishLines.where('dishId').equals(menuDish.dishId).toArray())[0]!;
  await createRecord<MenuSectionAssignment>(db, 'menuSectionAssignments', { aggregateId: menuDish.aggregateId, menuDishId: menuDish.id, dishLineId: dishLine.id, sectionId: course });
  await createRecord<Source>(db, 'sources', { kind: 'book', title: 'An invented book', restriction: 'personal', note: '' });

  const photo = await addMedia(db, syntheticImage(31), { restriction: 'personal' });
  const page = await createCapture(db, { title: 'A page', body: 'Blanch 10 s', mediaRecordIds: [photo] });
  const card = await createCapture(db, { body: 'Blanch 30 s' });
  await setCaptureRestriction(db, card, 'workplace', null);
  const gone = await createCapture(db, { body: 'Deleted later' });
  await deleteCapture(db, gone);
  const ea = await useAsEvidence(db, page, { formulationId: formulation.id, elementId: lineId, part: null });
  const eb = await useAsEvidence(db, card, { formulationId: formulation.id, elementId: lineId, part: 'card' });
  await recordOutcome(db, ea, 'kept-separate');
  const disagreement = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulation.id }, evidenceIds: [ea, eb], note: 'Which time?' });
  const unclear = await recordUncertainty(db, { kind: 'unclear-handwriting', about: { kind: 'capture', id: page }, note: '10 or 18?' });
  await resolveUncertainty(db, unclear, { kind: 'confirmed', note: '10' }, (await db.uncertainties.get(unclear))!.dot);
  await reopenUncertainty(db, unclear, (await db.uncertainties.get(unclear))!.dot);
  const removed = await recordUncertainty(db, { kind: 'unknown-yield', about: { kind: 'capture', id: card } });
  await deleteUncertainty(db, removed);
  // A version kept from another branch (F9 checkpoint 3): here, one the notebook's own record has since taken in.
  const cardRow = (await db.captures.get(card))!;
  const at = new Date().toISOString();
  await createRecord<BranchRecord>(db, 'branchRecords', {
    table: 'captures',
    recordId: card,
    recordKey: `captures:${card}`,
    version: { ...cardRow },
    arrival: { packageId: crypto.randomUUID(), senderDeviceId: cardRow.dot.deviceId, keptBy: cardRow.dot.deviceId, at },
    state: 'superseded',
    settled: { at, by: cardRow.dot.deviceId },
    restriction: cardRow.restriction,
  });
  return { db, ids: { formulation: formulation.id, page, card, gone, ea, eb, disagreement, unclear, removed, photo } };
}

/** Every record of every record table, by id. */
async function records(db: GusDatabase): Promise<Record<string, RecordBase[]>> {
  const out: Record<string, RecordBase[]> = {};
  for (const name of RECORD_TABLES) out[name] = ((await db.table<RecordBase>(name).toArray()) as RecordBase[]).sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

async function derivedCounts(db: GusDatabase): Promise<Record<string, number>> {
  return Object.fromEntries(await Promise.all(DERIVED_TABLES.map(async (t) => [t, await db.table(t).count()] as const)));
}

/** The desk's working notebook, new and empty, and a receive that puts a whole notebook in its place. */
async function emptyDesk(): Promise<GusDatabase> {
  const db = new GusDatabase('gus');
  await db.open();
  return db;
}
async function deskReceivesWhole(path: string): Promise<GusDatabase> {
  return desk(async () => {
    const db = await emptyDesk();
    const receipt = await receivePackage(db, path);
    expect(receipt.kind).toBe('adopt');
    db.close();
    const adopted = new GusDatabase('gus');
    await adopted.open();
    await ensureNotebook(adopted);
    return adopted;
  });
}

/** The offset of the middle byte of an entry's stored bytes in a zip (read from its central directory). */
function middleOf(zip: Buffer, entry: string): number {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < zip.readUInt16LE(eocd + 10); i++) {
    const size = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const local = zip.readUInt32LE(p + 42);
    if (zip.subarray(p + 46, p + 46 + nameLength).toString() === entry) return local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28) + Math.floor(size / 2);
    p += 46 + nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  throw new Error(`no ${entry}`);
}

/** The package's data.json, read with the reference reader. */
async function packageData(path: string): Promise<{ notebook: Record<string, unknown>; tables: Record<string, unknown[]> }> {
  for await (const entry of readZip(new Blob([readFileSync(path)]))) {
    if (entry.name === 'data.json') return JSON.parse(new TextDecoder().decode(entry.bytes)) as never;
  }
  throw new Error('no data.json');
}

let first: { tabletDb: GusDatabase; deskDb: GusDatabase; whole: PackageManifest; ids: Record<string, string> } | null = null;
/** The tablet's notebook handed whole to the empty desk (shared by the tests that follow it). */
async function handedToDesk() {
  if (first) return first;
  const { db: tabletDb, ids } = await tablet(wholeNotebook);
  const path = file('whole');
  const whole = await tablet(() => writePackage(tabletDb, path, APP));
  const deskDb = await deskReceivesWhole(path);
  first = { tabletDb, deskDb, whole, ids };
  return first;
}

describe('a complete package between independent stores', () => {
  it('carries every record of every record table exactly, and nothing device-local or derived', async () => {
    const { tabletDb, deskDb, whole } = await handedToDesk();
    const sent = await tablet(() => records(tabletDb));
    for (const name of RECORD_TABLES) expect(sent[name]!.length, `${name} has records to send`).toBeGreaterThan(0);
    expect(sent.uncertainties!.some((u) => u.deletedAt)).toBe(true);
    expect(sent.captures!.some((c) => c.deletedAt)).toBe(true);

    expect(whole).toMatchObject({ format: 'gus-transfer', packageFormatVersion: 1, kind: 'complete', transfer: { base: null } });
    expect(Object.keys(whole.counts).sort()).toEqual([...RECORD_TABLES].sort());
    expect(whole.transfer.head).toEqual(await tablet(() => notebookVector(tabletDb)));

    // Identical records on the desk: ids, aggregates, dots, vectors, epochs, tombstones, restriction, provenance.
    expect(await desk(() => records(deskDb))).toEqual(sent);
    expect(await desk(() => checkIntegrity(deskDb, { deep: true }))).toEqual([]);

    // The same notebook, but each installation its own device; the sender's counter never travels.
    const [t, d] = [await tablet(() => ensureNotebook(tabletDb)), await desk(() => ensureNotebook(deskDb))];
    expect(d.notebook).toEqual(t.notebook);
    expect(d.device.deviceId).not.toBe(t.device.deviceId);
    expect(d.device.installationId).not.toBe(t.device.installationId);
    expect((d.device as DeviceMeta).counter).toBe(0);

    // Derived state was rebuilt on the desk, not carried.
    expect(await desk(() => derivedCounts(deskDb))).toEqual(await tablet(() => derivedCounts(tabletDb)));
  });

  it('holds only record tables and the notebook’s identity: no meta, no derived rows', async () => {
    const { tabletDb } = await handedToDesk();
    const path = file('inspect');
    await tablet(() => writePackage(tabletDb, path, APP));
    const data = await packageData(path);
    expect(Object.keys(data.tables).sort()).toEqual([...RECORD_TABLES].sort());
    expect(Object.keys(data.notebook).sort()).toEqual(['createdAt', 'epoch', 'notebookId']);
    const text = JSON.stringify(data);
    const device = (await tablet(() => ensureNotebook(tabletDb))).device;
    expect(text).not.toContain(device.installationId!);
  });

  it('keeps a folder import’s provenance (folder name and path inside it) and never the folder’s location on this device', async () => {
    const tabletDb = await tablet(async () => {
      const db = new GusDatabase(`gus-unit-import-${crypto.randomUUID()}`);
      await db.open();
      await ensureNotebook(db);
      return db;
    });
    const root = mkdtempSync(join(files, 'Old notes-'));
    mkdirSync(join(root, 'cards'));
    const notes: [string, string][] = [['soubise.txt', 'Soubise: onions sweated slowly'], ['cards/stock.txt', 'Brown stock']];
    const folderFiles = notes.map(([relative, text]) => {
      const path = join(root, ...relative.split('/'));
      writeFileSync(path, text);
      return { path, relative, size: Buffer.byteLength(text), modifiedMs: null };
    });
    const run = { id: crypto.randomUUID(), folder: 'Old notes', startedAt: '2026-12-15T09:00:00.000Z', total: folderFiles.length };
    await tablet(() => importFolder(tabletDb, run, folderFiles));
    const path = file('imported');
    await tablet(() => writePackage(tabletDb, path, APP));
    const data = await packageData(path);
    const text = JSON.stringify(data);
    expect(text).toContain('Old notes/cards/stock.txt');
    expect(text).not.toContain(basename(root));
    expect(text).not.toContain(JSON.stringify(root).slice(1, -1));
  });

  it('is refused as a backup, and a backup is refused as a package', async () => {
    const { tabletDb } = await handedToDesk();
    const pkg = file('as-backup');
    await tablet(() => writePackage(tabletDb, pkg, APP));
    const staging = await tablet(async () => {
      const s = new GusDatabase(`gus-unit-restore-${crypto.randomUUID()}`);
      await s.open();
      return s;
    });
    await expect(tablet(() => restoreBackupFile(staging, pkg))).rejects.toThrow(/transfer package, not a backup/);
    const backup = join(files, `backup-${crypto.randomUUID()}.zip`);
    await tablet(() => writeBackupFile(tabletDb, backup, APP));
    const empty = await desk(async () => {
      const db = new GusDatabase(`gus-unit-desk-${crypto.randomUUID()}`);
      await db.open();
      return db;
    });
    await expect(desk(() => receivePackage(empty, backup))).rejects.toMatchObject({ problem: 'not-a-package' });
  });
});

describe('changes-only packages', () => {
  it('carry only what the base lacks, with the media of new media records, and arrive exactly', async () => {
    const { tabletDb, deskDb, whole, ids } = await handedToDesk();
    // The desk works: a new capture with a photo, the disagreement settled by context, an uncertainty deleted, a capture deleted.
    const made = await desk(async () => {
      const photo = await addMedia(deskDb, syntheticImage(77), { restriction: 'personal' });
      const capture = await createCapture(deskDb, { body: 'Desk note', mediaRecordIds: [photo] });
      await resolveUncertainty(deskDb, ids.disagreement!, { kind: 'context', note: 'Ten at lunch, thirty for the banquet' }, (await deskDb.uncertainties.get(ids.disagreement!))!.dot);
      await deleteUncertainty(deskDb, ids.unclear!);
      await deleteCapture(deskDb, ids.card!);
      return { photo, capture };
    });
    const path = file('changes');
    const changes = await desk(() => writePackage(deskDb, path, { ...APP, base: whole.transfer.head }));
    expect(changes.kind).toBe('changes');
    expect(changes.transfer.base).toEqual(whole.transfer.head);
    // Only the records changed since the base: the evidence pieces of the disagreement aren't re-sent.
    const data = await packageData(path);
    const sentIds = Object.values(data.tables).flat().map((r) => (r as RecordBase).id);
    expect(sentIds).toEqual(expect.arrayContaining([made.photo, made.capture, ids.disagreement, ids.unclear, ids.card]));
    expect(sentIds).not.toContain(ids.ea);
    expect(sentIds).not.toContain(ids.formulation);
    expect(changes.media.map((m) => m.hash)).toHaveLength(1);

    const before = await tablet(() => notebookVector(tabletDb));
    const receipt = await tablet(() => receivePackage(tabletDb, path));
    expect(receipt.kind).toBe('apply');
    expect(await tablet(() => notebookVector(tabletDb))).toEqual(changes.transfer.head);
    expect(changes.transfer.head).not.toEqual(before);
    expect(await tablet(() => records(tabletDb))).toEqual(await desk(() => records(deskDb)));
    expect(await tablet(() => checkIntegrity(tabletDb, { deep: true }))).toEqual([]);
    expect(await tablet(() => derivedCounts(tabletDb))).toEqual(await desk(() => derivedCounts(deskDb)));

    // The uncertainty's tombstone and the disagreement's resolution travelled; restriction unchanged.
    const [u, dis] = await tablet(async () => [await tabletDb.uncertainties.get(ids.unclear!), await tabletDb.uncertainties.get(ids.disagreement!)]);
    expect(u!.deletedAt).not.toBeNull();
    expect(dis).toMatchObject({ status: 'resolved', resolution: { kind: 'context' }, evidenceIds: [ids.ea!, ids.eb!].sort(), restriction: 'workplace' });

    // The same package again is recognised; the earlier complete one is older; nothing changes.
    const after = await tablet(() => records(tabletDb));
    await expect(tablet(() => receivePackage(tabletDb, path))).rejects.toMatchObject({ problem: 'duplicate' });
    await expect(tablet(() => receivePackage(tabletDb, file('missing')))).rejects.toThrow();
    expect(await tablet(() => records(tabletDb))).toEqual(after);
  });

  it('refuses a package whose base this notebook lacks, and an older one, changing nothing', async () => {
    const { tabletDb, deskDb } = await handedToDesk();
    // Bring both level first.
    const level = file('level');
    await desk(() => writePackage(deskDb, level, APP));
    await tablet(() => receivePackage(tabletDb, level).catch((e: unknown) => (e instanceof TransferError && e.problem === 'duplicate' ? null : Promise.reject(e))));
    const base = await tablet(() => notebookVector(tabletDb));

    // The desk makes X and packages it (never delivered), then Y, packaged on X's head.
    await desk(() => createCapture(deskDb, { body: 'Change X' }));
    const xPath = file('x');
    const x = await desk(() => writePackage(deskDb, xPath, { ...APP, base }));
    await desk(() => createCapture(deskDb, { body: 'Change Y' }));
    const yPath = file('y');
    await desk(() => writePackage(deskDb, yPath, { ...APP, base: x.transfer.head }));

    const before = await tablet(() => records(tabletDb));
    await expect(tablet(() => receivePackage(tabletDb, yPath))).rejects.toMatchObject({ problem: 'needs-complete' });
    expect(await tablet(() => records(tabletDb))).toEqual(before);
    // X then Y: both apply in turn; X again is older than the tablet now.
    expect((await tablet(() => receivePackage(tabletDb, xPath))).kind).toBe('apply');
    expect((await tablet(() => receivePackage(tabletDb, yPath))).kind).toBe('apply');
    const now = await tablet(() => records(tabletDb));
    await expect(tablet(() => receivePackage(tabletDb, xPath))).rejects.toMatchObject({ problem: 'stale' });
    expect(await tablet(() => records(tabletDb))).toEqual(now);
    expect(now).toEqual(await desk(() => records(deskDb)));
  });

  it('refuses damaged, truncated and foreign packages, changing nothing, and keeps a second writer’s changes beside the notebook', async () => {
    const { tabletDb, deskDb } = await handedToDesk();
    const level = file('level2');
    await desk(() => writePackage(deskDb, level, APP));
    await tablet(() => receivePackage(tabletDb, level).catch((e: unknown) => (e instanceof TransferError && e.problem === 'duplicate' ? null : Promise.reject(e))));
    const base = await tablet(() => notebookVector(tabletDb));
    await desk(() => createCapture(deskDb, { body: 'Will be damaged in transit' }));
    const good = file('good');
    await desk(() => writePackage(deskDb, good, { ...APP, base }));
    const before = await tablet(() => records(tabletDb));

    const bytes = readFileSync(good);
    const damaged = file('damaged');
    const flipped = Buffer.from(bytes);
    // Damage the records themselves (the middle of data.json, found from the zip's central directory).
    flipped[middleOf(flipped, 'data.json')]! ^= 0xff;
    writeFileSync(damaged, flipped);
    await expect(tablet(() => receivePackage(tabletDb, damaged))).rejects.toMatchObject({ problem: 'damaged' });
    const truncated = file('truncated');
    writeFileSync(truncated, bytes.subarray(0, Math.floor(bytes.length * 0.7)));
    await expect(tablet(() => receivePackage(tabletDb, truncated))).rejects.toMatchObject({ problem: 'damaged' });

    // A package from another notebook altogether.
    const other = await tablet(async () => {
      const db = new GusDatabase(`gus-unit-other-${crypto.randomUUID()}`);
      await db.open();
      await ensureNotebook(db);
      await createCapture(db, { body: 'Another notebook' });
      const path = file('other');
      await writePackage(db, path, APP);
      return path;
    });
    await expect(tablet(() => receivePackage(tabletDb, other))).rejects.toMatchObject({ problem: 'other-notebook' });

    // The tablet edits too, so both have changes the other hasn't seen: two writers. The notebook stays
    // as it is here; the desk's new capture is kept beside it, as the other branch's, to reconcile (checkpoint 3).
    const resend = file('resend');
    copyFileSync(good, resend);
    await tablet(() => createCapture(tabletDb, { body: 'Made on the tablet meanwhile' }));
    const mid = await tablet(() => records(tabletDb));
    const received = await tablet(() => receivePackage(tabletDb, resend));
    expect(received.kind).toBe('diverged');
    const after = await tablet(() => records(tabletDb));
    for (const name of RECORD_TABLES) if (name !== 'branchRecords') expect(after[name], name).toEqual(mid[name]);
    const keptHere = (after.branchRecords as BranchRecord[]).filter((b) => b.state === 'outstanding');
    expect(keptHere.map((b) => (b.version as { body?: string }).body)).toContain('Will be damaged in transit');
    expect(mid.captures!.length).toBe(before.captures!.length + 1);
  });

  it('detects the same record changed on both sides as two writers, and keeps both versions without applying either', async () => {
    const { tabletDb, deskDb, ids } = await handedToDesk();
    // Both edit the same capture: concurrent vectors on one record.
    await tablet(() => updateRecord(tabletDb, 'captures', ids.page!, { title: 'Tablet title' } as never));
    await desk(() => updateRecord(deskDb, 'captures', ids.page!, { title: 'Desk title' } as never));
    const path = file('both');
    await desk(() => writePackage(deskDb, path, APP));
    const before = await tablet(() => records(tabletDb));
    expect((await tablet(() => receivePackage(tabletDb, path))).kind).toBe('diverged');
    const after = await tablet(() => records(tabletDb));
    for (const name of RECORD_TABLES) if (name !== 'branchRecords') expect(after[name], name).toEqual(before[name]);
    const page = (after.branchRecords as BranchRecord[]).filter((b) => b.recordKey === `captures:${ids.page}` && b.state === 'outstanding');
    expect(page.map((b) => (b.version as { title?: string }).title)).toEqual(['Desk title']);
    expect(await tablet(() => checkIntegrity(tabletDb))).toEqual([]);
  });
});
