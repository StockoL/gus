/**
 * Creating preparations and formulations, and deriving them (S2; GUS §14,
 * GUS_ARCHITECTURE §4.1–§4.2, §4.6, §7.4; D130).
 *
 * Classification at creation (D130): "Does this formulation contain workplace
 * material?"
 *   workplace  → restriction `workplace`; the kitchen suggested by the caller
 *                (the current kitchen) is kept, and editable later;
 *   personal   → "Not workplace material": restriction `personal`, recorded as
 *                the chef's assertion. It establishes no ownership,
 *                redistribution rights or personal practice. No kitchen;
 *   unknown    → "Not sure yet" (the default): restriction `unknown`, which is
 *                treated as workplace for anything leaving the device. No kitchen.
 * Restriction, kitchen and personal practice stay independent: personal practice
 * starts as not recorded, development as not recorded. Nothing more is asked
 * before editing.
 *
 * Derivation (copy or adaptation, of the same preparation or as a new, related
 * but independent one): the new formulation inherits the strictest restriction
 * of its source (§7.4 rule 4). The chef may make it stricter, never looser:
 * creation is not a way round an inherited restriction. Content is copied with
 * new element ids and `derivedFromLineId` (§4.6), into a draft; nothing is
 * adopted until the chef adopts it.
 *
 * A new formulation is never chosen as the one in force: that stays a deliberate
 * act (D100).
 */

import { blankContent, deriveContent } from '../../domain/formulations/editing';
import type { Derivation } from '../../domain/culinary/types';
import { inherit, isAtLeastAsStrict, type LooseningAssertion, type Restriction } from '../../domain/restriction/restriction';
import { headRevision, startDraftWith } from '../../data/drafts';
import { createRecord, ensureNotebook } from '../../data/records';
import type { Formulation, GusDatabase, Preparation } from '../../data/schema';

export type Classification = 'workplace' | 'personal' | 'unknown';

export class CreateError extends Error {}

/** The chef's assertion behind "Not workplace material": who (this device) and when. */
export async function assertionNow(db: GusDatabase, reason?: string): Promise<LooseningAssertion> {
  const { device } = await ensureNotebook(db);
  return { assertedBy: `device ${device.deviceId}`, at: new Date().toISOString(), ...(reason ? { reason } : {}) };
}

function formulationFields(preparationId: string, restriction: Restriction, kitchenId: string | null, assertion: LooseningAssertion | null, extra: Partial<Formulation> = {}) {
  return {
    preparationId,
    name: '',
    restriction,
    kitchenId,
    personalPractice: null,
    sourceRefs: [],
    derivedFrom: null,
    development: null,
    labelIds: [],
    note: '',
    batchLimit: null,
    adoptedRevisionId: null,
    archivedAt: null,
    legacy: null,
    restrictionAssertion: assertion,
    ...extra,
  } satisfies Omit<Formulation, 'id' | 'aggregateId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedBy' | 'epoch' | 'vv' | 'dot'>;
}

async function classified(db: GusDatabase, classification: Classification, suggestedKitchenId: string | null) {
  return {
    restriction: classification as Restriction,
    kitchenId: classification === 'workplace' ? suggestedKitchenId : null,
    assertion: classification === 'personal' ? await assertionNow(db) : null,
  };
}

/** A new preparation with its first formulation, and a blank draft to fill in. */
export async function createPreparation(db: GusDatabase, input: { name: string; classification: Classification; kitchenId: string | null }): Promise<{ preparationId: string; formulationId: string }> {
  const name = input.name.trim();
  if (!name) throw new CreateError('A preparation needs a name.');
  return db.transaction(async (db) => {
    const preparationId = await createRecord<Preparation>(db, 'preparations', { name, aliases: [], typeId: null, tagIds: [], archivedAt: null });
    const c = await classified(db, input.classification, input.kitchenId);
    const formulationId = await createRecord<Formulation>(db, 'formulations', formulationFields(preparationId, c.restriction, c.kitchenId, c.assertion));
    await startDraftWith(db, formulationId, blankContent(), null);
    return { preparationId, formulationId };
  });
}

/** Another formulation of an existing preparation, blank, with a draft. */
export async function createFormulation(db: GusDatabase, preparationId: string, input: { name: string; classification: Classification; kitchenId: string | null }): Promise<string> {
  return db.transaction(async (db) => {
    const preparation = await db.preparations.get(preparationId);
    if (!preparation || preparation.deletedAt) throw new CreateError('That preparation no longer exists.');
    const c = await classified(db, input.classification, input.kitchenId);
    const formulationId = await createRecord<Formulation>(db, 'formulations', formulationFields(preparationId, c.restriction, c.kitchenId, c.assertion, { name: input.name.trim() }));
    await startDraftWith(db, formulationId, blankContent(), null);
    return formulationId;
  });
}

/**
 * Derives a formulation from another one's head (or the revision given).
 * - `asPreparation` makes it a new, related but independent preparation
 *   (béarnaise from hollandaise); otherwise it's another formulation of the same one.
 * - `stricter` lets the chef tighten the inherited restriction; anything looser
 *   than the source is refused.
 */
export async function deriveFormulation(
  db: GusDatabase,
  sourceFormulationId: string,
  input: { relation: Derivation['relation']; name: string; note?: string; revisionId?: string; asPreparation?: string; stricter?: Restriction },
): Promise<{ preparationId: string; formulationId: string }> {
  return db.transaction(async (db) => {
    const source = await db.formulations.get(sourceFormulationId);
    if (!source || source.deletedAt) throw new CreateError('That formulation no longer exists.');
    const revision = input.revisionId ? await db.formulationRevisions.get(input.revisionId) : await headRevision(db, source);
    if (!revision || revision.deletedAt || revision.formulationId !== source.id) throw new CreateError('There’s nothing recorded in that formulation to derive from.');

    const inherited = inherit(source.restriction);
    if (input.stricter && !isAtLeastAsStrict(input.stricter, inherited)) throw new CreateError('A derived formulation can’t be less restricted than what it came from.');
    const restriction = input.stricter ?? inherited;

    let preparationId = source.preparationId;
    if (input.asPreparation !== undefined) {
      const name = input.asPreparation.trim();
      if (!name) throw new CreateError('The new preparation needs a name.');
      preparationId = await createRecord<Preparation>(db, 'preparations', { name, aliases: [], typeId: null, tagIds: [], archivedAt: null });
    }
    const derivedFrom: Derivation = { formulationId: source.id, revisionId: revision.id, relation: input.relation, note: input.note?.trim() ?? '' };
    const formulationId = await createRecord<Formulation>(db, 'formulations', formulationFields(preparationId, restriction, null, null, { name: input.name.trim(), derivedFrom }));
    await startDraftWith(db, formulationId, deriveContent(revision.content), revision.yield ? structuredClone(revision.yield) : null);
    return { preparationId, formulationId };
  });
}
