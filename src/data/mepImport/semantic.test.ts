/**
 * Semantic verification against Mep's own behaviour (GUS_MIGRATION §9). The
 * expectations were computed by Mep's code at mep-baseline-2026-12 on the v14
 * fixture (tests/mep-fixtures/expectations.ts → mep-v14-expectations.json).
 * Gus, on the imported records, must agree: the same formulation in use where
 * Mep's was unambiguous (else unresolved, with Mep's pick as the suggestion);
 * the same allergens and never more complete; the same costs and the same
 * number of missing items; the same working quantities.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dishAllergens, formulationAllergens } from '../../domain/allergens/recipeAllergens';
import { dishCost, formulationCost } from '../../domain/costing/recipeCost';
import { resolveInForce } from '../../domain/formulations/inForce';
import { culinaryData, walkFormulation } from '../../domain/formulations/walk';
import { readMepExport } from './legacy/readMepExport';
import { mapMepV14 } from './map';

const dir = join(__dirname, 'fixtures');

interface Expectations {
  kitchens: string[];
  components: {
    kitchenId: string;
    componentId: string;
    variationInUse: string | null;
    allergens: { contains: string[]; mayContain: string[]; complete: boolean; empty: boolean };
    cost: { batch: number; perUnit: number | null; missing: number };
    scaledTimes2: ({ amount: number; unit: string } | null)[];
  }[];
  dishes: { kitchenId: string; dishId: string; allergens: { contains: string[]; complete: boolean }; cost: { perPortion: number; missing: number } }[];
}

const expected = JSON.parse(readFileSync(join(dir, 'mep-v14-expectations.json'), 'utf8')) as Expectations;
const mapping = await mapMepV14(await readMepExport(new Uint8Array(readFileSync(join(dir, 'mep-v14-synthetic.zip')))));
const r = mapping.records;
const data = culinaryData({ preparations: r.preparations, formulations: r.formulations, revisions: r.formulationRevisions, suggestions: r.formulationChoiceSuggestions, ingredients: r.ingredients, products: r.products });

describe('semantic verification: Gus agrees with Mep on the v14 fixture', () => {

  it.each(expected.components.map((c) => [`${c.componentId.slice(0, 8)} in ${c.kitchenId.slice(0, 8)}`, c] as const))('preparation %s', (_label, mep) => {
    const inForce = resolveInForce(mep.componentId, [mep.kitchenId], data);
    if (mep.variationInUse === null) {
      expect(inForce.status).toBe('none');
      return;
    }
    if (inForce.status === 'unresolved') {
      // Ambiguous in Gus: Mep's pick is offered as the suggestion, never adopted.
      expect(inForce.suggestionId).toBe(mep.variationInUse);
      return;
    }
    expect(inForce).toMatchObject({ status: 'resolved', formulationId: mep.variationInUse });
    const formulationId = mep.variationInUse;

    const allergens = formulationAllergens(formulationId, mep.kitchenId, data);
    expect(allergens.contains.map((c) => c.allergen)).toEqual(mep.allergens.contains);
    expect(allergens.mayContain.map((c) => c.allergen)).toEqual(mep.allergens.mayContain);
    expect(allergens.empty).toBe(mep.allergens.empty);
    if (!mep.allergens.complete) expect(allergens.complete).toBe(false); // never more complete than Mep

    const cost = formulationCost(formulationId, mep.kitchenId, data);
    expect(cost.batch).toBe(mep.cost.batch);
    expect(cost.perUnit).toBe(mep.cost.perUnit);
    expect(cost.missing).toHaveLength(mep.cost.missing);

    const walk = walkFormulation(formulationId, [mep.kitchenId], data, { factor: 2 });
    expect(walk.lines.map((l) => (l.working.value.kind === 'exact' ? { amount: l.working.value.amount, unit: l.working.value.unit } : null))).toEqual(mep.scaledTimes2);
  });

  it.each(expected.dishes.map((d) => [d.dishId.slice(0, 8), d] as const))('dish %s', (_label, mep) => {
    const dish = r.dishes.find((d) => d.id === mep.dishId)!;
    const lines = r.dishLines.filter((l) => l.dishId === dish.id);
    const allergens = dishAllergens(dish, lines, mep.kitchenId, data);
    expect(allergens.contains.map((c) => c.allergen)).toEqual(mep.allergens.contains);
    if (!mep.allergens.complete) expect(allergens.complete).toBe(false);
    const cost = dishCost(dish, lines, mep.kitchenId, data);
    expect(cost.perPortion).toBe(mep.cost.perPortion);
    expect(cost.missing).toHaveLength(mep.cost.missing);
  });
});
