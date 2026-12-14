import { describe, expect, it } from 'vitest';
import { dishAllergens, formulationAllergens } from '../allergens/recipeAllergens';
import { dishCost, formulationCost } from '../costing/recipeCost';
import { dishLineProblems } from '../dishes/dishLines';
import { resolveInForce } from '../formulations/inForce';
import { allLines, culinaryData, limitations, walkFormulation, type WalkedLine } from '../formulations/walk';
import * as fx from './difficultCases';

const data = culinaryData({ ...fx, choices: [] });
const byLine = (lines: readonly WalkedLine[], id: string) => [...allLines(lines)].find((l) => l.line.id === id)!;

describe('formulation in force (D100)', () => {
  it('each kitchen uses the formulation associated with it', () => {
    expect(resolveInForce('prep-romesco', [fx.KITCHEN], data)).toMatchObject({ status: 'resolved', formulationId: 'f-romesco-kitchen', via: 'single-candidate' });
    expect(resolveInForce('prep-romesco', [fx.BISTRO], data)).toMatchObject({ status: 'resolved', formulationId: 'f-romesco-bistro' });
  });

  it('a kitchen with none of its own uses the only personal formulation; a workplace one from elsewhere is never assumed', () => {
    expect(resolveInForce('prep-romesco', [fx.ELSEWHERE], data)).toMatchObject({ status: 'resolved', formulationId: 'f-romesco-own' });
    expect(resolveInForce('prep-romesco', [null], data)).toMatchObject({ status: 'resolved', formulationId: 'f-romesco-own' });
  });

  it('several formulations stay unresolved, listing all of them', () => {
    expect(resolveInForce('prep-hollandaise', [fx.KITCHEN], data)).toEqual({
      status: 'unresolved',
      reason: 'several',
      candidates: ['f-hollandaise-classic', 'f-hollandaise-brown', 'f-hollandaise-lemon'],
      contextId: fx.KITCHEN,
    });
  });

  it('a deliberate choice decides', () => {
    const chosen = culinaryData({ ...fx, choices: [{ id: 'c1', contextKind: 'kitchen', contextId: fx.KITCHEN, preparationId: 'prep-hollandaise', formulationId: 'f-hollandaise-lemon', chosenAt: '2026-12-01', madeBy: 'chef' }] });
    expect(resolveInForce('prep-hollandaise', [fx.KITCHEN], chosen)).toMatchObject({ status: 'resolved', formulationId: 'f-hollandaise-lemon', via: 'choice' });
  });
});

