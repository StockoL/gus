/**
 * What the capture page and a recipe do with uncertainties (F3-C, D176): the
 * same actions in both places. Each passes back the change it was shown at,
 * so an action from a screen that's out of date is refused, not applied.
 */

import { undoCaptureChange } from '../../data/captures';
import { deleteUncertainty, recordUncertainty, reopenUncertainty, resolveUncertainty } from '../../data/uncertainties';
import type { ResolutionKind, UncertaintyView } from '../../domain/capture/types';
import type { GusDatabase } from '../../data/schema';

export function uncertaintyActions(db: GusDatabase) {
  return {
    resolve: (u: UncertaintyView, r: { kind: ResolutionKind; note: string }) => resolveUncertainty(db, u.id, r, u.dot),
    reopen: (u: UncertaintyView) => reopenUncertainty(db, u.id, u.dot),
    remove: async (u: UncertaintyView) => {
      const undo = await deleteUncertainty(db, u.id);
      return { text: 'Deleted. Nothing it was about has changed.', undo: () => undoCaptureChange(db, undo) };
    },
  };
}

/**
 * Says that one piece of evidence disagrees with the others chosen. All must
 * be evidence for the same recipe; nothing is compared or decided here.
 */
export async function recordDisagreement(db: GusDatabase, from: { associationId: string; formulationId: string }, others: readonly string[], note: string): Promise<string> {
  return recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: from.formulationId }, evidenceIds: [from.associationId, ...others], note });
}
