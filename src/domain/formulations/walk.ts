/**
 * Walking a formulation and every preparation it uses (GUS_ARCHITECTURE §4.5,
 * D113). One walker for scaling, allergens and costing, so they all agree.
 *
 * - Each appearance of a nested preparation is an OCCURRENCE, identified by its
 *   path (line ids from the root). Occurrences are never merged by preparation id.
 * - A CYCLE is a preparation already on the active path. The same preparation
 *   in two separate branches is not a cycle. Cycles are reported, never thrown.
 * - Live references resolve through the formulation in force; pinned ones use
 *   their formulation's adopted revision.
 * - Working quantities: the root at `factor`; a nested formulation at the share
 *   of its recorded yield that the line asks for. Without a recorded yield, or
 *   without a calculable line quantity, nested lines are shown as written and
 *   say why ("as needed; yield not recorded"). Nothing becomes zero.
 * Pure.
 */

import { convertAmount } from '../scaling/scaling';
import { scaleLine, type ScaledLine } from '../quantity/format';
import type { LineReading } from '../quantity/types';
import type { Formulation, FormulationChoice, FormulationRevision, Id, Ingredient, IngredientLine, Preparation, Product } from '../culinary/types';
import { resolveInForce, type InForce } from './inForce';

/** Everything the walker reads, indexed. Built once per screen or calculation. */
export interface CulinaryData {
  preparations: ReadonlyMap<Id, Preparation>;
  formulations: readonly Formulation[];
  formulationById: ReadonlyMap<Id, Formulation>;
  revisions: ReadonlyMap<Id, FormulationRevision>;
  choices: readonly FormulationChoice[];
  ingredients: ReadonlyMap<Id, Ingredient>;
  products: readonly Product[];
}

export function culinaryData(rows: {
  preparations: readonly Preparation[];
  formulations: readonly Formulation[];
  revisions: readonly FormulationRevision[];
  choices?: readonly FormulationChoice[];
  ingredients: readonly Ingredient[];
  products?: readonly Product[];
}): CulinaryData {
  return {
    preparations: new Map(rows.preparations.map((p) => [p.id, p])),
    formulations: rows.formulations,
    formulationById: new Map(rows.formulations.map((f) => [f.id, f])),
    revisions: new Map(rows.revisions.map((r) => [r.id, r])),
    choices: rows.choices ?? [],
    ingredients: new Map(rows.ingredients.map((i) => [i.id, i])),
    products: rows.products ?? [],
  };
}

/** A line as the quantity functions read it. */
export function lineReading(line: IngredientLine): LineReading {
  return {
    name: '',
    state: line.state || null,
    basis: line.basis,
    quantity: line.quantity,
    reference: null,
    uncertainties: line.uncertainties.map((u) => u.kind),
  };
}

export type UnscaledReason = 'yield-not-recorded' | 'quantity-not-calculable' | 'different-measure';

export interface WalkedLine {
  line: IngredientLine;
  groupId: Id;
  /** Line ids from the root to this line. */
  path: Id[];
  /** The working quantity: scaled when the factor is known, otherwise as written. */
  working: ScaledLine;
  /** Why this line couldn't be scaled with its formulation, if it couldn't. */
  unscaled: UnscaledReason | null;
  /** For a preparation line: what it resolved to, and its own lines. */
  nested: NestedOccurrence | null;
}

export type OccurrenceStatus = 'resolved' | 'unresolved' | 'none' | 'cycle' | 'missing' | 'no-revision';

export interface NestedOccurrence {
  preparationId: Id;
  status: OccurrenceStatus;
  formulationId: Id | null;
  revisionId: Id | null;
  via: 'choice' | 'single-candidate' | 'pinned' | null;
  /** For unresolved: the candidates and any suggestion (never a choice). */
  inForce: InForce | null;
  /** Share of the nested formulation's yield this line asks for; null when not calculable. */
  factor: number | null;
  unscaled: UnscaledReason | null;
  /** Preparation names from the root, for "Romesco → Roasted peppers → Romesco". */
  trail: string[];
  lines: WalkedLine[];
}

export interface FormulationWalk {
  formulationId: Id;
  revisionId: Id | null;
  status: 'resolved' | 'missing' | 'no-revision';
  factor: number;
  lines: WalkedLine[];
}

interface Context {
  data: CulinaryData;
  contexts: readonly (Id | null)[];
}

function walkRevision(revision: FormulationRevision, factor: number | null, unscaled: UnscaledReason | null, pathIds: Id[], prepPath: Id[], trail: string[], ctx: Context): WalkedLine[] {
  const out: WalkedLine[] = [];
  for (const group of revision.content.groups) {
    for (const line of group.lines) {
      const path = [...pathIds, line.id];
      const reading = lineReading(line);
      const working = scaleLine(reading, factor ?? 1, line.scaling);
      const nested = line.target.kind === 'preparation' ? nestedOccurrence(line, working, factor === null ? (unscaled ?? 'quantity-not-calculable') : null, path, prepPath, trail, ctx) : null;
      out.push({ line, groupId: group.id, path, working, unscaled: factor === null ? unscaled : null, nested });
    }
  }
  return out;
}

