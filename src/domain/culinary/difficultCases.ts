/**
 * Representative culinary fixtures for S1's difficult cases (GUS_ROADMAP §5,
 * directive §55). Synthetic, under fictional kitchens ("Example Kitchen",
 * "Example Bistro"). Every line is read with the real quantity reader, so
 * the fixtures exercise genuine readings, not hand-made numbers.
 *
 * Covered: nested preparations (and the same preparation in two branches),
 * qualitative quantities, approximation and basis, non-proportional scaling,
 * an incomplete workplace recipe, alternative formulations per kitchen, an
 * unresolved choice with a suggestion, historical revisions, a cycle in
 * imported data, a dish with ingredients used directly, recursive scaling,
 * costing and allergens.
 */

import { readLine } from '../quantity/read';
import type { LineScaling } from '../quantity/types';
import type { Dish, DishLine, Formulation, FormulationRevision, Id, Ingredient, IngredientLine, LineTarget, Preparation, Product } from './types';

export const KITCHEN = 'kitchen-example';
export const BISTRO = 'kitchen-bistro';
export const ELSEWHERE = 'kitchen-elsewhere';

const ing = (id: string, name: string, allergens: Ingredient['allergens'], kind: Ingredient['kind'] = 'basic', extra: Partial<Ingredient> = {}): Ingredient => ({
  id,
  name,
  aliases: [],
  kind,
  allergens,
  density: null,
  unitWeights: {},
  yieldLossPercent: null,
  archivedAt: null,
  ...extra,
});

export const ingredients: Ingredient[] = [
  ing('ing-pepper', 'Red pepper', []),
  ing('ing-almond', 'Blanched almonds', ['tree-nuts:almond']),
  ing('ing-garlic', 'Garlic', []),
  ing('ing-vinegar', 'Sherry vinegar', ['sulphites']),
  ing('ing-oil', 'Olive oil', []),
  ing('ing-salt', 'Salt', null), // not recorded (DECISION 70)
  ing('ing-bones', 'Chicken bones', []),
  ing('ing-onion', 'Onion', [], 'basic', { unitWeights: { each: 160 } }),
  ing('ing-water', 'Water', []),
  ing('ing-bay', 'Bay leaf', []),
  ing('ing-butter', 'Butter', ['milk']),
  ing('ing-yolk', 'Egg yolks', ['eggs']),
  ing('ing-lemon', 'Lemon', []),
  ing('ing-leek', 'Leeks', []),
  ing('ing-mayo', 'Mayonnaise', null, 'bought-in'),
  ing('ing-cream', 'Double cream', null, 'bought-in'),
  ing('ing-sugar', 'Sugar', []),
];

export const products: Product[] = [
  { id: 'prod-mayo', ingredientId: 'ing-mayo', kitchenId: KITCHEN, supplierId: null, brand: 'Example Foods', pack: { amount: 1, unit: 'l' }, contains: ['eggs', 'mustard'], mayContain: [], labelPhotoId: null, checkedOn: '2026-11-20', price: 600, priceDate: '2026-11-20', archivedAt: null },
  { id: 'prod-almond', ingredientId: 'ing-almond', kitchenId: KITCHEN, supplierId: null, brand: '', pack: { amount: 1, unit: 'kg' }, contains: [], mayContain: [], labelPhotoId: null, checkedOn: null, price: 1200, priceDate: null, archivedAt: null },
  { id: 'prod-vinegar', ingredientId: 'ing-vinegar', kitchenId: KITCHEN, supplierId: null, brand: '', pack: { amount: 500, unit: 'ml' }, contains: [], mayContain: [], labelPhotoId: null, checkedOn: null, price: 400, priceDate: null, archivedAt: null },
  { id: 'prod-bones', ingredientId: 'ing-bones', kitchenId: KITCHEN, supplierId: null, brand: '', pack: { amount: 10, unit: 'kg' }, contains: [], mayContain: [], labelPhotoId: null, checkedOn: null, price: 1500, priceDate: null, archivedAt: null },
  { id: 'prod-cream', ingredientId: 'ing-cream', kitchenId: KITCHEN, supplierId: null, brand: '', pack: { amount: 1, unit: 'l' }, contains: ['milk'], mayContain: [], labelPhotoId: null, checkedOn: null, price: 450, priceDate: null, archivedAt: null },
];

export const preparations: Preparation[] = [
  ['prep-stock', 'Chicken stock'],
  ['prep-peppers', 'Roasted peppers'],
  ['prep-romesco', 'Romesco'],
  ['prep-dressing', 'Leek dressing'],
  ['prep-pickle', 'Pickling liquor'],
  ['prep-hollandaise', 'Hollandaise'],
  ['prep-brown', 'Brown sauce'],
  ['prep-demi', 'Demi-glace'],
].map(([id, name]) => ({ id: id!, name: name!, aliases: [], typeId: null, tagIds: [], archivedAt: null }));

