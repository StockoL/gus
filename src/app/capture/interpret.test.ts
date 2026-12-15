/**
 * From a capture to a recipe (F3.4): evidence kept against the current
 * version, outcomes recorded, worked-in evidence tightening the recipe, a
 * new recipe never looser than its capture, and the capture leaving the
 * Inbox once nothing is pending. Synthetic data only.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackupFile } from '../../data/backup/fileBackup';
import { createCapture, link, linksFrom, setCaptureRestriction, setCaptureStatus, unlink } from '../../data/captures';
import { capturesLinkedTo, evidenceNow, workingFrom } from '../../data/captureViews';
import { beginDraft } from '../../data/drafts';
import type { FormulationContent } from '../../domain/culinary/types';
import { adoptDraft } from '../formulations/adopt';
import { checkIntegrity } from '../../data/integrity';
import { GusDatabase } from '../../data/schema';
import { classificationsFrom, InterpretError, newRecipeFromCapture, recordOutcome, recordOutcomeWithUndo, useAsEvidence } from './interpret';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});

/** The scaling fixture (synthetic): Dill oil has an adopted revision. */
async function withRecipes() {
  const db = new GusDatabase(`gus-interpret-${crypto.randomUUID()}`);
  opened.push(db);
  await db.open();
  await restoreBackupFile(db, join(__dirname, '..', '..', '..', 'tests', 'fixtures', 'notebooks', 'scaling.zip'), { newEpoch: true });
  const p = (await db.preparations.toArray()).find((x) => x.name === 'Dill oil')!;
  const f = (await db.formulations.where('preparationId').equals(p.id).toArray())[0]!;
  const r = (await db.formulationRevisions.get(f.adoptedRevisionId!))!;
  return { db, preparationId: p.id, formulationId: f.id, revisionId: r.id, lineId: r.content.groups[0]!.lines[0]!.id };
}

