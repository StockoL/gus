/**
 * The formulation in force (GUS_ARCHITECTURE §4.4; D100 as amended by D122
 * and D123). Pure.
 *
 * For each context in order (today: the current kitchen):
 *   1. a valid explicit operational choice for that context: the formulation
 *      is this preparation's and has an adopted revision. A deliberately chosen
 *      experimental formulation counts, and so does one the chef chose to keep
 *      in force while archiving it (W5.7: archiving never silently selects
 *      another). A new choice can't name an archived one (`isOperational`);
 *   2. otherwise the sole *eligible* formulation associated with that kitchen;
 *   3. several eligible kitchen formulations: unresolved, the chef chooses;
 *   4. no eligible kitchen formulation: the sole eligible formulation of the
 *      chef's personal practice (`personalPractice === true`; not recorded and
 *      "no" never qualify, and disclosure restriction plays no part);
 *   5. several eligible personal formulations: unresolved, the chef chooses;
 *   6. none eligible: unresolved.
 * Several candidates are never decided by ownership, recency, order or priority.
 *
 * Eligible for automatic resolution (tiers 2 and 4): not archived, not
 * experimental, with an adopted revision, and recorded as established. Not
 * recorded development is *not* established. (Until schema v7 a Mep
 * compatibility rule also made some imported formulations eligible; the v7
 * upgrade kept what it resolved as recorded choices, D169.)
 */

import type { Formulation, FormulationChoice, Id } from '../culinary/types';

export type InForce =
  | { status: 'resolved'; formulationId: Id; via: 'choice' | 'single-candidate'; contextId: Id | null }
  | {
      status: 'unresolved';
      /** Why: several eligible formulations, or none that can be used automatically. */
      reason: 'several' | 'none-eligible';
      /** Formulations that can be chosen for operational use (not archived, adopted). */
      candidates: Id[];
      contextId: Id | null;
    }
  | { status: 'none' };

export interface InForceData {
  formulations: readonly Formulation[];
  choices: readonly FormulationChoice[];
}

/** Can this formulation be in force at all (chosen, or automatically)? Reading and development need neither. */
export function isOperational(f: Formulation): boolean {
  return !f.archivedAt && f.adoptedRevisionId !== null;
}

/** Eligible for automatic resolution (tiers 2 and 4). */
export function isAutoEligible(f: Formulation): boolean {
  return isOperational(f) && f.development === 'established';
}

/** Can an explicit choice keep this formulation in force? Adopted, archived or not (W5.7). */
export function canStayChosen(f: Formulation): boolean {
  return f.adoptedRevisionId !== null;
}

/** Which formulation of `preparationId` is in force, for the contexts given (most specific first). */
export function resolveInForce(preparationId: Id, contexts: readonly (Id | null)[], data: InForceData): InForce {
  const all = data.formulations.filter((f) => f.preparationId === preparationId);
  const own = all.filter((f) => !f.archivedAt);
  const kept = all.filter((f) => f.archivedAt && canStayChosen(f));
  if (own.length === 0 && kept.length === 0) return { status: 'none' };
  const operational = own.filter(isOperational);
  const eligible = operational.filter(isAutoEligible);
  const ordered = contexts.length ? contexts : [null];
  let reason: 'several' | 'none-eligible' = 'none-eligible';
  for (const contextId of ordered) {
    if (contextId !== null) {
      const choice = data.choices.find((c) => c.contextKind === 'kitchen' && c.contextId === contextId && c.preparationId === preparationId);
      if (choice && (operational.some((f) => f.id === choice.formulationId) || kept.some((f) => f.id === choice.formulationId))) return { status: 'resolved', formulationId: choice.formulationId, via: 'choice', contextId };
    }
    const here = contextId === null ? [] : eligible.filter((f) => f.kitchenId === contextId);
    const candidates = here.length > 0 ? here : eligible.filter((f) => f.personalPractice === true);
    if (candidates.length === 1) return { status: 'resolved', formulationId: candidates[0]!.id, via: 'single-candidate', contextId };
    if (candidates.length > 1 && contextId === ordered[0]) reason = 'several';
  }
  // Every formulation archived and none kept in force by a choice: as if there were none.
  if (own.length === 0) return { status: 'none' };
  return { status: 'unresolved', reason, candidates: operational.map((f) => f.id), contextId: ordered[0] ?? null };
}
