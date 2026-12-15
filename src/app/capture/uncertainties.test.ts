/**
 * Uncertainty and disagreeing evidence (F3-C; GUS §43–44, D176): recorded by
 * hand, shown together, resolved deliberately, never worked out
 * automatically, and never at the cost of the originals. Synthetic data only.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { restoreBackupFile, writeBackupFile } from '../../data/backup/fileBackup';
import { createCapture, deleteCapture, setCaptureRestriction, undoCaptureChange } from '../../data/captures';
import { otherEvidenceFor, uncertaintiesFor } from '../../data/captureViews';
import { beginDraft } from '../../data/drafts';
import { checkIntegrity } from '../../data/integrity';
import { GusDatabase } from '../../data/schema';
import { emptyDatabase } from '../../data/testing';
import {
  deleteUncertainty,
  editUncertaintyNote,
  recordUncertainty,
  reopenUncertainty,
  resolveUncertainty,
  UncertaintyError,
} from '../../data/uncertainties';
import type { FormulationContent } from '../../domain/culinary/types';
import { adoptDraft } from '../formulations/adopt';
import { recordOutcome, useAsEvidence } from './interpret';

const opened: GusDatabase[] = [];
const dir = mkdtempSync(join(tmpdir(), 'gus-uncertain-'));
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The scaling fixture (synthetic): Dill oil has an adopted revision. */
async function withRecipes() {
  const db = new GusDatabase(`gus-uncertain-${crypto.randomUUID()}`);
  opened.push(db);
  await db.open();
  await restoreBackupFile(db, join(__dirname, '..', '..', '..', 'tests', 'fixtures', 'notebooks', 'scaling.zip'), { newEpoch: true });
  const p = (await db.preparations.toArray()).find((x) => x.name === 'Dill oil')!;
  const f = (await db.formulations.where('preparationId').equals(p.id).toArray())[0]!;
  const r = (await db.formulationRevisions.get(f.adoptedRevisionId!))!;
  return { db, preparationId: p.id, formulationId: f.id, revisionId: r.id, lineId: r.content.groups[0]!.lines[0]!.id };
}

/** Two captures kept as evidence for the same line, saying different things. */
async function twoThatDisagree() {
  const fx = await withRecipes();
  const a = await createCapture(fx.db, { body: 'Blanch the dill 10 s' });
  const b = await createCapture(fx.db, { body: 'Blanch the dill 30 s' });
  const ea = await useAsEvidence(fx.db, a, { formulationId: fx.formulationId, elementId: fx.lineId, part: null });
  const eb = await useAsEvidence(fx.db, b, { formulationId: fx.formulationId, elementId: fx.lineId, part: 'chef’s card' });
  return { ...fx, a, b, ea, eb };
}

const dotOf = async (db: GusDatabase, id: string) => (await db.uncertainties.get(id))!.dot;

