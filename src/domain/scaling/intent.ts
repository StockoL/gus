/**
 * Working-quantity intentions (F2-S; GUS §23, D102, D174). What the chef asked
 * for, kept as they asked it, and turned into the one factor the formulation
 * walker applies (`walk.ts`). Three ways of asking:
 * - **by a multiplier**: "×1.75";
 * - **to make a yield**: "make 3 l" of a recipe that makes 2 l;
 * - **from what I have**: "I have 350 g dill" where the recipe says 200 g.
 *   A direct line naming a nested preparation anchors the same way ("750 ml
 *   of the 1 l of stock").
 *
 * The calculations are the ones already proven for Mep and the comparison
 * screen (`scaling.ts → yieldFactor, convertAmount`): units convert within a
 * kind of measure, and across mass and volume or counts only with the
 * ingredient's recorded density or the chef's own weights. Nothing here writes
 * anything: a working quantity is a derived view, never the formulation.
 *
 * Anchor rules (F2-S directive §5):
 * - exact amounts anchor directly;
 * - approximate amounts anchor by their nominal amount, and the result is
 *   marked approximate;
 * - a range anchors only through a reference amount the chef chose within it
 *   (never assumed; the midpoint is only offered);
 * - qualitative, unknown and relative amounts never anchor;
 * - lines that don't scale proportionally (fixed, adjust, not scalable) never
 *   anchor.
 * Pure: no database, no DOM.
 */

import type { Id, IngredientLine, RevisionYield } from '../culinary/types';
import type { QuantityValue } from '../quantity/types';
import { convertAmount, yieldFactor, type Weights } from './scaling';

/** What the chef asked for, in their own terms. */
export type ScaleIntent =
  | { by: 'factor'; factor: number }
  | { by: 'yield'; amount: number; unit: string }
  | {
      by: 'anchor';
      lineId: Id;
      /** What the chef has. */
      have: { amount: number; unit: string };
      /** For a line written as a range: the amount within it the chef chose to scale from. */
      reference: number | null;
    };

/** Why an intention can't be turned into working quantities. Each has words in the UI. */
export type ScaleProblem =
  | 'factor-out-of-range'
  | 'have-not-positive'
  | 'yield-not-recorded'
  | 'yield-range'
  | 'yield-not-calculable'
  | 'yield-different-measure'
  | 'anchor-not-found'
  | 'anchor-not-calculable'
  | 'anchor-fixed'
  | 'anchor-adjust'
  | 'anchor-not-scalable'
  | 'anchor-needs-reference'
  | 'anchor-reference-outside'
  | 'anchor-different-measure';

/** The largest and smallest multipliers accepted: beyond them, a typing slip is likelier than a batch. */
export const MIN_FACTOR = 0.01;
export const MAX_FACTOR = 1000;

/** An intention turned into a factor, with what it was worked out from. */
export interface ResolvedScale {
  factor: number;
  /** Worked out from an approximate amount or yield: the working quantities are approximate too. */
  approximate: boolean;
}

export type ScaleResult = ({ ok: true } & ResolvedScale) | { ok: false; problem: ScaleProblem };

/** What an anchor line offers: an amount to scale from, a range to choose within, or why it can't anchor. */
export type AnchorBasis =
  | { kind: 'amount'; amount: number; unit: string; approximate: boolean }
  | { kind: 'range'; min: number; max: number; unit: string; approximate: boolean }
  | { kind: 'not-anchor'; problem: ScaleProblem };

/** Whether a line can anchor the scale, and on what (directive §5). */
export function anchorBasis(line: IngredientLine): AnchorBasis {
  if (line.scaling === 'fixed') return { kind: 'not-anchor', problem: 'anchor-fixed' };
  if (line.scaling === 'adjust') return { kind: 'not-anchor', problem: 'anchor-adjust' };
  if (line.scaling === 'not-scalable') return { kind: 'not-anchor', problem: 'anchor-not-scalable' };
  const v: QuantityValue = line.quantity.value;
  if (v.kind === 'exact' && v.amount > 0) return { kind: 'amount', amount: v.amount, unit: v.unit, approximate: false };
  if (v.kind === 'approximate' && v.amount > 0) return { kind: 'amount', amount: v.amount, unit: v.unit, approximate: true };
  if (v.kind === 'range' && v.min > 0 && v.max >= v.min) return { kind: 'range', min: v.min, max: v.max, unit: v.unit, approximate: v.approximate };
  return { kind: 'not-anchor', problem: 'anchor-not-calculable' };
}

/**
 * `have` expressed in the line's unit: directly, through the ingredient's
 * weights, or through a stated container ("2 × 400 g tins": 600 g is 1½ tins).
 */
