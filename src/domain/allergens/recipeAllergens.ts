/**
 * Allergens through a formulation and everything it uses (GUS_ARCHITECTURE
 * §4.5; DECISIONS 52, 66, 70). Mep's rules, on Gus's walker:
 * - a basic ingredient gives its own allergens, or "not recorded" (null);
 * - a bought-in ingredient gives its product's (the line's, else the kitchen's
 *   only one); without a confirmed product it's "not confirmed";
 * - an unresolved, cyclic, missing or empty preparation makes the result
 *   incomplete; it's named, never read as "contains nothing";
 * - so does a line's unclassified qualifier (D132): "or vegetable stock" may change it.
 * `complete` is never vacuously true. Pure.
 */

import type { Dish, DishLine, Id, Ingredient, Product } from '../culinary/types';
import { walkFormulation, type CulinaryData, type WalkedLine } from '../formulations/walk';
import { resolveInForce } from '../formulations/inForce';
import { summariseAllergens, type AllergenSource, type AllergenSummary } from './allergens';

export interface RecipeAllergens extends AllergenSummary {
  /** Bought-in ingredients needing a confirmed product, by name and trail. */
  toConfirm: { ingredientId: Id; name: string; via: string[] }[];
  /** Basic ingredients whose allergens aren't recorded. */
  ingredientsToRecord: { ingredientId: Id; name: string }[];
}

/**
 * The product for a line (Mep's productForLine): the line's own (archived or
 * not: an existing reference keeps resolving, W5.7), else the kitchen's only
 * product of the ingredient that isn't archived (an archived product is never
 * picked for a line that doesn't name it).
 */
export function productForLine(productId: Id | null, ingredientId: Id, products: readonly Product[], kitchenId: Id | null): Product | null {
  const chosen = productId ? products.find((p) => p.id === productId) : undefined;
  if (chosen) return chosen;
  const here = products.filter((p) => p.ingredientId === ingredientId && p.kitchenId === kitchenId && !p.archivedAt);
  return here.length === 1 ? here[0]! : null;
}

export const isConfirmed = (product: Product) => product.checkedOn !== null;

interface Gathered {
  sources: AllergenSource[];
  unrecorded: string[];
  toConfirm: RecipeAllergens['toConfirm'];
  toRecord: Map<Id, string>;
}

function ingredientSource(g: Gathered, ingredient: Ingredient, productId: Id | null, via: string[], products: readonly Product[], productKitchen: Id | null, onDish = false) {
  if (ingredient.kind === 'basic') {
    const notRecorded = ingredient.allergens === null;
    g.sources.push({ ingredient: ingredient.name, via, contains: ingredient.allergens ?? [], mayContain: [], unconfirmed: false, notRecorded, ...(onDish ? { onDish } : {}) });
    if (notRecorded) g.toRecord.set(ingredient.id, ingredient.name);
    return;
  }
  const product = productForLine(productId, ingredient.id, products, productKitchen);
  const confirmed = product !== null && isConfirmed(product);
  g.sources.push({ ingredient: ingredient.name, via, contains: product?.contains ?? [], mayContain: product?.mayContain ?? [], unconfirmed: !confirmed, ...(onDish ? { onDish } : {}) });
  if (!confirmed) g.toConfirm.push({ ingredientId: ingredient.id, name: ingredient.name, via });
}

const LIMIT_WORDS: Record<string, string> = {
  unresolved: 'formulation not chosen',
  none: 'no formulation recorded',
  cycle: 'uses itself',
  missing: 'missing',
  'no-revision': 'nothing recorded',
};