describe('recording an uncertainty by hand', () => {
  it('about a capture: optional, open, at least as restricted as the capture, and the capture stays as it was', async () => {
    const { db } = await withRecipes();
    const capture = await createCapture(db, { body: 'Salt 1? 7? g per litre' });
    await setCaptureRestriction(db, capture, 'workplace', null);
    const before = await db.captures.get(capture);
    const id = await recordUncertainty(db, { kind: 'unclear-handwriting', about: { kind: 'capture', id: capture }, note: '1 or 7?' });
    expect(await db.uncertainties.get(id)).toMatchObject({ kind: 'unclear-handwriting', status: 'open', note: '1 or 7?', restriction: 'workplace', resolution: null, evidenceIds: [] });
    expect(await db.captures.get(capture)).toEqual(before);
    const views = await uncertaintiesFor(db, { kind: 'capture', id: capture });
    expect(views.map((v) => v.kind)).toEqual(['unclear-handwriting']);
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('about a line of an exact version: kept against that version when the recipe changes', async () => {
    const { db, formulationId, revisionId, lineId } = await withRecipes();
    const id = await recordUncertainty(db, { kind: 'ambiguous-unit', about: { kind: 'formulation', id: formulationId, revisionId, elementId: lineId }, note: 'tbsp or tsp?' });
    await adoptChanged(db, formulationId, revisionId, (c) => {
      c.groups[0]!.lines[0]!.written = 'Changed line';
      return c;
    });
    const [view] = await uncertaintiesFor(db, { kind: 'formulation', id: formulationId });
    expect(view).toMatchObject({ id, revisionNumber: 1, now: { state: 'element-changed' } });
    expect((await db.uncertainties.get(id))!.about).toEqual({ kind: 'formulation', id: formulationId, revisionId, elementId: lineId });
  });

  it('never twice: the same open one is the same one', async () => {
    const { db } = await withRecipes();
    const capture = await createCapture(db, { body: 'Yield?' });
    const one = await recordUncertainty(db, { kind: 'unknown-yield', about: { kind: 'capture', id: capture } });
    expect(await recordUncertainty(db, { kind: 'unknown-yield', about: { kind: 'capture', id: capture } })).toBe(one);
    expect(await db.uncertainties.count()).toBe(1);
  });

  it('refuses what it can’t be about, and evidence on anything but a disagreement', async () => {
    const { db, formulationId, revisionId, ea } = await twoThatDisagree();
    await expect(recordUncertainty(db, { kind: 'other', about: { kind: 'formulation', id: formulationId, revisionId, elementId: 'nope' } })).rejects.toBeInstanceOf(UncertaintyError);
    await expect(recordUncertainty(db, { kind: 'other', about: { kind: 'capture', id: 'nope' } })).rejects.toBeInstanceOf(UncertaintyError);
    await expect(recordUncertainty(db, { kind: 'other', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea] })).rejects.toBeInstanceOf(UncertaintyError);
  });
});

describe('evidence that disagrees', () => {
  it('joins two pieces for one recipe, shown together in the order captured, with neither taken as right', async () => {
    const { db, formulationId, preparationId, a, b, ea, eb } = await twoThatDisagree();
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [eb, ea], note: '10 s or 30 s' });
    for (const ref of [{ kind: 'capture' as const, id: a }, { kind: 'capture' as const, id: b }, { kind: 'formulation' as const, id: formulationId }, { kind: 'preparation' as const, id: preparationId }]) {
      const views = await uncertaintiesFor(db, ref);
      expect(views.map((v) => v.id)).toEqual([id]);
      expect(views[0]!.pieces.map((p) => p.captureId)).toEqual([a, b]);
      expect(views[0]!.pieces.map((p) => p.part)).toEqual([null, 'chef’s card']);
      expect(views[0]!.status).toBe('open');
    }
    // The evidence itself is untouched: both still pending, nothing chosen.
    expect((await db.associations.get(ea))!.outcome).toBe('pending');
    expect((await db.associations.get(eb))!.outcome).toBe('pending');
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('offers the other evidence for the same recipe to disagree with', async () => {
    const { db, b, ea } = await twoThatDisagree();
    expect((await otherEvidenceFor(db, ea)).map((p) => p.captureId)).toEqual([b]);
  });

  it('refuses one piece, or pieces for different recipes', async () => {
    const { db, formulationId, ea } = await twoThatDisagree();
    await expect(recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, ea] })).rejects.toThrow('at least two');
    const other = (await db.formulations.filter((f) => f.id !== formulationId && Boolean(f.adoptedRevisionId)).first())!;
    const c = await createCapture(db, { body: 'Another recipe' });
    const ec = await useAsEvidence(db, c, { formulationId: other.id, elementId: null, part: null });
    await expect(recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, ec] })).rejects.toThrow('same recipe');
  });

  it('resolved by context: both hold, the contexts are recorded, and the originals and their provenance stay', async () => {
    const { db, formulationId, a, b, ea, eb } = await twoThatDisagree();
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb] });
    const before = { a: await db.captures.get(a), b: await db.captures.get(b), ea: await db.associations.get(ea), eb: await db.associations.get(eb) };
    await expect(resolveUncertainty(db, id, { kind: 'context' }, await dotOf(db, id))).rejects.toThrow('context');
    await resolveUncertainty(db, id, { kind: 'context', note: '10 s for the oil, 30 s for the purée' }, await dotOf(db, id));
    expect(await db.uncertainties.get(id)).toMatchObject({ status: 'resolved', resolution: { kind: 'context', note: '10 s for the oil, 30 s for the purée' } });
    expect({ a: await db.captures.get(a), b: await db.captures.get(b), ea: await db.associations.get(ea), eb: await db.associations.get(eb) }).toEqual(before);
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('reopening keeps the earlier resolution; a stale resolve, edit or reopen is refused', async () => {
    const { db, formulationId, ea, eb } = await twoThatDisagree();
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb] });
    const shown = await dotOf(db, id);
    await resolveUncertainty(db, id, { kind: 'corrected', note: '10 s, tested' }, shown);
    // Another screen still showing it open tries to resolve it differently: refused.
    await expect(resolveUncertainty(db, id, { kind: 'confirmed' }, shown)).rejects.toThrow('changed since');
    await expect(editUncertaintyNote(db, id, 'x', shown)).rejects.toThrow('changed since');
    await reopenUncertainty(db, id, await dotOf(db, id));
    expect(await db.uncertainties.get(id)).toMatchObject({ status: 'open', resolution: null, earlierResolutions: [{ kind: 'corrected', note: '10 s, tested' }] });
    await expect(reopenUncertainty(db, id, shown)).rejects.toThrow('changed since');
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('a correction worked into a new version keeps both pieces and the version each was kept against', async () => {
    const { db, formulationId, revisionId, ea, eb } = await twoThatDisagree();
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb] });
    await recordOutcome(db, ea, 'worked-in');
    await recordOutcome(db, eb, 'set-aside');
    await adoptChanged(db, formulationId, revisionId, (c) => {
      c.groups[0]!.lines[0]!.written = 'Blanch 10 s';
      return c;
    });
    await resolveUncertainty(db, id, { kind: 'corrected', note: 'Tested: 10 s' }, await dotOf(db, id));
    const [view] = await uncertaintiesFor(db, { kind: 'formulation', id: formulationId });
    expect(view!.pieces.map((p) => [p.revisionNumber, p.outcome, p.now?.state])).toEqual([
      [1, 'worked-in', 'element-changed'],
      [1, 'set-aside', 'element-changed'],
    ]);
    expect(await checkIntegrity(db)).toEqual([]);
  });
});