describe('using a capture as evidence', () => {
  it('keeps it against the current version and element, pending, with its part', async () => {
    const { db, formulationId, revisionId, lineId } = await withRecipes();
    const capture = await createCapture(db, { body: 'Blanch the dill 10 s, not 30' });
    const id = await useAsEvidence(db, capture, { formulationId, elementId: lineId, part: 'second paragraph' });
    const a = (await db.associations.get(id))!;
    expect(a).toMatchObject({ role: 'evidence', outcome: 'pending', part: 'second paragraph', to: { kind: 'formulation', id: formulationId, revisionId, elementId: lineId } });
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('refuses an element that is not in the current version', async () => {
    const { db, formulationId } = await withRecipes();
    const capture = await createCapture(db, { body: 'note' });
    await expect(useAsEvidence(db, capture, { formulationId, elementId: 'nope', part: null })).rejects.toBeInstanceOf(InterpretError);
  });
});

describe('recording what was done with it', () => {
  it('worked in tightens the recipe to the capture and organises the capture', async () => {
    const { db, formulationId } = await withRecipes();
    await db.formulations.update(formulationId, { restriction: 'personal' });
    const capture = await createCapture(db, { body: 'House method: 10 s' });
    await setCaptureRestriction(db, capture, 'workplace', null);
    const id = await useAsEvidence(db, capture, { formulationId, elementId: null, part: null });
    const result = await recordOutcome(db, id, 'worked-in');
    expect(result.tightenedTo).toBe('workplace');
    expect((await db.formulations.get(formulationId))!.restriction).toBe('workplace');
    expect((await db.captures.get(capture))!.status).toBe('organised');
    expect((await db.associations.get(id))!.outcome).toBe('worked-in');
  });

  it('kept separate changes nothing on the recipe; the capture stays open while evidence is pending', async () => {
    const { db, formulationId } = await withRecipes();
    await db.formulations.update(formulationId, { restriction: 'personal' });
    const capture = await createCapture(db, { body: 'Two ideas' });
    await setCaptureRestriction(db, capture, 'workplace', null);
    const first = await useAsEvidence(db, capture, { formulationId, elementId: null, part: 'first idea' });
    await useAsEvidence(db, capture, { formulationId, elementId: null, part: 'second idea' });
    const result = await recordOutcome(db, first, 'kept-separate');
    expect(result.tightenedTo).toBeNull();
    expect((await db.formulations.get(formulationId))!.restriction).toBe('personal');
    expect((await db.captures.get(capture))!.status).toBe('open');
  });
});

describe('a new recipe from a capture', () => {
  it('offers only classifications at least as strict as the capture', () => {
    expect(classificationsFrom('workplace')).toEqual(['workplace']);
    expect(classificationsFrom('unknown')).toEqual(['workplace', 'unknown']);
    expect(classificationsFrom('personal')).toEqual(['workplace', 'unknown', 'personal']);
  });

  it('makes a linked preparation with its part and organises the capture', async () => {
    const { db } = await withRecipes();
    const capture = await createCapture(db, { body: 'Pickled shallots: 1:1:1' });
    const made = await newRecipeFromCapture(db, capture, { name: 'Pickled shallots', classification: 'unknown', kitchenId: null, part: 'top of the page' });
    const links = await linksFrom(db, { kind: 'capture', id: capture });
    expect(links.some((l) => l.to.kind === 'preparation' && l.to.id === made.preparationId && l.part === 'top of the page')).toBe(true);
    expect((await db.captures.get(capture))!.status).toBe('organised');
    expect(await checkIntegrity(db)).toEqual([]);
  });

  it('refuses a recipe looser than the capture', async () => {
    const { db } = await withRecipes();
    const capture = await createCapture(db, { body: 'House sauce' });
    await expect(newRecipeFromCapture(db, capture, { name: 'House sauce', classification: 'personal', kitchenId: null, part: null })).rejects.toBeInstanceOf(InterpretError);
    expect(await db.preparations.filter((p) => p.name === 'House sauce').count()).toBe(0);
  });
});

/** Adopts a new version made from the current one by `change`. */
async function adoptChanged(db: GusDatabase, formulationId: string, revisionId: string, change: (c: FormulationContent) => FormulationContent) {
  const r = (await db.formulationRevisions.get(revisionId))!;
  await beginDraft(db, formulationId, revisionId, change(structuredClone(r.content)), r.yield);
  return adoptDraft(db, formulationId, { kind: 'revision', note: '' });
}

describe('evidence against the recipe now', () => {
  it('says when it is still the current version, then what became of its line', async () => {
    const { db, formulationId, revisionId, lineId } = await withRecipes();
    const capture = await createCapture(db, { body: 'More dill' });
    const id = await useAsEvidence(db, capture, { formulationId, elementId: lineId, part: null });
    const ref = { id: formulationId, revisionId, elementId: lineId };
    expect(await evidenceNow(db, ref)).toEqual({ state: 'current' });

    // A new version that leaves the line alone.
    await adoptChanged(db, formulationId, revisionId, (c) => ({ ...c, steps: c.steps.slice(1) }));
    expect((await evidenceNow(db, ref)).state).toBe('element-same');

    // One that rewrites it.
    const second = (await db.formulations.get(formulationId))!.adoptedRevisionId!;
    await adoptChanged(db, formulationId, second, (c) => ({ ...c, groups: c.groups.map((g) => ({ ...g, lines: g.lines.map((l) => (l.id === lineId ? { ...l, written: 'Dill, a big bunch' } : l)) })) }));
    expect(await evidenceNow(db, ref)).toMatchObject({ state: 'element-changed', now: 'Dill, a big bunch' });

    // One without it.
    const third = (await db.formulations.get(formulationId))!.adoptedRevisionId!;
    await adoptChanged(db, formulationId, third, (c) => ({ ...c, groups: c.groups.map((g) => ({ ...g, lines: g.lines.filter((l) => l.id !== lineId) })) }));
    expect((await evidenceNow(db, ref)).state).toBe('element-removed');

    // The evidence itself never moved, and the recipe's page says so.
    expect((await db.associations.get(id))!.to).toMatchObject({ revisionId, elementId: lineId });
    const shown = (await capturesLinkedTo(db, { kind: 'formulation', id: formulationId }))[0]!;
    expect(shown.now?.state).toBe('element-removed');
    expect((await workingFrom(db, id))!.now?.state).toBe('element-removed');
  });
});

describe('undoing an outcome', () => {
  it('puts back the outcome and the capture, and leaves a tightened recipe tightened', async () => {
    const { db, formulationId } = await withRecipes();
    await db.formulations.update(formulationId, { restriction: 'personal' });
    const capture = await createCapture(db, { body: 'House method' });
    await setCaptureRestriction(db, capture, 'workplace', null);
    const id = await useAsEvidence(db, capture, { formulationId, elementId: null, part: null });
    const done = await recordOutcomeWithUndo(db, id, 'worked-in');
    await done.undo();
    expect((await db.associations.get(id))!.outcome).toBe('pending');
    expect((await db.captures.get(capture))!.status).toBe('open');
    expect((await db.formulations.get(formulationId))!.restriction).toBe('workplace');
  });
});

describe('undoing an outcome after something else changed', () => {
  it('set aside, then Undo: pending again and the capture back in the Inbox', async () => {
    const { db, formulationId } = await withRecipes();
    const capture = await createCapture(db, { body: 'Maybe more salt' });
    const id = await useAsEvidence(db, capture, { formulationId, elementId: null, part: null });
    const before = (await db.formulations.get(formulationId))!.restriction;
    const done = await recordOutcomeWithUndo(db, id, 'set-aside');
    expect((await db.captures.get(capture))!.status).toBe('organised');
    await done.undo();
    expect((await db.associations.get(id))!.outcome).toBe('pending');
    expect((await db.captures.get(capture))!.status).toBe('open');
    expect((await db.formulations.get(formulationId))!.restriction).toBe(before);
  });

  it('refuses when the outcome was changed since, and changes nothing', async () => {
    const { db, formulationId } = await withRecipes();
    const capture = await createCapture(db, { body: 'Maybe more salt' });
    const id = await useAsEvidence(db, capture, { formulationId, elementId: null, part: null });
    const done = await recordOutcomeWithUndo(db, id, 'set-aside');
    await recordOutcome(db, id, 'kept-separate'); // another window, say
    await expect(done.undo()).rejects.toBeInstanceOf(InterpretError);
    expect((await db.associations.get(id))!.outcome).toBe('kept-separate');
    expect((await db.captures.get(capture))!.status).toBe('organised');
  });

  it('puts back the outcome but leaves a capture status the chef changed since', async () => {
    const { db, formulationId } = await withRecipes();
    const capture = await createCapture(db, { body: 'Maybe more salt' });
    const id = await useAsEvidence(db, capture, { formulationId, elementId: null, part: null });
    const done = await recordOutcomeWithUndo(db, id, 'set-aside');
    await setCaptureStatus(db, capture, 'set-aside');
    await done.undo();
    expect((await db.associations.get(id))!.outcome).toBe('pending');
    expect((await db.captures.get(capture))!.status).toBe('set-aside');
  });

  it('keeps a restriction another piece of evidence justified', async () => {
    const { db, formulationId } = await withRecipes();
    await db.formulations.update(formulationId, { restriction: 'personal' });
    const first = await createCapture(db, { body: 'House method' });
    await setCaptureRestriction(db, first, 'workplace', null);
    const second = await createCapture(db, { body: 'Also the house method' });
    await setCaptureRestriction(db, second, 'workplace', null);
    const a = await useAsEvidence(db, first, { formulationId, elementId: null, part: null });
    const b = await useAsEvidence(db, second, { formulationId, elementId: null, part: null });
    const undoA = await recordOutcomeWithUndo(db, a, 'worked-in');
    await recordOutcome(db, b, 'worked-in');
    await undoA.undo();
    expect((await db.associations.get(a))!.outcome).toBe('pending');
    expect((await db.formulations.get(formulationId))!.restriction).toBe('workplace');
  });
});

describe('a capture with no evidence (D176)', () => {
  it('stays in the Inbox untouched, linked "about", or after its only evidence is unlinked', async () => {
    const { db, formulationId, preparationId } = await withRecipes();
    const untouched = await createCapture(db, { body: 'Just a thought' });
    const about = await createCapture(db, { body: 'About the dill oil' });
    await link(db, { kind: 'capture', id: about }, { kind: 'preparation', id: preparationId }, { role: 'about', createdBy: 'chef' });
    const unlinked = await createCapture(db, { body: 'Was evidence' });
    const id = await useAsEvidence(db, unlinked, { formulationId, elementId: null, part: null });
    await unlink(db, id);
    // Another capture's outcome doesn't touch these.
    const other = await createCapture(db, { body: 'Other' });
    await recordOutcome(db, await useAsEvidence(db, other, { formulationId, elementId: null, part: null }), 'kept-separate');
    for (const c of [untouched, about, unlinked]) expect((await db.captures.get(c))!.status).toBe('open');
  });
});
