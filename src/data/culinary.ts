/**
 * The culinary core in the database (S1): loading what the walker reads, and
 * the one write S1's reading screens make, the deliberate choice of the
 * formulation in force ("Use this one in [kitchen]", D100). S2 adds the
 * metadata edits ("About this formulation"); drafts and adoption are in
 * drafts.ts and src/app/formulations.
 */

import { culinaryData, type CulinaryData } from '../domain/formulations/walk';
import { isOperational } from '../domain/formulations/inForce';
import { capitalise, findByName } from '../domain/ingredients/names';
import { loosen, type LooseningAssertion, type Restriction } from '../domain/restriction/restriction';
import { createRecord, tombstone, updateRecord } from './records';
import type { Formulation, FormulationChoice, GusDatabase, Ingredient, Preparation } from './schema';

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

/** Everything the walker reads, from the live records. Read-only (safe in a live query). */
export async function loadCulinaryData(db: GusDatabase): Promise<CulinaryData> {
  const [preparations, formulations, revisions, choices, suggestions, ingredients, products] = await Promise.all([
    db.preparations.toArray(),
    db.formulations.toArray(),
    db.formulationRevisions.toArray(),
    db.formulationChoices.toArray(),
    db.formulationChoiceSuggestions.toArray(),
    db.ingredients.toArray(),
    db.products.toArray(),
  ]);
  return culinaryData({
    preparations: live(preparations),
    formulations: live(formulations),
    revisions: live(revisions),
    choices: live(choices),
    suggestions: live(suggestions),
    ingredients: live(ingredients),
    products: live(products),
  });
}

export class ChoiceError extends Error {}

/**
 * "Use this one in [kitchen]": the chef's explicit choice of the formulation
 * in force for a preparation in a kitchen. One choice per kitchen and
 * preparation; choosing again replaces it as a new change in the same record.
 */
export async function chooseFormulation(db: GusDatabase, kitchenId: string, preparationId: string, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt || formulation.preparationId !== preparationId) throw new ChoiceError('That formulation isn’t one of this preparation’s.');
    // Choosing for operational use needs an adopted revision; reading or developing doesn't (D100, D-2).
    if (!isOperational(formulation)) throw new ChoiceError(formulation.archivedAt ? 'That formulation is archived.' : 'That formulation has no adopted revision yet, so it can’t be used in a kitchen.');
    const existing = (await db.formulationChoices.where('[contextId+preparationId]').equals([kitchenId, preparationId]).toArray()).find((c) => !c.deletedAt);
    const chosenAt = new Date().toISOString();
    if (existing) await updateRecord<FormulationChoice>(db, 'formulationChoices', existing.id, { formulationId, chosenAt });
    else await createRecord<FormulationChoice>(db, 'formulationChoices', { contextKind: 'kitchen', contextId: kitchenId, preparationId, formulationId, chosenAt });
  });
}

/** Removes the explicit choice, so the rules (or "unresolved") apply again. */
export async function clearFormulationChoice(db: GusDatabase, kitchenId: string, preparationId: string): Promise<void> {
  // Read and cleared in one transaction (F2 W1): the choice cleared is the one there at the commit.
  await db.transaction(async (db) => {
    const existing = (await db.formulationChoices.where('[contextId+preparationId]').equals([kitchenId, preparationId]).toArray()).find((c) => !c.deletedAt);
    if (existing) await tombstone(db, 'formulationChoices', existing.id);
  });
}


/**
 * Records whether a formulation is part of the chef's personal practice (D123):
 * yes, no, or not recorded. Editable metadata: an ordinary record change (its
 * version vector moves, for synchronisation), never a new revision and never a
 * re-adoption. It changes no restriction and grants no disclosure. The editing
 * control arrives with S2's editors.
 */
export async function setPersonalPractice(db: GusDatabase, formulationId: string, value: boolean | null): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (formulation.personalPractice !== value) await updateRecord<Formulation>(db, 'formulations', formulationId, { personalPractice: value });
  });
}

// ─── S2: editing what's about a formulation (metadata, never a revision) ──

/** The fields "About this formulation" edits directly. Changing them makes no revision (D123). */
export interface FormulationAbout {
  name: string;
  note: string;
  development: Formulation['development'];
  personalPractice: Formulation['personalPractice'];
  kitchenId: string | null;
  labelIds: string[];
  batchLimit: Formulation['batchLimit'];
}

/**
 * Changes a formulation's metadata. Each dimension is independent (§4.2): none
 * of these changes the restriction, and the restriction changes none of them.
 */
export async function updateFormulationAbout(db: GusDatabase, formulationId: string, changes: Partial<FormulationAbout>): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (changes.kitchenId) {
      const kitchen = await db.kitchens.get(changes.kitchenId);
      if (!kitchen || kitchen.deletedAt) throw new ChoiceError('That kitchen no longer exists.');
    }
    const clean = { ...changes, ...(changes.name !== undefined ? { name: changes.name.trim() } : {}) };
    const changed = Object.entries(clean).some(([key, value]) => JSON.stringify(formulation[key as keyof Formulation]) !== JSON.stringify(value));
    if (changed) await updateRecord<Formulation>(db, 'formulations', formulationId, clean);
  });
}

/**
 * Changes a formulation's disclosure restriction (§7.4, D112, D130). Tightening
 * needs nothing. Loosening needs the chef's recorded assertion, which is stored
 * with the formulation; it grants no ownership, rights or personal practice.
 */
export async function setFormulationRestriction(db: GusDatabase, formulationId: string, requested: Restriction, assertion: LooseningAssertion | null): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (formulation.restriction === requested) return;
    const result = loosen(formulation.restriction, requested, assertion);
    await updateRecord<Formulation>(db, 'formulations', formulationId, { restriction: result.restriction, restrictionAssertion: result.assertion });
  });
}

/** Renames a preparation or changes its other names. */
export async function updatePreparation(db: GusDatabase, preparationId: string, changes: { name?: string; aliases?: string[] }): Promise<void> {
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) throw new ChoiceError('A preparation needs a name.');
  await db.transaction(async (db) => {
    const preparation = await db.preparations.get(preparationId);
    if (!preparation || preparation.deletedAt) throw new ChoiceError('That preparation no longer exists.');
    await updateRecord<Preparation>(db, 'preparations', preparationId, { ...(name ? { name } : {}), ...(changes.aliases ? { aliases: changes.aliases.map((a) => a.trim()).filter(Boolean) } : {}) });
  });
}

/**
 * Makes an ingredient record from a name, when the chef asks to ("Add as an
 * ingredient"). Never done automatically: unresolved text stays unresolved.
 * Returns the existing one when the name already matches.
 */
export async function createIngredient(db: GusDatabase, name: string): Promise<string> {
  const clean = capitalise(name.trim());
  if (!clean) throw new ChoiceError('An ingredient needs a name.');
  return db.transaction(async (db) => {
    const existing = findByName(live(await db.ingredients.toArray()), clean);
    if (existing) return existing.id;
    return createRecord<Ingredient>(db, 'ingredients', { name: clean, aliases: [], kind: 'basic', allergens: null, density: null, unitWeights: {}, yieldLossPercent: null });
  });
}
