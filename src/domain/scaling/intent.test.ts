import { describe, expect, it } from 'vitest';
import type { Id, IngredientLine, LineTarget, RevisionYield } from '../culinary/types';
import { lineReading } from '../formulations/walk';
import { scaleLine } from '../quantity/format';
import { readLine, readNumber } from '../quantity/read';
import type { LineScaling } from '../quantity/types';
import { anchorBasis, midpoint, readAmount, resolveScale, type ScaleContext, type ScaleIntent } from './intent';

const ingredient = (ingredientId: Id): LineTarget => ({ kind: 'ingredient', ingredientId, productId: null });
const prep = (preparationId: Id): LineTarget => ({ kind: 'preparation', preparationId, formulationId: null });

function line(id: Id, text: string, target: LineTarget = ingredient(id), scaling: LineScaling = null): IngredientLine {
  const r = readLine(text);
  return { id, derivedFromLineId: null, target, quantity: r.quantity, scaling, state: r.state ?? '', basis: r.basis, sourceRefs: [], uncertainties: [] };
}

const yieldOf = (text: string): RevisionYield => ({ quantity: readLine(text).quantity, provenance: 'chef', note: '' });

function context(lines: IngredientLine[], y: string | null = null, weights: Record<Id, { density?: number; unitWeights?: Record<string, number> }> = {}): ScaleContext {
  return { lines, yield: y ? yieldOf(y) : null, weightsOf: (l) => (l.target.kind === 'ingredient' ? (weights[l.target.ingredientId] ?? {}) : {}) };
}

const anchor = (lineId: Id, amount: number, unit: string, reference: number | null = null): ScaleIntent => ({ by: 'anchor', lineId, have: { amount, unit }, reference });

describe('the dill oil (F2-S directive §11)', () => {
  const dill = line('dill', '200g dill');
  const oil = line('oil', '400g oil');
  const ctx = context([dill, oil]);

  it('from 350 g dill: ×1.75, so 700 g oil, and the stored lines are unchanged', () => {
    const before = JSON.stringify([dill, oil]);
    const r = resolveScale(anchor('dill', 350, 'g'), ctx);
    expect(r).toEqual({ ok: true, factor: 1.75, approximate: false });
    if (!r.ok) return;
    expect(scaleLine(lineReading(oil), r.factor, oil.scaling).display).toBe('700g');
    expect(scaleLine(lineReading(dill), r.factor, dill.scaling).display).toBe('350g');
    expect(JSON.stringify([dill, oil])).toBe(before);
  });

  it('accepts what the chef has in another unit of the same measure', () => {
    expect(resolveScale(anchor('dill', 0.35, 'kg'), ctx)).toMatchObject({ ok: true, factor: 1.75 });
  });
});

describe('a multiplier', () => {
  it('takes any positive multiplier within reason', () => {
    expect(resolveScale({ by: 'factor', factor: 1.75 }, context([]))).toEqual({ ok: true, factor: 1.75, approximate: false });
    expect(resolveScale({ by: 'factor', factor: 0.3 }, context([]))).toMatchObject({ ok: true, factor: 0.3 });
  });
  it('refuses zero, negative, absurd and non-numbers', () => {
    for (const factor of [0, -2, 5000, Number.NaN, Number.POSITIVE_INFINITY]) expect(resolveScale({ by: 'factor', factor }, context([]))).toEqual({ ok: false, problem: 'factor-out-of-range' });
  });
});

describe('to make a yield', () => {
  it('scales to a target yield, converting within one kind of measure', () => {
    expect(resolveScale({ by: 'yield', amount: 3, unit: 'l' }, context([], '2 l'))).toEqual({ ok: true, factor: 1.5, approximate: false });
    expect(resolveScale({ by: 'yield', amount: 500, unit: 'ml' }, context([], '2 l'))).toMatchObject({ ok: true, factor: 0.25 });
    expect(resolveScale({ by: 'yield', amount: 40, unit: 'portion' }, context([], '10 portions'))).toMatchObject({ ok: true, factor: 4 });
  });
  it('marks an approximate yield approximate', () => {
    expect(resolveScale({ by: 'yield', amount: 1, unit: 'l' }, context([], 'about 500ml'))).toEqual({ ok: true, factor: 2, approximate: true });
  });
  it('says why when it can’t: no yield, a range, a different measure', () => {
    expect(resolveScale({ by: 'yield', amount: 3, unit: 'l' }, context([]))).toEqual({ ok: false, problem: 'yield-not-recorded' });
    expect(resolveScale({ by: 'yield', amount: 3, unit: 'l' }, context([], '1-2 l'))).toEqual({ ok: false, problem: 'yield-range' });
    expect(resolveScale({ by: 'yield', amount: 3, unit: 'kg' }, context([], '2 l'))).toEqual({ ok: false, problem: 'yield-different-measure' });
  });
});

