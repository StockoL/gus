/**
 * F2 W1: every guarded operation of the data layer decides on what it read,
 * and the storage core refuses its commit if another writer changed any of
 * that in between (F1-17). The operation then runs again from fresh reads:
 * its first decision's writes are never replayed. Each test lets "another
 * window" write between the operation's reads and its commit
 * (testing.ts → interleaveBeforeCommit) and checks the decision was remade.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { KITCHEN } from '../../domain/culinary/difficultCases';
import { updateLine } from '../../domain/formulations/editing';
import { chooseFormulation, clearFormulationChoice, createIngredient, setFormulationRestriction, updatePreparation } from '../../data/culinary';
import { beginDraft, discardDraft, draftOf, DraftError, keptAlternatives, openDraft, rebaseDraft, removeAlternative, saveDraft, switchToAlternative, undoDiscard } from '../../data/drafts';
import { updateIndexesForFormulation } from '../../data/indexes';
import { tombstone, updateRecord } from '../../data/records';
import type { FormulationChoice, GusDatabase } from '../../data/schema';
import { expectIntegrity, freshDatabase, interleaveBeforeCommit, seedDifficultCases } from '../../data/testing';
import { AdoptionError, adoptDraft, restoreRevision } from './adopt';
import { CreateError, createFormulation, deriveFormulation } from './create';

const opened: GusDatabase[] = [];
let disarm: (() => void) | null = null;
afterEach(async () => {
  disarm?.();
  disarm = null;
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
async function seeded() {
  const db = await freshDatabase();
  opened.push(db);
  await seedDifficultCases(db);
  return db;
}
/** Arms the other writer; the returned count is the operation's commits (2 = decided again). */
async function interleave(db: GusDatabase, other: () => Promise<unknown>) {
  const armed = await interleaveBeforeCommit(db, other);
  disarm = armed.disarm;
  return armed.commits;
}
const F = 'f-peppers';
const withState = async (db: GusDatabase, state: string) => updateLine((await openDraft(db, F)).content, 'l-pep', { state });
const revisionsOf = async (db: GusDatabase, id: string) => (await db.formulationRevisions.where('formulationId').equals(id).toArray()).filter((r) => !r.deletedAt).sort((a, b) => a.number - b.number);