function line(id: Id, text: string, target: LineTarget, scaling: LineScaling = null): IngredientLine {
  const reading = readLine(text);
  return {
    id,
    derivedFromLineId: null,
    target,
    quantity: reading.quantity,
    scaling,
    state: reading.state ?? '',
    basis: reading.basis,
    sourceRefs: [],
    uncertainties: reading.uncertainties.map((kind) => ({ kind, note: '' })),
  };
}
const ingredient = (ingredientId: Id, productId: Id | null = null): LineTarget => ({ kind: 'ingredient', ingredientId, productId });
const prep = (preparationId: Id, formulationId: Id | null = null): LineTarget => ({ kind: 'preparation', preparationId, formulationId });

function formulation(id: Id, preparationId: Id, extra: Partial<Formulation>): Formulation {
  return {
    id,
    preparationId,
    name: '',
    restriction: 'personal',
    kitchenId: null,
    personalPractice: null,
    sourceRefs: [],
    derivedFrom: null,
    // Recorded as established: not-recorded development is never eligible automatically (D100, D169).
    development: 'established',
    labelIds: [],
    note: '',
    batchLimit: null,
    adoptedRevisionId: `${id}-r1`,
    archivedAt: null,
    ...extra,
  };
}

function revision(id: Id, formulationId: Id, lines: IngredientLine[], yieldText: string | null, extra: Partial<FormulationRevision> = {}): FormulationRevision {
  const y = yieldText ? readLine(`yield ${yieldText}`).quantity : null;
  return {
    id,
    formulationId,
    number: 1,
    parentRevisionId: null,
    changeKind: 'initial',
    changeNote: '',
    adoptedAt: '2026-11-01T10:00:00.000Z',
    adoptedBy: null,
    yield: y ? { quantity: y, provenance: 'chef', note: '' } : null,
    uncertainties: y ? [] : [{ kind: 'unknown-yield', note: '' }],
    content: { groups: [{ id: `${id}-g1`, name: null, lines }], steps: [], doneWhen: [], storageAndUse: [] },
    ...extra,
  };
}

export const formulations: Formulation[] = [
  formulation('f-stock', 'prep-stock', { kitchenId: KITCHEN, restriction: 'workplace' }),
  formulation('f-peppers', 'prep-peppers', { personalPractice: true }),
  // Alternative formulations of Romesco: one per kitchen, and the chef's own.
  formulation('f-romesco-kitchen', 'prep-romesco', { kitchenId: KITCHEN, restriction: 'workplace', adoptedRevisionId: 'f-romesco-kitchen-r2' }),
  formulation('f-romesco-bistro', 'prep-romesco', { kitchenId: BISTRO, restriction: 'workplace' }),
  formulation('f-romesco-own', 'prep-romesco', { restriction: 'personal', personalPractice: true }),
  formulation('f-dressing', 'prep-dressing', { kitchenId: KITCHEN, restriction: 'workplace' }),
  // An incomplete workplace recipe: no yield, quantities missing.
  formulation('f-pickle', 'prep-pickle', { kitchenId: KITCHEN, restriction: 'workplace' }),
  // Personal practice, no kitchen: two eligible (unresolved) and an experiment (never automatic).
  formulation('f-hollandaise-classic', 'prep-hollandaise', { personalPractice: true }),
  formulation('f-hollandaise-brown', 'prep-hollandaise', { development: 'experimental', personalPractice: true }),
  formulation('f-hollandaise-lemon', 'prep-hollandaise', { personalPractice: true }),
  // A cycle, as imported data could contain.
  formulation('f-brown', 'prep-brown', { personalPractice: true }),
  formulation('f-demi', 'prep-demi', { personalPractice: true }),
];