describe('nested preparations and working quantities (D113, D102)', () => {
  const walk = walkFormulation('f-romesco-kitchen', [fx.KITCHEN], data, { factor: 2 });

  it('scales the root, then each nested formulation by the share of its yield the line asks for', () => {
    expect(byLine(walk.lines, 'l-r-vinegar-2').working.display).toBe('60ml');
    const stock = byLine(walk.lines, 'l-r-stock');
    expect(stock.working.display).toBe('200ml');
    expect(stock.nested).toMatchObject({ status: 'resolved', formulationId: 'f-stock', via: 'single-candidate' });
    expect(stock.nested!.factor).toBeCloseTo(200 / 3000, 6);
    expect(byLine(walk.lines, 'l-bones').working.display).toBe('135g');
    expect(byLine(walk.lines, 'l-water').working.display).toBe('265ml');
  });

  it('non-proportional lines keep their amount at any batch size, and say so', () => {
    expect(byLine(walk.lines, 'l-stock-salt').working).toMatchObject({ display: '10g', note: 'fixed' });
    expect(byLine(walk.lines, 'l-bay').working).toMatchObject({ display: '1', note: 'fixed' });
  });

  it('qualitative amounts pass through, named', () => {
    expect(byLine(walk.lines, 'l-r-salt').working).toMatchObject({ display: 'to taste', note: 'qualitative' });
    expect(byLine(walk.lines, 'l-pep-oil').working).toMatchObject({ display: 'to taste', note: 'qualitative' });
  });

  it('the same preparation in two branches is two occurrences, not a cycle, each with its own working quantity', () => {
    const dressing = walkFormulation('f-dressing', [fx.KITCHEN], data);
    const stocks = [...allLines(dressing.lines)].filter((l) => l.nested?.preparationId === 'prep-stock');
    expect(stocks.map((l) => l.path)).toEqual([['l-d-stock'], ['l-d-romesco', 'l-r-stock']]);
    expect(stocks.every((l) => l.nested!.status === 'resolved')).toBe(true);
    expect(stocks[0]!.nested!.factor).toBeCloseTo(0.1, 6);
    expect(stocks[1]!.nested!.factor).toBeCloseTo(10 / 3000, 6);
  });

  it('an incomplete workplace recipe (no yield, no amounts) is shown as written, never as zero', () => {
    const dressing = walkFormulation('f-dressing', [fx.KITCHEN], data);
    const pickle = byLine(dressing.lines, 'l-d-pickle').nested!;
    expect(pickle).toMatchObject({ status: 'resolved', factor: null, unscaled: 'yield-not-recorded' });
    expect(pickle.lines.map((l) => [l.working.display, l.unscaled])).toEqual([
      ['not recorded', 'yield-not-recorded'],
      ['as required', 'yield-not-recorded'],
    ]);
  });

  it('a cycle in imported data is reported with its path, not thrown', () => {
    const brown = walkFormulation('f-brown', [null], data);
    expect(limitations(brown.lines)).toEqual([{ path: ['l-br-demi', 'l-de-brown'], trail: ['Brown sauce', 'Demi-glace', 'Brown sauce'], status: 'cycle' }]);
  });

  it('a fully resolved recipe reports no limitations', () => {
    const eggs = walkFormulation('f-romesco-kitchen', [fx.KITCHEN], data);
    expect(limitations(eggs.lines)).toEqual([]);
  });

  it('historical revisions stay readable as they were; unchanged lines keep their identity', () => {
    const old = walkFormulation('f-romesco-kitchen', [fx.KITCHEN], data, { revisionId: 'f-romesco-kitchen-r1' });
    const now = walkFormulation('f-romesco-kitchen', [fx.KITCHEN], data);
    expect(byLine(old.lines, 'l-r-vinegar-1').working.display).toBe('40ml');
    expect(byLine(now.lines, 'l-r-vinegar-2').working.display).toBe('30ml');
    expect(old.lines.map((l) => l.line.id).filter((id) => now.lines.some((n) => n.line.id === id))).toEqual(['l-r-peppers', 'l-r-almond', 'l-r-garlic', 'l-r-oil', 'l-r-salt', 'l-r-stock']);
  });

  it('approximation and basis are kept on the lines', () => {
    const bistro = walkFormulation('f-romesco-bistro', [fx.BISTRO], data, { factor: 2 });
    expect(byLine(bistro.lines, 'l-b-cream').working.display).toBe('approx 200ml');
    expect(byLine(bistro.lines, 'l-b-pepper').line).toMatchObject({ state: 'roasted peeled', basis: 'after-preparation' });
    const peppers = walkFormulation('f-peppers', [null], data);
    expect(byLine(peppers.lines, 'l-pep').line).toMatchObject({ state: 'roasted and peeled', basis: null, uncertainties: [{ kind: 'ambiguous-basis', note: '' }] });
  });
});