function gatherLines(g: Gathered, lines: readonly WalkedLine[], via: string[], data: CulinaryData, productKitchen: Id | null, kitchenForNested: Id | null) {
  for (const walked of lines) {
    const target = walked.line.target;
    if (target.kind === 'ingredient') {
      const ingredient = data.ingredients.get(target.ingredientId);
      if (ingredient) ingredientSource(g, ingredient, target.productId, via, data.products, productKitchen);
      else g.unrecorded.push(`An ingredient that's missing${via.length ? ` (via ${via.join(' → ')})` : ''}`);
      qualified(g, ingredient?.name ?? 'An ingredient', walked, via);
      continue;
    }
    if (target.kind === 'unresolved') {
      // Text that names nothing known: its allergens can't be known.
      g.unrecorded.push(`${target.text || 'An unnamed line'}${via.length ? ` (via ${via.join(' → ')})` : ''}`);
      continue;
    }
    const nested = walked.nested!;
    const name = nested.trail[nested.trail.length - 1]!;
    const where = via.length ? ` (via ${via.join(' → ')})` : '';
    qualified(g, name, walked, via);
    if (nested.status !== 'resolved') {
      g.unrecorded.push(`${name}${where}: ${LIMIT_WORDS[nested.status]}`);
      continue;
    }
    if (!nested.lines.some((l) => l.line.target.kind !== 'unresolved')) {
      g.unrecorded.push(`${name}${where}`);
      continue;
    }
    // A workplace formulation's lines use its kitchen's products; the chef's own use the kitchen they're in.
    const formulation = data.formulationById.get(nested.formulationId!);
    gatherLines(g, nested.lines, [...via, name], data, formulation?.kitchenId ?? kitchenForNested, kitchenForNested);
  }
}

/**
 * D132: qualifying text that isn't classified ("or vegetable stock", "unsalted") may change
 * what the line contains, so the result isn't complete while it's there. It's named, never ignored.
 */
function qualified(g: Gathered, name: string, walked: WalkedLine, via: string[]) {
  const q = walked.line.qualifier?.trim();
  if (q) g.unrecorded.push(`${name}, “${q}”: not taken into account${via.length ? ` (via ${via.join(' → ')})` : ''}`);
}

function finish(g: Gathered, includeUnrecorded: boolean): RecipeAllergens {
  return {
    ...summariseAllergens(g.sources, includeUnrecorded ? g.unrecorded : []),
    toConfirm: g.toConfirm,
    ingredientsToRecord: [...g.toRecord].map(([ingredientId, name]) => ({ ingredientId, name })),
  };
}

/** A formulation's allergens in a kitchen context (its adopted revision, or the one given). */
export function formulationAllergens(formulationId: Id, kitchenId: Id | null, data: CulinaryData, revisionId?: Id): RecipeAllergens {
  const walk = walkFormulation(formulationId, [kitchenId], data, revisionId ? { revisionId } : {});
  const formulation = data.formulationById.get(formulationId);
  const g: Gathered = { sources: [], unrecorded: [], toConfirm: [], toRecord: new Map() };
  gatherLines(g, walk.lines, [], data, formulation?.kitchenId ?? kitchenId, kitchenId);
  // As in Mep: the formulation's own emptiness is `empty`; only its parts are named as unrecorded.
  return finish(g, g.sources.length > 0);
}

/** A dish's allergens: every line, through each preparation in force, and ingredients used directly. */
export function dishAllergens(dish: Dish, lines: readonly DishLine[], kitchenId: Id | null, data: CulinaryData): RecipeAllergens {
  const g: Gathered = { sources: [], unrecorded: [], toConfirm: [], toRecord: new Map() };
  const productKitchen = dish.kitchenId ?? kitchenId;
  for (const line of [...lines].sort((a, b) => a.order - b.order)) {
    const target = line.target;
    if (target.kind === 'ingredient') {
      const ingredient = data.ingredients.get(target.ingredientId);
      if (ingredient) ingredientSource(g, ingredient, target.productId, [], data.products, productKitchen, true);
      continue;
    }
    const preparation = data.preparations.get(target.preparationId);
    const name = preparation?.name ?? 'Unknown preparation';
    const formulationId = target.formulationId ?? (() => {
      const r = resolveInForce(target.preparationId, [kitchenId], data);
      return r.status === 'resolved' ? r.formulationId : null;
    })();
    if (!formulationId) {
      g.unrecorded.push(`${name}: formulation not chosen`);
      continue;
    }
    const walk = walkFormulation(formulationId, [kitchenId], data);
    if (walk.status !== 'resolved' || !walk.lines.some((l) => l.line.target.kind !== 'unresolved')) {
      g.unrecorded.push(name);
      continue;
    }
    const formulation = data.formulationById.get(formulationId);
    gatherLines(g, walk.lines, [name], data, formulation?.kitchenId ?? kitchenId, kitchenId);
  }
  return finish(g, true);
}