describe('interleaved writers on every guarded operation (F2 W1, F1-17)', () => {
  it('adoptDraft: the draft changed after the chef looked: refused as changed, nothing adopted', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'charred') });
    const seen = (await draftOf(db, F))!;
    const before = (await revisionsOf(db, F)).length;
    const commits = await interleave(db, async () => saveDraft(db, F, { content: await withState(db, 'changed elsewhere') }));
    await expect(adoptDraft(db, F, { kind: 'revision', note: '', expect: { contentVersion: seen.contentVersion ?? 0, removed: [] } })).rejects.toMatchObject({ refusal: { reason: 'changed' } });
    expect(commits()).toBe(1);
    expect((await revisionsOf(db, F)).length).toBe(before);
    await expectIntegrity(db);
  });

  it('adoptDraft: without a snapshot, the content adopted is the content at the commit', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'first') });
    const commits = await interleave(db, async () => saveDraft(db, F, { content: await withState(db, 'second') }));
    const id = await adoptDraft(db, F, { kind: 'revision', note: '' });
    expect(commits()).toBe(2);
    const adopted = (await db.formulationRevisions.get(id))!;
    expect(adopted.content.groups[0]!.lines.find((l) => l.id === 'l-pep')!.state).toBe('second');
    await expectIntegrity(db);
  });

  it('adoptDraft: another window adopted first: refused, never a second revision on a stale base', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'mine') });
    await interleave(db, () => adoptDraft(db, F, { kind: 'revision', note: 'other window' }));
    await expect(adoptDraft(db, F, { kind: 'revision', note: '' })).rejects.toBeInstanceOf(AdoptionError);
    expect((await revisionsOf(db, F)).filter((r) => r.changeNote === 'other window').length).toBe(1);
    await expectIntegrity(db);
  });

  it('restoreRevision: a revision adopted meanwhile becomes the restored one’s parent', async () => {
    const db = await seeded();
    const first = (await revisionsOf(db, F))[0]!;
    await saveDraft(db, F, { content: await withState(db, 'second') });
    await adoptDraft(db, F, { kind: 'revision', note: 'second' });
    await saveDraft(db, F, { content: await withState(db, 'third') });
    const commits = await interleave(db, () => adoptDraft(db, F, { kind: 'revision', note: 'meanwhile' }));
    const id = await restoreRevision(db, F, first.id);
    expect(commits()).toBe(2);
    const meanwhile = (await revisionsOf(db, F)).find((r) => r.changeNote === 'meanwhile')!;
    expect((await db.formulationRevisions.get(id))!.parentRevisionId).toBe(meanwhile.id);
    await expectIntegrity(db);
  });

  it('createFormulation: the preparation deleted meanwhile: refused', async () => {
    const db = await seeded();
    await interleave(db, () => tombstone(db, 'preparations', 'prep-pickle'));
    await expect(createFormulation(db, 'prep-pickle', { name: 'Another', classification: 'personal', kitchenId: null })).rejects.toBeInstanceOf(CreateError);
    expect((await db.formulations.where('preparationId').equals('prep-pickle').toArray()).filter((f) => !f.deletedAt && f.name === 'Another')).toEqual([]);
  });

  it('deriveFormulation: derives from the head at the commit, not the one first read', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'newer head') });
    const commits = await interleave(db, () => adoptDraft(db, F, { kind: 'revision', note: 'newer head' }));
    const { formulationId } = await deriveFormulation(db, F, { relation: 'adaptation', name: 'Smoky' });
    expect(commits()).toBe(2);
    const head = (await revisionsOf(db, F)).at(-1)!;
    expect((await db.formulations.get(formulationId))!.derivedFrom!.revisionId).toBe(head.id);
    await expectIntegrity(db);
  });

  it('chooseFormulation: a choice made meanwhile for the same kitchen is replaced, never duplicated', async () => {
    const db = await seeded();
    const commits = await interleave(db, () => chooseFormulation(db, KITCHEN, 'prep-romesco', 'f-romesco-kitchen'));
    await chooseFormulation(db, KITCHEN, 'prep-romesco', 'f-romesco-own').catch(() => chooseFormulation(db, KITCHEN, 'prep-romesco', 'f-romesco-kitchen'));
    expect(commits()).toBeGreaterThanOrEqual(2);
    const live = (await db.formulationChoices.where('[contextId+preparationId]').equals([KITCHEN, 'prep-romesco']).toArray()).filter((c) => !c.deletedAt);
    expect(live.length).toBe(1);
    await expectIntegrity(db);
  });

  it('clearFormulationChoice: clears the choice there at the commit', async () => {
    const db = await seeded();
    await chooseFormulation(db, KITCHEN, 'prep-romesco', 'f-romesco-kitchen');
    const choice = (await db.formulationChoices.where('[contextId+preparationId]').equals([KITCHEN, 'prep-romesco']).toArray()).find((c) => !c.deletedAt)!;
    const commits = await interleave(db, () => updateRecord<FormulationChoice>(db, 'formulationChoices', choice.id, { chosenAt: new Date().toISOString() }));
    await clearFormulationChoice(db, KITCHEN, 'prep-romesco');
    expect(commits()).toBe(2);
    const live = (await db.formulationChoices.where('[contextId+preparationId]').equals([KITCHEN, 'prep-romesco']).toArray()).filter((c) => !c.deletedAt);
    expect(live).toEqual([]);
  });

  it('setFormulationRestriction: tightened elsewhere meanwhile: a change that would now loosen it is refused', async () => {
    const db = await seeded();
    expect((await db.formulations.get('f-romesco-own'))!.restriction).toBe('personal');
    await interleave(db, () => setFormulationRestriction(db, 'f-romesco-own', 'workplace', null));
    // "Unknown" tightens personal, but loosens workplace: decided again on fresh reads, it needs an assertion.
    await expect(setFormulationRestriction(db, 'f-romesco-own', 'unknown', null)).rejects.toThrow();
    expect((await db.formulations.get('f-romesco-own'))!.restriction).toBe('workplace');
  });

  it('updatePreparation: deleted meanwhile: refused, the deletion stands', async () => {
    const db = await seeded();
    await interleave(db, () => tombstone(db, 'preparations', 'prep-stock'));
    await expect(updatePreparation(db, 'prep-stock', { name: 'Brown chicken stock' })).rejects.toThrow(/no longer exists/);
    expect((await db.preparations.get('prep-stock'))!.deletedAt).toBeTruthy();
  });

  it('createIngredient: the same ingredient added meanwhile: that one is returned, no duplicate', async () => {
    const db = await seeded();
    let otherId = '';
    const commits = await interleave(db, async () => (otherId = await createIngredient(db, 'Smoked paprika')));
    const id = await createIngredient(db, 'smoked paprika');
    expect(commits()).toBe(1);
    expect(id).toBe(otherId);
    expect((await db.ingredients.toArray()).filter((i) => !i.deletedAt && i.name === 'Smoked paprika').length).toBe(1);
  });

  it('saveDraft (guarded): another window saved meanwhile: this window’s work is kept as its alternative', async () => {
    const db = await seeded();
    const draft = await openDraft(db, F);
    const guard = { sessionId: 'window-a', expectedVersion: draft.contentVersion ?? 0, mode: 'draft' as const };
    await interleave(db, async () => saveDraft(db, F, { content: await withState(db, 'window b') }, { sessionId: 'window-b', expectedVersion: draft.contentVersion ?? 0, mode: 'draft' }));
    const result = await saveDraft(db, F, { content: await withState(db, 'window a') }, guard);
    expect(result.kept).toBe('alternative');
    const after = (await draftOf(db, F))!;
    expect(keptAlternatives(after).map((a) => a.sessionId)).toEqual(['window-a']);
    await expectIntegrity(db);
  });

  it('beginDraft: another window started the draft meanwhile: kept as an alternative, nothing overwritten', async () => {
    const db = await seeded();
    const base = (await revisionsOf(db, F)).at(-1)!;
    await interleave(db, () => beginDraft(db, F, base.id, base.content, base.yield, { sessionId: 'window-b', openedAt: new Date().toISOString() }));
    const result = await beginDraft(db, F, base.id, updateLine(base.content, 'l-pep', { state: 'a' }), base.yield, { sessionId: 'window-a', openedAt: new Date().toISOString() });
    expect(result.created).toBe(false);
    expect(keptAlternatives(result.draft).map((a) => a.sessionId)).toEqual(['window-a']);
  });

  it('switchToAlternative: the alternative removed meanwhile: refused', async () => {
    const db = await seeded();
    const draft = await openDraft(db, F);
    await saveDraft(db, F, { content: await withState(db, 'b') }, { sessionId: 'window-b', expectedVersion: draft.contentVersion ?? 0, mode: 'draft' });
    await saveDraft(db, F, { content: await withState(db, 'a') }, { sessionId: 'window-a', expectedVersion: draft.contentVersion ?? 0, mode: 'draft' });
    await interleave(db, () => removeAlternative(db, F, 'window-a'));
    await expect(switchToAlternative(db, F, 'window-a', 'window-a')).rejects.toBeInstanceOf(DraftError);
  });

  it('undoDiscard: a new draft started meanwhile is not replaced by the discarded one', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'discarded') });
    await discardDraft(db, F);
    await interleave(db, async () => saveDraft(db, F, { content: updateLine((await openDraft(db, F)).content, 'l-pep', { state: 'new draft' }) }));
    await undoDiscard(db, F);
    const now = (await draftOf(db, F))!;
    expect(now.content.groups[0]!.lines.find((l) => l.id === 'l-pep')!.state).toBe('new draft');
  });

  it('rebaseDraft: rebased on the head at the commit', async () => {
    const db = await seeded();
    const first = (await revisionsOf(db, F))[0]!;
    await saveDraft(db, F, { content: await withState(db, 'second') });
    await adoptDraft(db, F, { kind: 'revision', note: 'second' });
    await saveDraft(db, F, { content: await withState(db, 'draft') });
    const commits = await interleave(db, () => restoreRevision(db, F, first.id, 'meanwhile'));
    await rebaseDraft(db, F);
    expect(commits()).toBe(2);
    const head = (await revisionsOf(db, F)).at(-1)!;
    expect(head.changeNote).toBe('meanwhile');
    expect((await draftOf(db, F))!.baseRevisionId).toBe(head.id);
  });

  it('updateIndexesForFormulation: a revision adopted meanwhile: the uses are worked out again from it', async () => {
    const db = await seeded();
    await saveDraft(db, F, { content: await withState(db, 'newer') });
    const commits = await interleave(db, () => adoptDraft(db, F, { kind: 'revision', note: 'meanwhile' }));
    await updateIndexesForFormulation(db, F);
    expect(commits()).toBe(2);
    await expectIntegrity(db);
  });
});