describe('recursive allergens (DECISIONS 52, 70)', () => {
  it('gathers through every preparation in force; a not-recorded ingredient keeps it incomplete', () => {
    const result = formulationAllergens('f-romesco-kitchen', fx.KITCHEN, data);
    expect(result.contains.map((c) => c.allergen)).toEqual(['sulphites', 'tree-nuts']);
    expect(result.contains.find((c) => c.allergen === 'tree-nuts')!.subTypes).toEqual(['almond']);
    expect(result.notRecorded).toEqual(['Salt', 'Salt (via Chicken stock)']);
    expect(result.complete).toBe(false);
  });

  it('an unconfirmed product is named, and still counts what it contains', () => {
    const result = formulationAllergens('f-romesco-bistro', fx.BISTRO, data);
    expect(result.unconfirmed).toEqual(['Double cream']);
    expect(result.complete).toBe(false);
  });

  it('a dish gathers its preparations and its direct ingredients', () => {
    const result = dishAllergens(fx.dish, fx.dishLines, fx.KITCHEN, data);
    expect(result.contains.map((c) => c.allergen)).toEqual(['eggs', 'mustard', 'sulphites', 'tree-nuts']);
    expect(result.contains.find((c) => c.allergen === 'eggs')!.from).toEqual(['Mayonnaise (on the dish)']);
    expect(result.complete).toBe(false);
  });

  it('a dish whose preparation has no formulation in force is incomplete, never "contains nothing"', () => {
    const result = dishAllergens(fx.unresolvedDish, fx.unresolvedDishLines, fx.KITCHEN, data);
    expect(result.unrecorded).toEqual(['Hollandaise: formulation not chosen']);
    expect(result.contains).toEqual([]);
    expect(result.complete).toBe(false);
  });

  it('a cycle is incomplete, never silently complete', () => {
    const result = formulationAllergens('f-brown', null, data);
    expect(result.complete).toBe(false);
  });
});

describe('recursive costing (DECISIONS 53, 66)', () => {
  it('prices what it can through nested preparations, and lists everything it can’t', () => {
    const cost = formulationCost('f-romesco-kitchen', fx.KITCHEN, data);
    // almonds 100 g of 1 kg at £12 = 120p; vinegar 30 ml of 500 ml at £4 = 24p; stock: bones 2 kg of 10 kg at £15 = 300p × 100/3000 = 10p.
    expect(cost.batch).toBe(154);
    expect(cost.yield).toEqual({ amount: 1, unit: 'l' });
    expect(cost.perUnit).toBe(154);
    expect(cost.missing).toEqual([
      'red pepper (basis not recorded) in roasted peppers',
      'olive oil (no amount) in roasted peppers',
      'garlic (no price)',
      'olive oil (no price)',
      'salt (no amount)',
      'onion (no price) in chicken stock',
      'water (no price) in chicken stock',
      'bay leaf (no price) in chicken stock',
      'salt (no price) in chicken stock',
    ]);
  });

  it('a dish costs its preparations per portion and its direct ingredients', () => {
    const cost = dishCost(fx.dish, fx.dishLines, fx.KITCHEN, data);
    // romesco 50 ml × 154p/l = 7.7p; mayonnaise 20 ml of 1 l at £6 = 12p.
    expect(cost.perPortion).toBe(20);
    expect(cost.missing).toContain('leeks (no price)');
    expect(cost.missing).toContain('garlic (no price) in romesco');
  });

  it('an unresolved preparation is listed as missing, never costed at zero', () => {
    expect(dishCost(fx.unresolvedDish, fx.unresolvedDishLines, fx.KITCHEN, data).missing).toEqual(['Hollandaise (formulation not chosen)']);
  });
});

describe('dish lines (Mep’s rules)', () => {
  it('the fixture dish keeps the rules', () => {
    expect(dishLineProblems(fx.dishLines, fx.products)).toEqual([]);
  });

  it('a product from another ingredient, or an in-prep choice on a preparation line, is a problem', () => {
    const bad = [
      { ...fx.dishLines[1]!, target: { kind: 'ingredient' as const, ingredientId: 'ing-leek', productId: 'prod-mayo' } },
      { ...fx.dishLines[0]!, inPrep: true },
    ];
    expect(dishLineProblems(bad, fx.products).map((p) => p.lineId)).toEqual(['dl-leek', 'dl-romesco']);
  });
});
