/**
 * What archiving or restoring a formulation would change in force (W5.7). Pure.
 *
 * Archiving the formulation in force never silently selects another: before
 * anything is written the chef is shown, for every context, what is in force
 * now and what the rules would give afterwards, and decides for each kitchen
 * where it was in force (keep it in force while archived, choose another, or
 * leave it to the rules, which may give "unresolved"). These functions only
 * compare; the decisions are recorded by `src/data/archive.ts`.
 */

import type { Formulation, Id } from '../culinary/types';
import { resolveInForce, type InForce, type InForceData } from './inForce';

export interface InForceChange {
  contextId: Id | null;
  before: InForce;
  after: InForce;
}

/** A stable description of a result, for comparing two of them. */
export function inForceKey(r: InForce): string {
  if (r.status === 'resolved') return `resolved:${r.formulationId}`;
  if (r.status === 'unresolved') return `unresolved:${r.reason}:${[...r.candidates].sort().join(',')}`;
  return 'none';
}

/** The contexts (kitchens, and null for "no kitchen") whose result differs between two states of the data. */
export function inForceChanges(preparationId: Id, contexts: readonly (Id | null)[], before: InForceData, after: InForceData): InForceChange[] {
  return contexts
    .map((contextId) => ({ contextId, before: resolveInForce(preparationId, [contextId], before), after: resolveInForce(preparationId, [contextId], after) }))
    .filter((c) => inForceKey(c.before) !== inForceKey(c.after));
}

/** The data as it would be with these formulations archived at `at` and these choices gone. */
export function withArchived(data: InForceData, formulationIds: readonly Id[], at: string, removedChoiceIds: readonly Id[] = []): InForceData {
  const ids = new Set(formulationIds);
  const removed = new Set(removedChoiceIds);
  return {
    formulations: data.formulations.map((f): Formulation => (ids.has(f.id) ? { ...f, archivedAt: at } : f)),
    choices: data.choices.filter((c) => !removed.has(c.id)),
  };
}

/** The data as it would be with this formulation restored. */
export function withRestored(data: InForceData, formulationIds: readonly Id[]): InForceData {
  const ids = new Set(formulationIds);
  return { formulations: data.formulations.map((f): Formulation => (ids.has(f.id) ? { ...f, archivedAt: null } : f)), choices: data.choices };
}
