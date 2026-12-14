/**
 * Adoption and restore (S2; GUS_ARCHITECTURE §4.3, D101, D128). The only ways a
 * formulation's adopted specification changes. Each runs in one transaction:
 * everything happens, or nothing does.
 *
 * adoptDraft:
 *   1. integrity: the draft's content on its own, and its references;
 *   2. cycles: refused when the new revision would use itself, through the
 *      formulations in force (in any kitchen) or pins; the path is named;
 *   3. base check: when the formulation's head moved since the draft began,
 *      adoption stops and the chef compares. Never merged;
 *   4. writes the new immutable revision and points `adoptedRevisionId` at it;
 *   5. removes the draft (with any removed versions, which the chef was told about and
 *      confirmed: D135; the snapshot they saw is checked again here);
 *   6. updates the derived indexes.
 * The kind of change is the chef's: a correction (it was recorded wrongly) or a
 * revision (the specification changes), D128. The first revision is `initial`.
 *
 * restoreRevision: an earlier revision's content becomes a new revision
 * (`restore`), with the current one as its parent. History is never modified.
 */

import { culinaryData, limitations, walkFormulation, type CulinaryData } from '../../domain/formulations/walk';
import { contentProblems, copyContent, sameContent } from '../../domain/formulations/editing';
import type { FormulationContent, RevisionYield } from '../../domain/culinary/types';
import { contentReferences, loadCulinaryDataFor } from '../../data/culinary';
import { draftOf, draftSnapshot, headRevision, keptAlternatives, type DraftSnapshot } from '../../data/drafts';
import { updateIndexesForFormulation } from '../../data/indexes';
import { contentReferenceProblems } from '../../data/integrity';
import { createRecord, ensureNotebook, tombstone, updateRecord } from '../../data/records';
import type { Formulation, FormulationRevision, GusDatabase } from '../../data/schema';

export type AdoptionRefusal =
  | { reason: 'no-draft' }
  | { reason: 'no-formulation' }
  | { reason: 'integrity'; problems: string[] }
  | { reason: 'cycle'; trail: string[] }
  | { reason: 'base-moved'; headRevisionId: string | null; baseRevisionId: string | null }
  | { reason: 'unchanged' }
  | { reason: 'no-revision' }
  | { reason: 'alternatives'; count: number }
  | { reason: 'changed' };

export class AdoptionError extends Error {
  constructor(readonly refusal: AdoptionRefusal) {
    super(refusalText(refusal));
  }
}

/** The refusal in the chef's words. */
export function refusalText(refusal: AdoptionRefusal): string {
  switch (refusal.reason) {
    case 'no-draft':
      return 'There’s no draft to adopt: it was adopted or discarded already.';
    case 'no-formulation':
      return 'That formulation no longer exists.';
    case 'integrity':
      return `This draft can’t be adopted yet: ${refusal.problems.join('; ')}.`;
    case 'cycle':
      return `This would make the recipe use itself: ${refusal.trail.join(' → ')}.`;
    case 'base-moved':
      return 'The formulation changed since this draft began. Compare them first; nothing has been adopted.';
    case 'unchanged':
      return 'The draft is the same as the current revision, so there’s nothing to adopt.';
    case 'no-revision':
      return 'That revision doesn’t exist.';
    case 'changed':
      return 'The draft or its versions changed since you looked (perhaps in another window). Nothing was adopted or deleted: look again, then adopt.';
    case 'alternatives':
      return `Another window’s version of this draft is still kept (${refusal.count}). Choose which to keep before adopting, so nothing is adopted by mistake.`;
  }
}

/**
 * Integrity of content about to become a revision: on its own, then its
 * references. The records it names are read by key (H, §2), not every table
 * whole; the four tables are watched, so the commit is refused on exactly the
 * concurrent changes that refused it when they were read whole.
 */
async function integrityProblems(db: GusDatabase, content: FormulationContent, yieldValue: RevisionYield | null): Promise<string[]> {
  const live = <T extends { deletedAt: string | null }>(rows: (T | undefined)[]) => rows.filter((r): r is T => Boolean(r) && !r!.deletedAt);
  for (const table of ['ingredients', 'products', 'preparations', 'formulations'] as const) await db.table(table).watch();
  const refs = contentReferences(content);
  const [ingredients, products, preparations, formulations] = await Promise.all([db.ingredients.bulkGet(refs.ingredientIds), db.products.bulkGet(refs.productIds), db.preparations.bulkGet(refs.preparationIds), db.formulations.bulkGet(refs.formulationIds)]);
  const problems = [
    ...contentProblems(content),
    ...contentReferenceProblems(content, {
      ingredientIds: new Set(live(ingredients).map((i) => i.id)),
      productById: new Map(live(products).map((p) => [p.id, p])),
      preparationIds: new Set(live(preparations).map((p) => p.id)),
      formulationById: new Map(live(formulations).map((f) => [f.id, f])),
    }),
  ];
  const y = yieldValue?.quantity.value;
  if (y && (y.kind === 'exact' || y.kind === 'approximate') && !(y.amount > 0)) problems.push('the yield must be more than zero');
  return problems;
}

/**
 * The path of a cycle the candidate revision would create, or null. Walks the
 * formulation as if the candidate were adopted, once per kitchen (and with no
 * kitchen), because which formulation is in force depends on the kitchen.
 */