describe('from what I have: which lines can anchor (directive §5)', () => {
  it('exact and approximate amounts anchor; the approximate one says so', () => {
    expect(anchorBasis(line('a', '200g dill'))).toEqual({ kind: 'amount', amount: 200, unit: 'g', approximate: false });
    expect(anchorBasis(line('b', 'approx 100ml cream'))).toEqual({ kind: 'amount', amount: 100, unit: 'ml', approximate: true });
    const r = resolveScale(anchor('b', 150, 'ml'), context([line('b', 'approx 100ml cream')]));
    expect(r).toEqual({ ok: true, factor: 1.5, approximate: true });
  });

  it('a range anchors only through a reference the chef chose within it; the midpoint is only offered', () => {
    const sugar = line('s', '150-200g sugar');
    expect(anchorBasis(sugar)).toEqual({ kind: 'range', min: 150, max: 200, unit: 'g', approximate: false });
    expect(resolveScale(anchor('s', 350, 'g'), context([sugar]))).toEqual({ ok: false, problem: 'anchor-needs-reference' });
    expect(resolveScale(anchor('s', 350, 'g', 250), context([sugar]))).toEqual({ ok: false, problem: 'anchor-reference-outside' });
    expect(resolveScale(anchor('s', 350, 'g', 175), context([sugar]))).toEqual({ ok: true, factor: 2, approximate: false });
    expect(midpoint(150, 200)).toBe(175);
    // The range itself is kept, and scales as a range.
    expect(scaleLine(lineReading(sugar), 2, null).display).toBe('300–400g');
  });

  it('qualitative, unknown and relative amounts never anchor', () => {
    for (const text of ['salt, to taste', 'mirepoix', 'sugar, same weight as the egg whites']) expect(anchorBasis(line('x', text))).toEqual({ kind: 'not-anchor', problem: 'anchor-not-calculable' });
  });

  it('fixed, adjust and not-scalable lines never anchor', () => {
    expect(anchorBasis(line('x', '10g salt', ingredient('salt'), 'fixed'))).toEqual({ kind: 'not-anchor', problem: 'anchor-fixed' });
    expect(anchorBasis(line('x', '10g salt', ingredient('salt'), 'adjust'))).toEqual({ kind: 'not-anchor', problem: 'anchor-adjust' });
    expect(anchorBasis(line('x', '2 sheets gelatine', ingredient('g'), 'not-scalable'))).toEqual({ kind: 'not-anchor', problem: 'anchor-not-scalable' });
    expect(resolveScale(anchor('x', 20, 'g'), context([line('x', '10g salt', ingredient('salt'), 'fixed')]))).toEqual({ ok: false, problem: 'anchor-fixed' });
  });

  it('crosses mass and volume only with a recorded density, and counts only with the chef’s weights', () => {
    const cream = line('cream', '500ml cream');
    expect(resolveScale(anchor('cream', 600, 'g'), context([cream]))).toEqual({ ok: false, problem: 'anchor-different-measure' });
    expect(resolveScale(anchor('cream', 606, 'g'), context([cream], null, { cream: { density: 1.01 } }))).toMatchObject({ ok: true, factor: expect.closeTo(1.2, 6) });
    const eggs = line('eggs', '6 eggs');
    expect(resolveScale(anchor('eggs', 220, 'g'), context([eggs], null, { eggs: { unitWeights: { each: 55 } } }))).toMatchObject({ ok: true, factor: expect.closeTo(4 / 6, 6) });
  });

  it('scales from a tin’s stated contents', () => {
    const tomatoes = line('t', '2 x 400g tins tomatoes');
    expect(resolveScale(anchor('t', 1200, 'g'), context([tomatoes]))).toMatchObject({ ok: true, factor: 1.5 });
  });

  it('a direct line naming a nested preparation anchors: 750 ml of the 1 l of stock', () => {
    const stock = line('stock', '1 l chicken stock', prep('prep-stock'));
    const onion = line('onion', '300g onion');
    const r = resolveScale(anchor('stock', 750, 'ml'), context([stock, onion]));
    expect(r).toEqual({ ok: true, factor: 0.75, approximate: false });
    if (r.ok) expect(scaleLine(lineReading(onion), r.factor).display).toBe('225g');
  });

  it('a line no longer there, or nothing to have, is refused, never guessed', () => {
    expect(resolveScale(anchor('gone', 100, 'g'), context([line('a', '200g dill')]))).toEqual({ ok: false, problem: 'anchor-not-found' });
    expect(resolveScale(anchor('a', 0, 'g'), context([line('a', '200g dill')]))).toEqual({ ok: false, problem: 'have-not-positive' });
  });
});

describe('reading what the chef typed', () => {
  const read = (text: string) => {
    const r = readLine(text);
    return { value: r.quantity.value, name: r.name };
  };
  it('reads amounts with units, and a bare number in the line’s own unit', () => {
    expect(readAmount('350 g', 'g', read, readNumber)).toEqual({ amount: 350, unit: 'g' });
    expect(readAmount('1,5 kg', 'g', read, readNumber)).toEqual({ amount: 1.5, unit: 'kg' });
    expect(readAmount('40 portions', 'portion', read, readNumber)).toEqual({ amount: 40, unit: 'portion' });
    expect(readAmount('350', 'g', read, readNumber)).toEqual({ amount: 350, unit: 'g' });
    expect(readAmount('1½', 'l', read, readNumber)).toEqual({ amount: 1.5, unit: 'l' });
    expect(readAmount('3 lemons', 'lemon', read, readNumber)).toEqual({ amount: 3, unit: 'lemon' });
  });
  it('reads nothing from nothing, zero or words', () => {
    expect(readAmount('', 'g', read, readNumber)).toBeNull();
    expect(readAmount('0', 'g', read, readNumber)).toBeNull();
    expect(readAmount('0 g', 'g', read, readNumber)).toBeNull();
    expect(readAmount('lots', 'g', read, readNumber)).toBeNull();
    expect(readAmount('3 onions', 'lemon', read, readNumber)).toBeNull();
  });
});