export const revisions: FormulationRevision[] = [
  revision('f-stock-r1', 'f-stock', [
    line('l-bones', 'chicken bones 2kg', ingredient('ing-bones')),
    line('l-onion', 'onion 1', ingredient('ing-onion')),
    line('l-water', 'water 4l', ingredient('ing-water')),
    line('l-bay', 'bay leaf 1', ingredient('ing-bay'), 'fixed'),
    line('l-stock-salt', 'salt 10g', ingredient('ing-salt'), 'fixed'),
  ], '3l'),
  revision('f-peppers-r1', 'f-peppers', [
    line('l-pep', '1kg red peppers, roasted and peeled', ingredient('ing-pepper')),
    line('l-pep-oil', 'olive oil, to taste', ingredient('ing-oil')),
  ], '400g'),
  // Historical revisions of the kitchen's romesco: r1 had 40 ml vinegar; r2 corrected it to 30 ml.
  revision('f-romesco-kitchen-r1', 'f-romesco-kitchen', [
    line('l-r-peppers', '200g', prep('prep-peppers')),
    line('l-r-almond', 'almonds 100g', ingredient('ing-almond')),
    line('l-r-garlic', 'garlic 3 cloves', ingredient('ing-garlic')),
    line('l-r-vinegar-1', 'sherry vinegar 40ml', ingredient('ing-vinegar')),
    line('l-r-oil', 'olive oil 200ml', ingredient('ing-oil')),
    line('l-r-salt', 'salt to taste', ingredient('ing-salt')),
    line('l-r-stock', '100ml', prep('prep-stock')),
  ], '1l'),
  revision('f-romesco-kitchen-r2', 'f-romesco-kitchen', [
    line('l-r-peppers', '200g', prep('prep-peppers')),
    line('l-r-almond', 'almonds 100g', ingredient('ing-almond')),
    line('l-r-garlic', 'garlic 3 cloves', ingredient('ing-garlic')),
    line('l-r-vinegar-2', 'sherry vinegar 30ml', ingredient('ing-vinegar')),
    line('l-r-oil', 'olive oil 200ml', ingredient('ing-oil')),
    line('l-r-salt', 'salt to taste', ingredient('ing-salt')),
    line('l-r-stock', '100ml', prep('prep-stock')),
  ], '1l', { number: 2, parentRevisionId: 'f-romesco-kitchen-r1', changeKind: 'correction', changeNote: 'Less vinegar' }),
  revision('f-romesco-bistro-r1', 'f-romesco-bistro', [
    line('l-b-pepper', '500g roasted peeled red peppers', ingredient('ing-pepper')),
    line('l-b-almond', 'almonds 150g', ingredient('ing-almond')),
    line('l-b-cream', 'approx 100ml cream', ingredient('ing-cream')),
  ], '1l'),
  revision('f-romesco-own-r1', 'f-romesco-own', [line('l-o-pepper', 'red pepper 4', ingredient('ing-pepper')), line('l-o-almond', 'almonds 80g', ingredient('ing-almond'))], '600ml'),
  // The same preparation in two branches: stock directly, and inside romesco.
  revision('f-dressing-r1', 'f-dressing', [
    line('l-d-stock', '300ml', prep('prep-stock')),
    line('l-d-romesco', '100ml', prep('prep-romesco')),
    line('l-d-pickle', '50ml', prep('prep-pickle')),
  ], '400ml'),
  revision('f-pickle-r1', 'f-pickle', [line('l-p-vinegar', 'sherry vinegar', ingredient('ing-vinegar')), line('l-p-sugar', 'sugar, as required', ingredient('ing-sugar'))], null),
  revision('f-hollandaise-classic-r1', 'f-hollandaise-classic', [line('l-h-butter', 'butter 250g', ingredient('ing-butter')), line('l-h-yolk', 'egg yolks 3', ingredient('ing-yolk'))], '300ml'),
  revision('f-hollandaise-brown-r1', 'f-hollandaise-brown', [line('l-hb-butter', 'butter 250g (browned)', ingredient('ing-butter'))], '300ml'),
  revision('f-hollandaise-lemon-r1', 'f-hollandaise-lemon', [line('l-hl-butter', 'butter 200g', ingredient('ing-butter')), line('l-hl-lemon', 'lemon ½', ingredient('ing-lemon'))], '250ml'),
  revision('f-brown-r1', 'f-brown', [line('l-br-demi', '100ml', prep('prep-demi'))], '1l'),
  revision('f-demi-r1', 'f-demi', [line('l-de-brown', '500ml', prep('prep-brown'))], '1l'),
];

export const dish: Dish = { id: 'dish-leeks', name: 'Grilled leeks, romesco', description: '', kitchenId: KITCHEN, restriction: 'workplace', platingPhotoId: null, platingSpec: '', tagIds: [], archivedAt: null };

const q = (text: string) => readLine(`x ${text}`).quantity;
export const dishLines: DishLine[] = [
  { id: 'dl-romesco', dishId: 'dish-leeks', target: { kind: 'preparation', preparationId: 'prep-romesco', formulationId: null }, quantityPerPortion: q('50ml'), state: '', inPrep: null, order: 0 },
  { id: 'dl-leek', dishId: 'dish-leeks', target: { kind: 'ingredient', ingredientId: 'ing-leek', productId: null }, quantityPerPortion: q('1'), state: 'grilled', inPrep: true, order: 1 },
  { id: 'dl-mayo', dishId: 'dish-leeks', target: { kind: 'ingredient', ingredientId: 'ing-mayo', productId: 'prod-mayo' }, quantityPerPortion: q('20ml'), state: '', inPrep: false, order: 2 },
];

/** A second dish whose preparation has no formulation in force in this kitchen. */
export const unresolvedDish: Dish = { ...dish, id: 'dish-eggs', name: 'Eggs, hollandaise' };
export const unresolvedDishLines: DishLine[] = [
  { id: 'dl-h', dishId: 'dish-eggs', target: { kind: 'preparation', preparationId: 'prep-hollandaise', formulationId: null }, quantityPerPortion: q('40ml'), state: '', inPrep: null, order: 0 },
];
