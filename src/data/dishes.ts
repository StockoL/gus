/**
 * Dishes and dish lines (W5.5). Every dish-line write goes through here, and
 * each is checked against the five dish-line rules before it is written
 * (`domain/dishes/dishLines.ts` for rules 1–3 and 5; rule 4 here: an
 * assignment never points at a line that's gone, so removing a line removes
 * its section assignments in the same change, and undo brings both back).
 *
 * A dish line belongs to its dish's aggregate (`aggregateId` = the dish; F9 C1)
 * and never moves to another dish. New lines never name an archived
 * ingredient, product or preparation, or pin an archived formulation; lines
 * that already do keep them and show them as archived (W5.7).
 *
 * Restriction per dish (§7.4, D130): tightening needs nothing and tightens the
 * plating photo with it, so the photo is never less restricted than the dish;
 * loosening needs the chef's recorded assertion.
 *
 * Tap counts: new dish 3 (New dish…, name, Create); add a line 3, or 4 with Edit
 * first (Add to the dish…, pick, Add); remove a line 2 (+1 Edit; then Undo if
 * wanted); move 1 (+1 Edit).
 */

import { dishLineProblems } from '../domain/dishes/dishLines';
import type { LineTarget } from '../domain/culinary/types';
import { readLine } from '../domain/quantity/read';
import type { Quantity } from '../domain/quantity/types';
import { isAtLeastAsStrict, loosen, type LooseningAssertion, type Restriction } from '../domain/restriction/restriction';
import type { Deleted } from './deletion';
import { updateIndexesForDish } from './indexes';
import { checkListValues, LISTS } from './lists';
import { createRecord, ensureNotebook, tombstone, updateRecord } from './records';
import type { Dish, DishLine, GusDatabase, MediaRecord, Product } from './schema';

export class DishError extends Error {}

/** The chef's assertion behind "Not workplace material": who (this device) and when (as for formulations). */
export async function assertionNow(db: GusDatabase): Promise<LooseningAssertion> {
  const { device } = await ensureNotebook(db);
  return { assertedBy: `device ${device.deviceId}`, at: new Date().toISOString() };
}

export type DishTarget = Exclude<LineTarget, { kind: 'unresolved' }>;

/** As formulations are classified when made (D130): workplace keeps the kitchen; the others have none. */
export type DishClassification = 'workplace' | 'personal' | 'unknown';

export async function createDish(db: GusDatabase, input: { name: string; classification: DishClassification; kitchenId: string | null }): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new DishError('A dish needs a name.');
  return db.transaction(async (db) => {
    const kitchenId = input.classification === 'workplace' ? input.kitchenId : null;
    if (kitchenId && !(await db.kitchens.get(kitchenId))) throw new DishError('That kitchen no longer exists.');
    const assertion = input.classification === 'personal' ? await assertionNow(db) : null;
    return createRecord<Dish>(db, 'dishes', { name, description: '', kitchenId, restriction: input.classification, platingPhotoId: null, platingSpec: '', tagIds: [], archivedAt: null, restrictionAssertion: assertion });
  });
}

export type DishFields = Pick<Dish, 'name' | 'description' | 'kitchenId' | 'platingSpec' | 'tagIds'>;

export async function updateDish(db: GusDatabase, dishId: string, fields: Partial<DishFields>): Promise<void> {
  const next: Partial<DishFields> = { ...fields };
  if (fields.name !== undefined) {
    next.name = fields.name.trim();
    if (!next.name) throw new DishError('A dish needs a name.');
  }
  if (fields.description !== undefined) next.description = fields.description.trim();
  if (fields.platingSpec !== undefined) next.platingSpec = fields.platingSpec.trim();
  await db.transaction(async (db) => {
    const dish = await liveDish(db, dishId);
    if (next.kitchenId && !(await db.kitchens.get(next.kitchenId))) throw new DishError('That kitchen no longer exists.');
    if (next.tagIds) await checkListValues(db, LISTS.tags, next.tagIds);
    const changed = Object.entries(next).some(([key, value]) => JSON.stringify(dish[key as keyof Dish]) !== JSON.stringify(value));
    if (changed) await updateRecord<Dish>(db, 'dishes', dishId, next);
  });
}