describe('restriction, deletion and backup', () => {
  it('a disagreement is as restricted as its strictest capture, and tightens with it, never loosens', async () => {
    const { db, formulationId, b, ea, eb } = await twoThatDisagree();
    await db.formulations.update(formulationId, { restriction: 'personal' });
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb] });
    expect((await db.uncertainties.get(id))!.restriction).toBe('unknown');
    await setCaptureRestriction(db, b, 'workplace', null);
    expect((await db.uncertainties.get(id))!.restriction).toBe('workplace');
    expect((await uncertaintiesFor(db, { kind: 'formulation', id: formulationId }))[0]!.restriction).toBe('workplace');
  });

  it('deleting a capture takes what was noted about it, keeps the disagreement, and Undo brings it all back', async () => {
    const { db, formulationId, a, ea, eb } = await twoThatDisagree();
    const about = await recordUncertainty(db, { kind: 'inferred-ingredient', about: { kind: 'capture', id: a }, note: 'Is that dill?' });
    const conflict = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb] });
    const undo = await deleteCapture(db, a);
    expect((await db.uncertainties.get(about))!.deletedAt).not.toBeNull();
    const [view] = await uncertaintiesFor(db, { kind: 'formulation', id: formulationId });
    expect(view!.id).toBe(conflict);
    expect(view!.pieces.map((p) => p.label)).toContain('Deleted evidence');
    expect(await checkIntegrity(db)).toEqual([]);
    await undoCaptureChange(db, undo);
    expect((await db.uncertainties.get(about))!.deletedAt).toBeNull();
    expect((await uncertaintiesFor(db, { kind: 'formulation', id: formulationId }))[0]!.pieces.every((p) => p.captureId)).toBe(true);
  });

  it('deleting one is a tombstone that Undo brings back', async () => {
    const { db } = await withRecipes();
    const capture = await createCapture(db, { body: 'Keeps how long?' });
    const id = await recordUncertainty(db, { kind: 'unknown-storage', about: { kind: 'capture', id: capture } });
    const undo = await deleteUncertainty(db, id);
    expect(await uncertaintiesFor(db, { kind: 'capture', id: capture })).toEqual([]);
    await undoCaptureChange(db, undo);
    expect((await uncertaintiesFor(db, { kind: 'capture', id: capture })).map((v) => v.id)).toEqual([id]);
  });

  it('round-trips through a backup, resolved and earlier resolutions included', async () => {
    const { db, formulationId, a, ea, eb } = await twoThatDisagree();
    await recordUncertainty(db, { kind: 'missing-quantity', about: { kind: 'capture', id: a } });
    const id = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulationId }, evidenceIds: [ea, eb], note: 'which?' });
    await resolveUncertainty(db, id, { kind: 'separate', note: 'Two recipes' }, await dotOf(db, id));
    await reopenUncertainty(db, id, await dotOf(db, id));
    await resolveUncertainty(db, id, { kind: 'confirmed' }, await dotOf(db, id));
    const path = join(dir, `${crypto.randomUUID()}.zip`);
    await writeBackupFile(db, path, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackupFile(target, path, { newEpoch: true });
    const strip = (rows: { epoch?: string }[]) => rows.map(({ epoch: _e, ...r }) => r);
    expect(strip(await target.uncertainties.toArray())).toEqual(strip(await db.uncertainties.toArray()));
    expect(await checkIntegrity(target)).toEqual([]);
  });
});

/** Adopts a new version made from the current one by `change`. */
async function adoptChanged(db: GusDatabase, formulationId: string, revisionId: string, change: (c: FormulationContent) => FormulationContent) {
  const r = (await db.formulationRevisions.get(revisionId))!;
  await beginDraft(db, formulationId, revisionId, change(structuredClone(r.content)), r.yield);
  return adoptDraft(db, formulationId, { kind: 'revision', note: '' });
}
