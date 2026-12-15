/**
 * Captures and links through the data layer (F3.1): keeping, editing,
 * restriction (only ever tightened automatically), links found from either
 * end, evidence against an exact revision that never changes it, deletion
 * and Undo, search, integrity, garbage collection and the backup round trip.
 * Synthetic data only.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { writeBackupFile, restoreBackupFile } from './backup/fileBackup';
import {
  addCaptureMedia,
  capturesWithStatus,
  createCapture,
  deleteCapture,
  editCapture,
  link,
  linksFrom,
  linksTo,
  removeCaptureMedia,
  setCaptureRestriction,
  setCaptureStatus,
  setEvidenceOutcome,
  undoCaptureChange,
  unlink,
} from './captures';
import { checkIntegrity } from './integrity';
import { addMedia, unreferencedBlobs } from './mediaStore';
import { fixMediaV11, upgradeRows } from './rowFixes';
import { GusDatabase, SCHEMA_VERSION } from './schema';
import { searchNotebook } from './search';
import { emptyDatabase, freshDatabase, syntheticImage } from './testing';

const opened: GusDatabase[] = [];
const dir = mkdtempSync(join(tmpdir(), 'gus-captures-'));
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function fresh() {
  const db = await freshDatabase();
  opened.push(db);
  return db;
}

/** The scaling fixture (synthetic): recipes with adopted revisions to attach evidence to. */
async function withRecipes() {
  const db = new GusDatabase(`gus-staging-captures-${crypto.randomUUID()}`);
  opened.push(db);
  await db.open();
  await restoreBackupFile(db, join(__dirname, '..', '..', 'tests', 'fixtures', 'notebooks', 'scaling.zip'), { newEpoch: true });
  const p = (await db.preparations.toArray()).find((x) => x.name === 'Dill oil')!;
  const f = (await db.formulations.where('preparationId').equals(p.id).toArray())[0]!;
  const r = (await db.formulationRevisions.get(f.adoptedRevisionId!))!;
  return { db, preparationId: p.id, formulationId: f.id, revisionId: r.id, lineId: r.content.groups[0]!.lines[0]!.id };
}

const assertion = { assertedBy: 'device test', at: '2026-12-15T09:00:00.000Z' };