function nestedOccurrence(line: IngredientLine, working: ScaledLine, inheritedUnscaled: UnscaledReason | null, path: Id[], prepPath: Id[], trail: string[], ctx: Context): NestedOccurrence {
  const target = line.target as Extract<IngredientLine['target'], { kind: 'preparation' }>;
  const preparation = ctx.data.preparations.get(target.preparationId);
  const name = preparation?.name ?? 'Unknown preparation';
  const base = { preparationId: target.preparationId, trail: [...trail, name], lines: [] as WalkedLine[], factor: null, unscaled: null, inForce: null };
  if (!preparation) return { ...base, status: 'missing', formulationId: null, revisionId: null, via: null };
  if (prepPath.includes(target.preparationId)) return { ...base, status: 'cycle', formulationId: null, revisionId: null, via: null };

  let formulationId: Id | null = null;
  let via: NestedOccurrence['via'] = null;
  let inForce: InForce | null = null;
  if (target.formulationId) {
    formulationId = target.formulationId;
    via = 'pinned';
  } else {
    inForce = resolveInForce(target.preparationId, ctx.contexts, ctx.data);
    if (inForce.status !== 'resolved') return { ...base, inForce, status: inForce.status === 'none' ? 'none' : 'unresolved', formulationId: null, revisionId: null, via: null };
    formulationId = inForce.formulationId;
    via = inForce.via;
  }
  const formulation = ctx.data.formulationById.get(formulationId);
  if (!formulation) return { ...base, inForce, status: 'missing', formulationId, revisionId: null, via };
  const revision = formulation.adoptedRevisionId ? ctx.data.revisions.get(formulation.adoptedRevisionId) : undefined;
  if (!revision) return { ...base, inForce, status: 'no-revision', formulationId, revisionId: null, via };

  // How much of the nested formulation's yield this line asks for.
  let factor: number | null = null;
  let unscaled: UnscaledReason | null = inheritedUnscaled;
  if (!unscaled) {
    const yieldValue = revision.yield?.quantity.value;
    const value = working.value;
    if (!yieldValue || yieldValue.kind !== 'exact' || yieldValue.amount <= 0) unscaled = 'yield-not-recorded';
    else if (value.kind !== 'exact' && value.kind !== 'approximate') unscaled = 'quantity-not-calculable';
    else {
      const inYieldUnits = convertAmount(value.amount, value.unit, yieldValue.unit);
      if (inYieldUnits === null) unscaled = 'different-measure';
      else factor = inYieldUnits / yieldValue.amount;
    }
  }
  const lines = walkRevision(revision, factor, unscaled, path, [...prepPath, target.preparationId], [...trail, name], ctx);
  return { ...base, inForce, status: 'resolved', formulationId, revisionId: revision.id, via, factor, unscaled, lines };
}

/** Walks a formulation's adopted revision (or the revision given) at `factor`. */
export function walkFormulation(formulationId: Id, contexts: readonly (Id | null)[], data: CulinaryData, options: { factor?: number; revisionId?: Id } = {}): FormulationWalk {
  const factor = options.factor ?? 1;
  const formulation = data.formulationById.get(formulationId);
  if (!formulation) return { formulationId, revisionId: null, status: 'missing', factor, lines: [] };
  const revisionId = options.revisionId ?? formulation.adoptedRevisionId;
  const revision = revisionId ? data.revisions.get(revisionId) : undefined;
  if (!revision) return { formulationId, revisionId: null, status: 'no-revision', factor, lines: [] };
  const preparation = data.preparations.get(formulation.preparationId);
  const lines = walkRevision(revision, factor, null, [], [formulation.preparationId], [preparation?.name ?? ''], { data, contexts });
  return { formulationId, revisionId: revision.id, status: 'resolved', factor, lines };
}

/** Every walked line, depth first. */
export function* allLines(lines: readonly WalkedLine[]): Generator<WalkedLine> {
  for (const line of lines) {
    yield line;
    if (line.nested) yield* allLines(line.nested.lines);
  }
}

/** The occurrences that aren't fully resolved, with their trails: what a calculation must report as limited. */
export function limitations(lines: readonly WalkedLine[]): { path: Id[]; trail: string[]; status: OccurrenceStatus }[] {
  const found: { path: Id[]; trail: string[]; status: OccurrenceStatus }[] = [];
  for (const line of allLines(lines)) {
    if (line.nested && line.nested.status !== 'resolved') found.push({ path: line.path, trail: line.nested.trail, status: line.nested.status });
  }
  return found;
}