function haveInLineUnit(line: IngredientLine, unit: string, have: { amount: number; unit: string }, weights: Weights): number | null {
  const direct = convertAmount(have.amount, have.unit, unit, weights);
  if (direct !== null) return direct;
  const container = line.quantity.container;
  if (!container || container.size.amount <= 0) return null;
  const inSizeUnit = convertAmount(have.amount, have.unit, container.size.unit, weights);
  return inSizeUnit === null ? null : inSizeUnit / container.size.amount;
}

/** Everything resolving needs from the formulation being read. */
export interface ScaleContext {
  /** The revision's direct lines (not nested ones: a deep-tree anchor isn't offered). */
  lines: readonly IngredientLine[];
  yield: RevisionYield | null;
  /** Recorded weights for a line's ingredient; none for a preparation. */
  weightsOf: (line: IngredientLine) => Weights;
}

/** Turns an intention into a factor, or says why it can't be (never a guess). */
export function resolveScale(intent: ScaleIntent, ctx: ScaleContext): ScaleResult {
  if (intent.by === 'factor') {
    const f = intent.factor;
    return Number.isFinite(f) && f >= MIN_FACTOR && f <= MAX_FACTOR ? { ok: true, factor: f, approximate: false } : { ok: false, problem: 'factor-out-of-range' };
  }

  if (intent.by === 'yield') {
    if (!(intent.amount > 0)) return { ok: false, problem: 'have-not-positive' };
    const v = ctx.yield?.quantity.value;
    if (!v || v.kind === 'unknown') return { ok: false, problem: 'yield-not-recorded' };
    if (v.kind === 'range') return { ok: false, problem: 'yield-range' };
    if ((v.kind !== 'exact' && v.kind !== 'approximate') || v.amount <= 0) return { ok: false, problem: 'yield-not-calculable' };
    const f = yieldFactor({ amount: v.amount, unit: v.unit }, intent);
    if (f === null) return { ok: false, problem: 'yield-different-measure' };
    return bounded(f, v.kind === 'approximate');
  }

  if (!(intent.have.amount > 0)) return { ok: false, problem: 'have-not-positive' };
  const line = ctx.lines.find((l) => l.id === intent.lineId);
  if (!line) return { ok: false, problem: 'anchor-not-found' };
  const basis = anchorBasis(line);
  if (basis.kind === 'not-anchor') return { ok: false, problem: basis.problem };
  let amount: number;
  if (basis.kind === 'range') {
    if (intent.reference === null) return { ok: false, problem: 'anchor-needs-reference' };
    if (!(intent.reference >= basis.min && intent.reference <= basis.max)) return { ok: false, problem: 'anchor-reference-outside' };
    amount = intent.reference;
  } else {
    amount = basis.amount;
  }
  const have = haveInLineUnit(line, basis.unit, intent.have, ctx.weightsOf(line));
  if (have === null || have <= 0) return { ok: false, problem: 'anchor-different-measure' };
  return bounded(have / amount, basis.approximate);
}

function bounded(factor: number, approximate: boolean): ScaleResult {
  return Number.isFinite(factor) && factor >= MIN_FACTOR && factor <= MAX_FACTOR ? { ok: true, factor, approximate } : { ok: false, problem: 'factor-out-of-range' };
}

/** The midpoint of a range, offered (never assumed) as the reference amount. */
export function midpoint(min: number, max: number): number {
  return (min + max) / 2;
}

/**
 * Reads what the chef typed for an amount: "350 g", "350g", "1,5 kg", "2 l",
 * "40 portions", or a bare number ("350", "1½"), which is in `defaultUnit`,
 * the unit of what's being scaled from. Units are the recipe reader's own
 * (`readLine`, passed in as `read`), so "grams", "litres" and the rest read as
 * they do in a recipe. A count named after the thing ("3 lemons") is accepted
 * when it names `defaultUnit`. null when there's no positive amount.
 */
export function readAmount(
  text: string,
  defaultUnit: string,
  read: (text: string) => { value: QuantityValue; name: string },
  readNumber: (text: string) => number | null,
): { amount: number; unit: string } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const bare = readNumber(trimmed);
  if (bare !== null) return bare > 0 ? { amount: bare, unit: defaultUnit } : null;
  const { value: v, name } = read(trimmed);
  if (v.kind !== 'exact' || !(v.amount > 0)) return null;
  if (!name) return { amount: v.amount, unit: v.unit };
  const named = name.toLowerCase().replace(/(es|s)$/, '');
  return defaultUnit.toLowerCase().replace(/(es|s)$/, '') === named ? { amount: v.amount, unit: defaultUnit } : null;
}
