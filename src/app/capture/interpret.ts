/**
 * From a capture to a recipe (F3.4; GUS §39–§43, GUS_ARCHITECTURE §7.3). The
 * shared interpretation workflow: original → interpretation → draft → review
 * → adoption. Nothing here adopts anything, and nothing reads a photo or a
 * recording: the chef interprets, in the ordinary draft editor, beside the
 * original.
 *
 * - **Use as evidence**: kept against the formulation's current version (and
 *   a line or step, where the chef says), pending until they decide.
 * - **Worked in**: the chef says the draft now carries it. Interpretation is
 *   a derivation, so the formulation is tightened to at least the capture's
 *   restriction (§7.4 rule 4), never loosened, and the chef is told.
 * - **New recipe from this**: a new preparation whose restriction is at least
 *   the capture's, linked back to it (with the part it came from, A-11).
 * - **Set aside**: kept, not used.
 */

import { link, setCaptureStatus, setEvidenceOutcome } from '../../data/captures';
import { setFormulationRestriction } from '../../data/culinary';
import { headRevision } from '../../data/drafts';
import type { GusDatabase } from '../../data/schema';
import type { EvidenceOutcome } from '../../domain/capture/types';
import { isAtLeastAsStrict, strictest, type Restriction } from '../../domain/restriction/restriction';
import { createPreparation, type Classification } from '../formulations/create';

export class InterpretError extends Error {}

async function liveCapture(db: GusDatabase, captureId: string) {
  const capture = await db.captures.get(captureId);
  if (!capture || capture.deletedAt) throw new InterpretError('That capture no longer exists.');
  return capture;
}

/**
 * Keeps a capture as evidence for a formulation's current version: its
 * adopted revision, or its latest when none is adopted. Refused for a
 * formulation with no version yet (there's nothing to keep it against).
 */
export async function useAsEvidence(db: GusDatabase, captureId: string, target: { formulationId: string; elementId: string | null; part: string | null }): Promise<string> {
  return db.transaction(async (db) => {
    await liveCapture(db, captureId);
    const formulation = await db.formulations.get(target.formulationId);
    if (!formulation || formulation.deletedAt) throw new InterpretError('That formulation no longer exists.');
    const head = await headRevision(db, formulation);
    if (!head) throw new InterpretError('That formulation has no version yet to keep evidence against. Link the capture to it instead.');
    if (target.elementId) {
      const ids = [...head.content.groups.flatMap((g) => g.lines.map((l) => l.id)), ...head.content.steps.map((s) => s.id)];
      if (!ids.includes(target.elementId)) throw new InterpretError('That line or step isn’t in the current version.');
    }
    return link(db, { kind: 'capture', id: captureId }, { kind: 'formulation', id: formulation.id, revisionId: head.id, elementId: target.elementId }, { role: 'evidence', createdBy: 'chef', part: target.part });
  });
}

export interface OutcomeResult {
  /** The formulation's restriction, when recording the outcome tightened it. */
  tightenedTo: Restriction | null;
}

/**
 * Records what the chef did with a piece of evidence. Worked in: the
 * formulation is tightened to the capture's restriction where that's
 * stricter. When none of the capture's evidence is still pending, the
 * capture leaves the Inbox as organised (set aside stays set aside).
 */
export async function recordOutcome(db: GusDatabase, associationId: string, outcome: Exclude<EvidenceOutcome, 'pending'>): Promise<OutcomeResult> {
  return db.transaction(async (db) => {
    const a = await db.associations.get(associationId);
    if (!a || a.deletedAt || a.role !== 'evidence' || a.from.kind !== 'capture') throw new InterpretError('That evidence no longer exists.');
    const capture = await liveCapture(db, a.from.id);
    await setEvidenceOutcome(db, associationId, outcome);
    let tightenedTo: Restriction | null = null;
    if (outcome === 'worked-in') {
      const formulation = await db.formulations.get(a.to.id);
      if (formulation && !formulation.deletedAt && !isAtLeastAsStrict(formulation.restriction, capture.restriction)) {
        tightenedTo = strictest(formulation.restriction, capture.restriction);
        await setFormulationRestriction(db, formulation.id, tightenedTo, null);
      }
    }
    const evidence = (await db.associations.where('fromKey').equals(`capture:${capture.id}`).toArray()).filter((x) => !x.deletedAt && x.role === 'evidence');
    if (capture.status === 'open' && evidence.every((x) => x.outcome !== 'pending')) await setCaptureStatus(db, capture.id, 'organised');
    return { tightenedTo };
  });
}

/**
 * Records an outcome and says how to take it back. Undo reverses only what
 * is still as this left it (a precondition, like adoption's, D135): if the
 * outcome has been changed since (another window, say), Undo is refused and
 * changes nothing; the capture's status goes back only if nothing has changed
 * it since. A recipe tightened by "worked in" stays tightened: loosening is
 * only ever the chef's recorded choice (§7.4 rule 5), and the restriction may
 * be justified by other evidence or later changes.
 */
export async function recordOutcomeWithUndo(db: GusDatabase, associationId: string, outcome: Exclude<EvidenceOutcome, 'pending'>): Promise<OutcomeResult & { undo: () => Promise<void> }> {
  const a = await db.associations.get(associationId);
  const before = a?.outcome ?? 'pending';
  const statusBefore = a ? (await db.captures.get(a.from.id))?.status : undefined;
  const result = await recordOutcome(db, associationId, outcome);
  const statusAfter = a ? (await db.captures.get(a.from.id))?.status : undefined;
  return {
    ...result,
    undo: async () => {
      await db.transaction(async (db) => {
        const now = await db.associations.get(associationId);
        if (!now || now.deletedAt || now.outcome !== outcome) throw new InterpretError('That evidence has changed since, so nothing was undone.');
        await setEvidenceOutcome(db, associationId, before);
        if (!a || !statusBefore) return;
        const capture = await db.captures.get(a.from.id);
        if (capture && !capture.deletedAt && capture.status === statusAfter) await setCaptureStatus(db, a.from.id, statusBefore);
      });
    },
  };
}

/** Which classifications a recipe made from this capture may have: never looser than the capture. */
export function classificationsFrom(captureRestriction: Restriction): Classification[] {
  return (['workplace', 'unknown', 'personal'] as Classification[]).filter((c) => isAtLeastAsStrict(c as Restriction, captureRestriction));
}

/**
 * A new preparation interpreted from a capture (or from one part of it): a
 * blank draft to fill in beside the original. Its restriction is at least
 * the capture's. The capture is linked to it, and leaves the Inbox.
 */
export async function newRecipeFromCapture(
  db: GusDatabase,
  captureId: string,
  input: { name: string; classification: Classification; kitchenId: string | null; part: string | null },
): Promise<{ preparationId: string; formulationId: string; associationId: string }> {
  return db.transaction(async (db) => {
    const capture = await liveCapture(db, captureId);
    if (!isAtLeastAsStrict(input.classification as Restriction, capture.restriction)) {
      throw new InterpretError('A recipe made from this capture can’t be less restricted than the capture. Change the capture’s workplace status first if you know better.');
    }
    const made = await createPreparation(db, { name: input.name, classification: input.classification, kitchenId: input.kitchenId });
    const associationId = await link(db, { kind: 'capture', id: captureId }, { kind: 'preparation', id: made.preparationId }, { role: 'about', createdBy: 'chef', part: input.part });
    if (capture.status === 'open') await setCaptureStatus(db, captureId, 'organised');
    return { ...made, associationId };
  });
}