export function cycleWith(formulation: Formulation, candidate: FormulationRevision, data: CulinaryData, kitchenIds: readonly string[]): string[] | null {
  const formulations = data.formulations.map((f) => (f.id === formulation.id ? { ...f, adoptedRevisionId: candidate.id } : f));
  const next = culinaryData({
    preparations: [...data.preparations.values()],
    formulations,
    revisions: [...data.revisions.values(), candidate],
    choices: data.choices,
    ingredients: [...data.ingredients.values()],
    products: data.products,
  });
  for (const kitchenId of [null, ...kitchenIds]) {
    const walk = walkFormulation(formulation.id, [kitchenId], next, { revisionId: candidate.id });
    const cycle = limitations(walk.lines).find((l) => l.status === 'cycle');
    if (cycle) return cycle.trail;
  }
  return null;
}

async function writeRevision(
  db: GusDatabase,
  formulation: Formulation,
  fields: { parentRevisionId: string | null; changeKind: FormulationRevision['changeKind']; changeNote: string; content: FormulationContent; yield: RevisionYield | null },
): Promise<string> {
  const problems = await integrityProblems(db, fields.content, fields.yield);
  if (problems.length) throw new AdoptionError({ reason: 'integrity', problems });

  const existing = (await db.formulationRevisions.where('formulationId').equals(formulation.id).toArray()).filter((r) => !r.deletedAt);
  const { device } = await ensureNotebook(db);
  const id = crypto.randomUUID();
  const candidate = {
    id,
    formulationId: formulation.id,
    number: Math.max(0, ...existing.map((r) => r.number)) + 1,
    parentRevisionId: fields.parentRevisionId,
    changeKind: fields.changeKind,
    changeNote: fields.changeNote.trim(),
    adoptedAt: new Date().toISOString(),
    adoptedBy: device.deviceId,
    yield: fields.yield ? structuredClone(fields.yield) : null,
    uncertainties: fields.yield ? [] : [{ kind: 'unknown-yield' as const, note: '' }],
    content: copyContent(fields.content),
  };

  const kitchens = (await db.kitchens.toArray()).filter((k) => !k.deletedAt).map((k) => k.id);
  // What the candidate can reach, in any kitchen: a cycle can only run through it (H, §2).
  const reach = await loadCulinaryDataFor(db, { preparationIds: [formulation.preparationId], revisions: [candidate as FormulationRevision] }, kitchens);
  const trail = cycleWith(formulation, candidate as FormulationRevision, reach, kitchens);
  if (trail) throw new AdoptionError({ reason: 'cycle', trail });

  await createRecord<FormulationRevision>(db, 'formulationRevisions', candidate);
  await updateRecord<Formulation>(db, 'formulations', formulation.id, { adoptedRevisionId: id });
  return id;
}

/**
 * Adopts the formulation's draft as a new revision. `kind` is the chef's answer
 * to "a correction or a revision?" (D128); it's recorded as `initial` when the
 * formulation has no revision yet. Returns the new revision's id.
 */
export async function adoptDraft(db: GusDatabase, formulationId: string, choice: { kind: 'correction' | 'revision'; note: string; expect?: DraftSnapshot }): Promise<string> {
  const revisionId = await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new AdoptionError({ reason: 'no-formulation' });
    const draft = await draftOf(db, formulationId);
    if (!draft) throw new AdoptionError({ reason: 'no-draft' });
    // D133: adopting waits while another window's version is kept: a real risk of adopting the wrong one.
    const alternatives = keptAlternatives(draft).length;
    if (alternatives) throw new AdoptionError({ reason: 'alternatives', count: alternatives });
    // D135: what the chef saw (the content version and the removed versions adoption will delete)
    // is checked again inside this transaction: a concurrent change is detected, never overridden.
    if (choice.expect && JSON.stringify(draftSnapshot(draft)) !== JSON.stringify(choice.expect)) throw new AdoptionError({ reason: 'changed' });

    const head = await headRevision(db, formulation);
    if ((head?.id ?? null) !== draft.baseRevisionId) throw new AdoptionError({ reason: 'base-moved', headRevisionId: head?.id ?? null, baseRevisionId: draft.baseRevisionId });
    // Adopting the same content again only makes sense when it isn't adopted yet (a Mep recipe with none current).
    if (head && head.id === formulation.adoptedRevisionId && sameContent(head.content, draft.content) && JSON.stringify(head.yield) === JSON.stringify(draft.yield)) throw new AdoptionError({ reason: 'unchanged' });

    const id = await writeRevision(db, formulation, {
      parentRevisionId: head?.id ?? null,
      changeKind: head ? choice.kind : 'initial',
      changeNote: choice.note,
      content: draft.content,
      yield: draft.yield,
    });
    await tombstone(db, 'formulationDrafts', formulationId);
    await updateIndexesForFormulation(db, formulationId);
    return id;
  });
  return revisionId;
}

/**
 * Restores an earlier revision: its content becomes a new revision of kind
 * `restore`, whose parent is the current head. The draft, if any, is left
 * alone (its base has now moved, so adopting it will ask for a comparison).
 */
export async function restoreRevision(db: GusDatabase, formulationId: string, revisionId: string, note = ''): Promise<string> {
  return db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new AdoptionError({ reason: 'no-formulation' });
    const earlier = await db.formulationRevisions.get(revisionId);
    if (!earlier || earlier.deletedAt || earlier.formulationId !== formulationId) throw new AdoptionError({ reason: 'no-revision' });
    const head = await headRevision(db, formulation);
    if (head && head.id === earlier.id && head.id === formulation.adoptedRevisionId) throw new AdoptionError({ reason: 'unchanged' });
    const id = await writeRevision(db, formulation, {
      parentRevisionId: head?.id ?? null,
      changeKind: 'restore',
      changeNote: note || `Restored revision ${earlier.number}`,
      content: earlier.content,
      yield: earlier.yield,
    });
    await updateIndexesForFormulation(db, formulationId);
    return id;
  });
}