describe('keeping captures', () => {
  it('keeps typed words with no title, kind or owner, open and unknown', async () => {
    const db = await fresh();
    const id = await createCapture(db, { body: 'Rest the lamb 12 min before carving' });
    const c = (await db.captures.get(id))!;
    expect(c).toMatchObject({ title: '', body: 'Rest the lamb 12 min before carving', status: 'open', restriction: 'unknown', origin: 'capture', mediaRecordIds: [] });
    expect(c.capturedAt).not.toBeNull();
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('refuses an empty capture and an edit that would empty one', async () => {
    const db = await fresh();
    await expect(createCapture(db, { body: '  \n' })).rejects.toThrow('nothing to keep');
    const id = await createCapture(db, { body: 'mise' });
    await expect(editCapture(db, id, { body: '' })).rejects.toThrow('can’t be left empty');
    await editCapture(db, id, { title: 'Mise list', body: 'shallots, chives' });
    expect((await db.captures.get(id))!).toMatchObject({ title: 'Mise list', body: 'shallots, chives' });
  });

  it('keeps photos as originals with their provenance, tightened to the capture', async () => {
    const db = await fresh();
    const photo = await addMedia(db, syntheticImage(1, 2048), { restriction: 'personal', origin: 'camera', capturedAt: '2026-12-15T08:00:00.000Z' });
    const id = await createCapture(db, { mediaRecordIds: [photo], description: 'Board by the pass' });
    const media = (await db.mediaRecords.get(photo))!;
    expect(media).toMatchObject({ original: true, origin: 'camera', capturedAt: '2026-12-15T08:00:00.000Z', derivatives: [], restriction: 'unknown' });
    const second = await addMedia(db, syntheticImage(2, 1024), { origin: 'file', filename: 'notes.png', restriction: 'personal' });
    await addCaptureMedia(db, id, [second]);
    expect((await db.mediaRecords.get(second))!.restriction).toBe('unknown');
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('a capture with no known date is kept as unknown (imports)', async () => {
    const db = await fresh();
    const id = await createCapture(db, { body: 'old note', capturedAt: null, imported: { runId: 'run-1', sourcePath: 'notes/old.txt', fileModifiedAt: '2019-03-02T10:00:00.000Z' } });
    expect((await db.captures.get(id))!).toMatchObject({ capturedAt: null, origin: 'import', importRunId: 'run-1', sourcePath: 'notes/old.txt', fileModifiedAt: '2019-03-02T10:00:00.000Z' });
  });

  it('lists open captures newest first, and set-aside ones apart', async () => {
    const db = await fresh();
    const a = await createCapture(db, { body: 'first', capturedAt: '2026-12-14T10:00:00.000Z' });
    const b = await createCapture(db, { body: 'second', capturedAt: '2026-12-15T10:00:00.000Z' });
    const c = await createCapture(db, { body: 'undated', capturedAt: null });
    expect((await capturesWithStatus(db, 'open')).map((x) => x.id)).toEqual([b, a, c]);
    await setCaptureStatus(db, a, 'set-aside');
    expect((await capturesWithStatus(db, 'open')).map((x) => x.id)).toEqual([b, c]);
    expect((await capturesWithStatus(db, 'set-aside')).map((x) => x.id)).toEqual([a]);
  });
});

describe('restriction', () => {
  it('tightens without a reason, loosens only with the chef’s recorded choice, and tightens the media with it', async () => {
    const db = await fresh();
    const photo = await addMedia(db, syntheticImage(3, 512), { origin: 'camera' });
    const id = await createCapture(db, { mediaRecordIds: [photo] });
    await setCaptureRestriction(db, id, 'workplace', null);
    expect((await db.mediaRecords.get(photo))!.restriction).toBe('workplace');
    await expect(setCaptureRestriction(db, id, 'personal', null)).rejects.toThrow('recorded choice');
    await setCaptureRestriction(db, id, 'personal', assertion);
    expect((await db.captures.get(id))!).toMatchObject({ restriction: 'personal', restrictionAssertion: assertion });
    // The photo is never loosened by the capture.
    expect((await db.mediaRecords.get(photo))!.restriction).toBe('workplace');
    expect(await checkIntegrity(db)).toEqual([]);
  });
});

describe('links and evidence', () => {
  it('links the record the chef was on, found from either end, and removable', async () => {
    const { db, preparationId } = await withRecipes();
    const id = await createCapture(db, { body: 'more dill next time', context: { kind: 'preparation', id: preparationId } });
    const [about] = await linksFrom(db, { kind: 'capture', id });
    expect(about).toMatchObject({ role: 'about', createdBy: 'capture-context', status: 'direct', outcome: null, toKey: `preparation:${preparationId}` });
    expect((await linksTo(db, { kind: 'preparation', id: preparationId })).map((a) => a.id)).toEqual([about!.id]);
    await unlink(db, about!.id);
    expect(await linksTo(db, { kind: 'preparation', id: preparationId })).toEqual([]);
    expect((await db.captures.get(id))!.deletedAt).toBeNull();
  });

  it('keeps evidence against an exact revision and line, pending, without changing the recipe', async () => {
    const { db, formulationId, revisionId, lineId } = await withRecipes();
    const before = JSON.stringify(await db.formulationRevisions.toArray()) + JSON.stringify(await db.formulations.toArray());
    const id = await createCapture(db, { body: '250g dill gave a greener oil' });
    await expect(link(db, { kind: 'capture', id }, { kind: 'formulation', id: formulationId }, { role: 'evidence' })).rejects.toThrow('exact version');
    const ev = await link(db, { kind: 'capture', id }, { kind: 'formulation', id: formulationId, revisionId, elementId: lineId }, { role: 'evidence', part: 'the second line' });
    expect(await link(db, { kind: 'capture', id }, { kind: 'formulation', id: formulationId, revisionId, elementId: lineId }, { role: 'evidence', part: 'the second line' })).toBe(ev);
    expect((await db.associations.get(ev))!).toMatchObject({ outcome: 'pending', part: 'the second line', to: { revisionId, elementId: lineId } });
    await setEvidenceOutcome(db, ev, 'set-aside');
    expect((await db.associations.get(ev))!.outcome).toBe('set-aside');
    expect(JSON.stringify(await db.formulationRevisions.toArray()) + JSON.stringify(await db.formulations.toArray())).toBe(before);
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('one source can be evidence for several recipes, each pointing back to its part', async () => {
    const { db, formulationId, revisionId } = await withRecipes();
    const stock = (await db.preparations.toArray()).find((x) => x.name === 'Chicken stock')!;
    const stockF = (await db.formulations.where('preparationId').equals(stock.id).toArray())[0]!;
    const page = await createCapture(db, { description: 'Notebook page: dill oil and stock' });
    await link(db, { kind: 'capture', id: page }, { kind: 'formulation', id: formulationId, revisionId, elementId: null }, { role: 'evidence', part: 'top half' });
    await link(db, { kind: 'capture', id: page }, { kind: 'formulation', id: stockF.id, revisionId: stockF.adoptedRevisionId!, elementId: null }, { role: 'evidence', part: 'bottom half' });
    const from = await linksFrom(db, { kind: 'capture', id: page });
    expect(from.map((a) => a.part).sort()).toEqual(['bottom half', 'top half']);
  });

  it('evidence survives the recipe’s deletion, still pointing at its revision', async () => {
    const { db, formulationId, revisionId } = await withRecipes();
    const id = await createCapture(db, { body: 'tasting note' });
    const ev = await link(db, { kind: 'capture', id }, { kind: 'formulation', id: formulationId, revisionId, elementId: null }, { role: 'evidence' });
    const { deleteRecord } = await import('./deletion');
    const formulation = (await db.formulations.get(formulationId))!;
    await deleteRecord(db, 'preparations', formulation.preparationId).catch(() => undefined);
    expect((await db.associations.get(ev))!.deletedAt).toBeNull();
    expect((await db.formulationRevisions.get(revisionId))).toBeDefined();
    expect(await checkIntegrity(db)).toEqual([]);
  });
});

describe('deletion and undo', () => {
  it('deletes a capture with its links and media as one change, and Undo brings back exactly those', async () => {
    const { db, preparationId } = await withRecipes();
    const photo = await addMedia(db, syntheticImage(4, 700), { origin: 'camera' });
    const id = await createCapture(db, { mediaRecordIds: [photo], context: { kind: 'preparation', id: preparationId } });
    const undo = await deleteCapture(db, id);
    expect(undo.rows.map((r) => r.table).sort()).toEqual(['associations', 'captures', 'mediaRecords']);
    expect(await linksTo(db, { kind: 'preparation', id: preparationId })).toEqual([]);
    expect(await capturesWithStatus(db, 'open')).toEqual([]);
    // The photo's bytes are still referenced by its (deleted) record: not collected.
    expect(await unreferencedBlobs(db)).toEqual([]);
    await undoCaptureChange(db, undo);
    expect((await capturesWithStatus(db, 'open')).map((c) => c.id)).toEqual([id]);
    expect(await linksTo(db, { kind: 'preparation', id: preparationId })).toHaveLength(1);
    expect((await db.mediaRecords.get(photo))!.deletedAt).toBeNull();
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('removes one photo from a capture, never the last thing in it, and Undo puts it back in place', async () => {
    const db = await fresh();
    const a = await addMedia(db, syntheticImage(5, 300), { origin: 'camera' });
    const b = await addMedia(db, syntheticImage(6, 300), { origin: 'camera' });
    const id = await createCapture(db, { mediaRecordIds: [a, b] });
    const undo = await removeCaptureMedia(db, id, a);
    expect((await db.captures.get(id))!.mediaRecordIds).toEqual([b]);
    await expect(removeCaptureMedia(db, id, b)).rejects.toThrow('empty');
    await undoCaptureChange(db, undo);
    expect((await db.captures.get(id))!.mediaRecordIds).toEqual([a, b]);
    expect((await db.mediaRecords.get(a))!.deletedAt).toBeNull();
  });
});

describe('search', () => {
  it('finds captures by title, description and what was written, never by anything else', async () => {
    const db = await fresh();
    const id = await createCapture(db, { title: 'Pass board', body: 'beurre noisette with capers', description: 'photo of the whiteboard' });
    const all = async (q: string) => {
      const view = await searchNotebook(db, q, { archived: false, kitchenId: null });
      return view ? [...view.best, ...view.groups.flatMap((g) => g.results)] : [];
    };
    const found = async (q: string) => (await all(q)).filter((r) => r.kind === 'capture').map((r) => r.recordId);
    expect(await found('noisette')).toEqual([id]);
    expect(await found('whiteboard')).toEqual([id]);
    expect(await found('pass board')).toEqual([id]);
    const result = (await all('capers'))[0]!;
    expect(result.href).toBe(`/inbox/${id}`);
    await deleteCapture(db, id);
    expect(await found('noisette')).toEqual([]);
  });
});

describe('integrity', () => {
  it('reports a capture with a missing photo, a looser photo, and broken links', async () => {
    const db = await fresh();
    const photo = await addMedia(db, syntheticImage(7, 256), { origin: 'camera', restriction: 'workplace' });
    const id = await createCapture(db, { mediaRecordIds: [photo] });
    await setCaptureRestriction(db, id, 'workplace', null);
    await db.mediaRecords.update(photo, { restriction: 'personal' });
    const bad = await createCapture(db, { body: 'x' });
    await db.captures.update(bad, { mediaRecordIds: ['nope'] });
    const a = await link(db, { kind: 'capture', id }, { kind: 'dish', id: 'missing' }, { role: 'related' });
    await db.associations.update(a, { outcome: 'pending' });
    const problems = (await checkIntegrity(db)).map((p) => `${p.table}: ${p.problem}`);
    expect(problems).toEqual(
      expect.arrayContaining([
        `captures: media record ${photo} is less restricted than the capture`,
        'captures: media record nope is missing',
        'associations: to: dish missing is missing',
        'associations: only evidence has an outcome',
      ]),
    );
  });
});

describe('upgrades and backups', () => {
  it('media kept before schema 11 say their origin is unknown, with no date or file name', () => {
    expect(fixMediaV11({ blobHash: 'h' })).toEqual({ blobHash: 'h', origin: 'unknown', filename: null, capturedAt: null, derivatives: [] });
    expect(upgradeRows('mediaRecords', [{ origin: 'camera', filename: 'a.jpg', capturedAt: 'x', derivatives: [] }], 10)).toEqual([{ origin: 'camera', filename: 'a.jpg', capturedAt: 'x', derivatives: [] }]);
  });

  it('a schema 10 notebook upgrades: its media gain an unknown origin, nothing else changes', async () => {
    const name = `gus-unit-v10-${crypto.randomUUID()}`;
    const old = new GusDatabase(name, { maxVersion: 10 });
    await old.open();
    const { ensureNotebook } = await import('./records');
    await ensureNotebook(old);
    const id = await addMedia(old, syntheticImage(9, 400), { restriction: 'personal' });
    const { origin: _o, filename: _f, capturedAt: _c, derivatives: _d, ...asBefore } = (await old.mediaRecords.get(id))!;
    await old.mediaRecords.put(asBefore as never);
    old.close();
    const db = new GusDatabase(name);
    opened.push(db);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect((await db.mediaRecords.get(id))!).toEqual({ ...asBefore, origin: 'unknown', filename: null, capturedAt: null, derivatives: [] });
    expect(await db.captures.count()).toBe(0);
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('round-trips captures, links, evidence and media provenance through a backup', async () => {
    const { db, formulationId, revisionId, preparationId } = await withRecipes();
    const photo = await addMedia(db, syntheticImage(8, 900), { origin: 'camera', filename: null, capturedAt: '2026-12-15T07:00:00.000Z' });
    const id = await createCapture(db, { title: 'Dill', mediaRecordIds: [photo], context: { kind: 'preparation', id: preparationId } });
    await link(db, { kind: 'capture', id }, { kind: 'formulation', id: formulationId, revisionId, elementId: null }, { role: 'evidence', part: 'left page' });
    await setCaptureRestriction(db, id, 'workplace', null);
    const path = join(dir, `${crypto.randomUUID()}.zip`);
    await writeBackupFile(db, path, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackupFile(target, path, { newEpoch: true });
    const strip = (rows: { epoch?: string }[]) => rows.map(({ epoch: _e, ...r }) => r);
    expect(strip(await target.captures.toArray())).toEqual(strip(await db.captures.toArray()));
    expect(strip(await target.associations.toArray())).toEqual(strip(await db.associations.toArray()));
    expect((await target.mediaRecords.get(photo))!).toMatchObject({ origin: 'camera', capturedAt: '2026-12-15T07:00:00.000Z', restriction: 'workplace' });
    expect(await checkIntegrity(target)).toEqual([]);
  });
});