/** Changes a dish's restriction; its plating photo is tightened with it, never loosened. */
export async function setDishRestriction(db: GusDatabase, dishId: string, requested: Restriction, assertion: LooseningAssertion | null): Promise<void> {
  await db.transaction(async (db) => {
    const dish = await liveDish(db, dishId);
    if (dish.restriction === requested) return;
    const result = loosen(dish.restriction, requested, assertion);
    await updateRecord<Dish>(db, 'dishes', dishId, { restriction: result.restriction, restrictionAssertion: result.assertion });
    if (dish.platingPhotoId) {
      const photo = await db.mediaRecords.get(dish.platingPhotoId);
      if (photo && !photo.deletedAt && !isAtLeastAsStrict(photo.restriction, result.restriction)) await updateRecord<MediaRecord>(db, 'mediaRecords', photo.id, { restriction: result.restriction });
    }
  });
}

async function liveDish(db: GusDatabase, dishId: string): Promise<Dish> {
  const dish = await db.dishes.get(dishId);
  if (!dish || dish.deletedAt) throw new DishError('That dish no longer exists.');
  return dish;
}

async function linesOf(db: GusDatabase, dishId: string): Promise<DishLine[]> {
  return (await db.dishLines.where('dishId').equals(dishId).toArray()).filter((l) => !l.deletedAt).sort((a, b) => a.order - b.order);
}

/** Refuses a target that names something gone, or archived when it is a new reference. */
async function checkTarget(db: GusDatabase, target: DishTarget, previous: DishTarget | null): Promise<void> {
  const isNew = (key: 'ingredientId' | 'productId' | 'preparationId' | 'formulationId') =>
    !previous || (previous as Record<string, unknown>)[key] !== (target as Record<string, unknown>)[key];
  if (target.kind === 'ingredient') {
    const ingredient = await db.ingredients.get(target.ingredientId);
    if (!ingredient || ingredient.deletedAt) throw new DishError('That ingredient no longer exists.');
    if (ingredient.archivedAt && isNew('ingredientId')) throw new DishError(`“${ingredient.name}” is archived.`);
    if (target.productId) {
      const product = await db.products.get(target.productId);
      if (!product || product.deletedAt) throw new DishError('That product no longer exists.');
      if (product.archivedAt && isNew('productId')) throw new DishError('That product is archived.');
    }
  } else {
    const preparation = await db.preparations.get(target.preparationId);
    if (!preparation || preparation.deletedAt) throw new DishError('That preparation no longer exists.');
    if (preparation.archivedAt && isNew('preparationId')) throw new DishError(`“${preparation.name}” is archived.`);
    if (target.formulationId) {
      const f = await db.formulations.get(target.formulationId);
      if (!f || f.deletedAt || f.preparationId !== target.preparationId) throw new DishError('That formulation isn’t one of this preparation’s.');
      if (f.archivedAt && isNew('formulationId')) throw new DishError('That formulation is archived.');
    }
  }
}

/** Rules 1–3 and 5 over the dish's lines as they would be. */
async function checkRules(db: GusDatabase, lines: DishLine[]): Promise<void> {
  const productIds = lines.flatMap((l) => (l.target.kind === 'ingredient' && l.target.productId ? [l.target.productId] : []));
  const products = (await db.products.bulkGet(productIds)).filter((p): p is Product => Boolean(p));
  const problems = dishLineProblems(lines, products);
  if (problems.length) throw new DishError(`This line can’t be kept: ${problems[0]!.problem}.`);
}

function quantityFrom(text: string | null | undefined): Quantity | null {
  if (!text?.trim()) return null;
  return readLine(text.trim()).quantity;
}

export interface LineInput {
  state?: string;
  /** Ingredient lines only: prepared ahead (true) or added to the order as it is (false). */
  inPrep?: boolean;
  /** Per portion, as written ("60 g"); empty for none. */
  quantityText?: string | null;
}

export async function addDishLine(db: GusDatabase, dishId: string, target: DishTarget, input: LineInput = {}): Promise<string> {
  return db.transaction(async (db) => {
    await liveDish(db, dishId);
    await checkTarget(db, target, null);
    const lines = await linesOf(db, dishId);
    const fields = {
      dishId,
      target: target.kind === 'ingredient' ? { kind: 'ingredient' as const, ingredientId: target.ingredientId, productId: target.productId } : { kind: 'preparation' as const, preparationId: target.preparationId, formulationId: target.formulationId },
      quantityPerPortion: quantityFrom(input.quantityText),
      state: input.state?.trim() ?? '',
      inPrep: target.kind === 'ingredient' ? (input.inPrep ?? false) : null,
      order: lines.reduce((max, l) => Math.max(max, l.order), -1) + 1,
      aggregateId: dishId,
    };
    await checkRules(db, [...lines, { ...fields, id: 'new' } as unknown as DishLine]);
    const id = await createRecord<DishLine>(db, 'dishLines', fields);
    await updateIndexesForDish(db, dishId);
    return id;
  });
}

export interface LineChanges extends LineInput {
  /** Ingredient lines: the product used (one of the ingredient's), or null. */
  productId?: string | null;
  /** Preparation lines: pinned to a formulation, or null to follow the one in force. */
  formulationId?: string | null;
}

export async function updateDishLine(db: GusDatabase, lineId: string, changes: LineChanges): Promise<void> {
  await db.transaction(async (db) => {
    const line = await db.dishLines.get(lineId);
    if (!line || line.deletedAt) throw new DishError('That line no longer exists.');
    await liveDish(db, line.dishId);
    const t = line.target;
    const target: DishTarget =
      t.kind === 'ingredient'
        ? { ...t, ...(changes.productId !== undefined ? { productId: changes.productId } : {}) }
        : { ...t, ...(changes.formulationId !== undefined ? { formulationId: changes.formulationId } : {}) };
    if (t.kind === 'preparation' && changes.inPrep !== undefined) throw new DishError('Only ingredient lines are prepped ahead or added to the order.');
    await checkTarget(db, target, t);
    const next: Partial<DishLine> = {
      target,
      ...(changes.state !== undefined ? { state: changes.state.trim() } : {}),
      ...(changes.inPrep !== undefined ? { inPrep: changes.inPrep } : {}),
      ...(changes.quantityText !== undefined ? { quantityPerPortion: quantityFrom(changes.quantityText) } : {}),
    };
    const lines = (await linesOf(db, line.dishId)).map((l) => (l.id === lineId ? { ...l, ...next } : l));
    await checkRules(db, lines);
    if (Object.entries(next).some(([key, value]) => JSON.stringify(line[key as keyof DishLine]) !== JSON.stringify(value))) {
      await updateRecord<DishLine>(db, 'dishLines', lineId, next);
      await updateIndexesForDish(db, line.dishId);
    }
  });
}

/** Moves a line up (-1) or down (+1) among its dish's lines. */
export async function moveDishLine(db: GusDatabase, lineId: string, by: -1 | 1): Promise<void> {
  await db.transaction(async (db) => {
    const line = await db.dishLines.get(lineId);
    if (!line || line.deletedAt) throw new DishError('That line no longer exists.');
    const lines = await linesOf(db, line.dishId);
    const at = lines.findIndex((l) => l.id === lineId);
    const other = lines[at + by];
    if (!other) return;
    // Orders are rewritten as 0…n-1 if they were ever equal, so a swap always moves.
    const order = lines.map((l, i) => ({ l, i }));
    for (const { l, i } of order) {
      const wanted = i === at ? at + by : i === at + by ? at : i;
      if (l.order !== wanted) await updateRecord<DishLine>(db, 'dishLines', l.id, { order: wanted });
    }
  });
}

/**
 * Removes a line (rule 4: with its section assignments, in the same change).
 * Returns what was removed, for undo (`undoDelete`).
 */
export async function removeDishLine(db: GusDatabase, lineId: string): Promise<Deleted & { assignments: number }> {
  return db.transaction(async (db) => {
    const line = await db.dishLines.get(lineId);
    if (!line || line.deletedAt) throw new DishError('That line no longer exists.');
    await liveDish(db, line.dishId);
    const rows: Deleted['rows'] = [];
    const assignments = (await db.menuSectionAssignments.where('dishLineId').equals(lineId).toArray()).filter((a) => !a.deletedAt);
    for (const a of assignments) {
      await tombstone(db, 'menuSectionAssignments', a.id);
      rows.push({ table: 'menuSectionAssignments', id: a.id });
    }
    await tombstone(db, 'dishLines', lineId);
    rows.push({ table: 'dishLines', id: lineId });
    await updateIndexesForDish(db, line.dishId);
    return { rows, assignments: assignments.length };
  });
}

/** How many section assignments name this line (shown before it's removed). Read-only. */
export async function lineAssignments(db: GusDatabase, lineId: string): Promise<number> {
  return (await db.menuSectionAssignments.where('dishLineId').equals(lineId).toArray()).filter((a) => !a.deletedAt).length;
}
