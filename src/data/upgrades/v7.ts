/**
 * Schema v7 (D169): retiring what Gus kept for Mep compatibility (D168).
 *
 * v7 removes three tables (`formulationChoiceSuggestions`, `legacyRecords`,
 * `importMap`), the rule that let a formulation imported from Mep be used
 * automatically, and the `legacy` field on formulations. Two things must not
 * be lost on the way:
 *
 *  1. **What was in force.** Where the retired rule decided which formulation
 *     a kitchen used, the upgrade records that formulation as a choice made by
 *     the upgrade (`madeBy: 'upgrade'`), never as the chef's decision. Only
 *     where the result would otherwise change; nothing else is chosen.
 *  2. **Where a formulation came from.** A legacy field that records something
 *     becomes a source (kind unknown, with the recorded text), as a recorded
 *     change to the formulation. Historical revisions aren't touched.
 *
 * The plan is pure and made from the rows as they were at v6, before the v7
 * row fixes (rowFixes.ts), so a database upgrade and a restore of an older
 * backup make the same plan. Ids are derived from what they're about, so two
 * devices upgrading copies of one notebook make the same records (F9 note:
 * each still makes them as its own change, with its own dots).
 *
 * The reverse can't be kept: where several formulations could be in force
 * before (the chef was asked to choose) and the retired rule's going leaves
 * one, the ordinary rules now use that one, a formulation the chef recorded as
 * established. No choice can record "still undecided", so the plan lists
 * these (`newlyResolved`) for the upgrade's report instead of inventing one.
 *
 * The no-kitchen context (a notebook with no kitchens) can't hold a choice:
 * where the retired rule decided it, the result may become unresolved, and
 * the plan lists those preparations (`noKitchenChanges`). A Mep import always
 * made kitchens, so this is expected to be empty.
 */

import type { Database } from '../store/database';
import { fixChoiceV7, fixFormulationV7 } from '../rowFixes';
import { createRecord, updateRecord } from '../records';
import { resolveInForce } from '../../domain/formulations/inForce';
import type { Formulation, FormulationChoice, GusDatabase, Source } from '../schema';

type Row = Record<string, unknown>;

/** A formulation row as schema v6 stored it (only what the v6 rule read). */
interface V6Formulation {
  id: string;
  preparationId: string;
  kitchenId: string | null;
  archivedAt: string | null;
  adoptedRevisionId: string | null;
  development: 'established' | 'experimental' | null;
  personalPractice: boolean | null;
  restriction: Formulation['restriction'];
  sourceRefs: { sourceId: string; locator: string | null }[];
  legacy?: { sourceCategory: 'house' | 'mine' | 'book' | 'idea' | null; readiness: 'draft' | 'ready' | null; attributionText: string | null } | null;
  deletedAt: string | null;
}

interface V6Choice {
  id: string;
  contextKind: 'kitchen';
  contextId: string;
  preparationId: string;
  formulationId: string;
  deletedAt: string | null;
}

/**
 * The v6 rule for the formulation in force in one kitchen, frozen as released
 * (inForce.ts at schema v6). Kept only to compare against: nothing in Gus
 * resolves with it. Exactly as v6 read it, a formulation whose legacy field
 * is anything but null counted as from Mep.
 */
export function v6InForce(preparationId: string, kitchenId: string | null, formulations: readonly V6Formulation[], choices: readonly V6Choice[]): string | null {
  const own = formulations.filter((f) => f.preparationId === preparationId && !f.archivedAt);
  const operational = own.filter((f) => !f.archivedAt && f.adoptedRevisionId !== null);
  const mepCompatible = (f: V6Formulation) => f.development === null && f.legacy !== null && f.legacy?.sourceCategory !== 'idea';
  const eligible = operational.filter((f) => f.development !== 'experimental' && (f.development === 'established' || mepCompatible(f)));
  if (kitchenId !== null) {
    const choice = choices.find((c) => c.contextKind === 'kitchen' && c.contextId === kitchenId && c.preparationId === preparationId);
    if (choice && operational.some((f) => f.id === choice.formulationId)) return choice.formulationId;
  }
  const here = kitchenId === null ? [] : eligible.filter((f) => f.kitchenId === kitchenId);
  const candidates = here.length > 0 ? here : eligible.filter((f) => f.personalPractice === true);
  return candidates.length === 1 ? candidates[0]!.id : null;
}

export interface V7Plan {
  /** Choices the upgrade records; `replaces` is a choice already there that no longer applied (its formulation archived or unadopted). */
  choices: { id: string; kitchenId: string; preparationId: string; formulationId: string; replaces: string | null }[];
  /** Sources made from legacy fields that record something. */
  sources: { id: string; formulationId: string; title: string; note: string; restriction: Formulation['restriction'] }[];
  /** Kitchen and preparation pairs that were undecided and now resolve by the ordinary rules (see the header). */
  newlyResolved: { kitchenId: string; preparationId: string; formulationId: string }[];
  /** Preparations whose no-kitchen resolution changes (see the header). */
  noKitchenChanges: string[];
}

const CATEGORY: Record<string, string> = { house: 'a house recipe', mine: 'the chef’s own', book: 'from a book', idea: 'an idea' };
const READINESS: Record<string, string> = { draft: 'a draft', ready: 'ready' };

/** The neutral wording kept from a legacy field: the source's title and note. */
export function earlierNotebookSource(legacy: NonNullable<V6Formulation['legacy']>): { title: string; note: string } {
  const parts: string[] = [];
  if (legacy.sourceCategory) parts.push(`Recorded there as ${CATEGORY[legacy.sourceCategory] ?? legacy.sourceCategory}.`);
  if (legacy.readiness) parts.push(`Marked ${READINESS[legacy.readiness] ?? legacy.readiness}.`);
  if (legacy.attributionText) parts.push(`Attribution as recorded: ${legacy.attributionText}`);
  return { title: 'An earlier notebook (Mep)', note: parts.join(' ') };
}

/** What the v7 upgrade will do, from v6 rows. Pure. */
export function planV7(rows: { kitchens: readonly Row[]; formulations: readonly Row[]; choices: readonly Row[] }): V7Plan {
  const kitchens = rows.kitchens.filter((k) => !k.deletedAt).map((k) => k.id as string);
  const all = rows.formulations as unknown as V6Formulation[];
  const formulations = all.filter((f) => !f.deletedAt);
  const choices = (rows.choices as unknown as V6Choice[]).filter((c) => !c.deletedAt);
  // After v7, with the same rows minus the retired rule (the choices the upgrade adds come after).
  const after = { formulations: formulations as unknown as Formulation[], choices: choices as unknown as FormulationChoice[] };
  const plan: V7Plan = { choices: [], sources: [], newlyResolved: [], noKitchenChanges: [] };

  const preparations = [...new Set(formulations.map((f) => f.preparationId))].sort();
  for (const preparationId of preparations) {
    for (const kitchenId of kitchens) {
      const before = v6InForce(preparationId, kitchenId, formulations, choices);
      const now = resolveInForce(preparationId, [kitchenId], after);
      if (before === null) {
        if (now.status === 'resolved') plan.newlyResolved.push({ kitchenId, preparationId, formulationId: now.formulationId });
        continue;
      }
      if (now.status === 'resolved' && now.formulationId === before) continue;
      const existing = choices.find((c) => c.contextKind === 'kitchen' && c.contextId === kitchenId && c.preparationId === preparationId);
      plan.choices.push({ id: `v7-choice:${kitchenId}:${preparationId}`, kitchenId, preparationId, formulationId: before, replaces: existing?.id ?? null });
    }
    const before = v6InForce(preparationId, null, formulations, choices);
    if (before !== null) {
      const now = resolveInForce(preparationId, [], after);
      if (!(now.status === 'resolved' && now.formulationId === before)) plan.noKitchenChanges.push(preparationId);
    }
  }

  // Every formulation, deleted ones included: provenance stays with the record.
  for (const f of all) {
    const legacy = f.legacy;
    if (!legacy || Object.values(legacy).every((v) => v === null || v === undefined || v === '')) continue;
    plan.sources.push({ id: `v7-source:${f.id}`, formulationId: f.id, restriction: f.restriction, ...earlierNotebookSource(legacy) });
  }
  return plan;
}

/** Carries out a plan in the caller's transaction: rows already at v7 (row fixes applied). */
export async function applyV7(db: GusDatabase, plan: V7Plan): Promise<void> {
  const chosenAt = new Date().toISOString();
  for (const c of plan.choices) {
    if (c.replaces) await updateRecord<FormulationChoice>(db, 'formulationChoices', c.replaces, { formulationId: c.formulationId, chosenAt, madeBy: 'upgrade' });
    else await createRecord<FormulationChoice>(db, 'formulationChoices', { id: c.id, contextKind: 'kitchen', contextId: c.kitchenId, preparationId: c.preparationId, formulationId: c.formulationId, chosenAt, madeBy: 'upgrade' });
  }
  for (const s of plan.sources) {
    await createRecord<Source>(db, 'sources', { id: s.id, kind: 'unknown', title: s.title, restriction: s.restriction, note: s.note });
    const f = (await db.formulations.get(s.formulationId))!;
    // `legacy: undefined` removes the field: records are stored as JSON.
    await updateRecord<Formulation>(db, 'formulations', f.id, { sourceRefs: [...f.sourceRefs, { sourceId: s.id, locator: null }], legacy: undefined } as Partial<Formulation>, { keepDeleted: true });
  }
}

/** The database upgrade to v7 (schema.ts). The retired tables are removed after it, in the same commit. */
export async function upgradeToV7(database: Database): Promise<void> {
  const db = database as GusDatabase;
  const plan = planV7({
    kitchens: (await db.kitchens.toArray()) as unknown as Row[],
    formulations: (await db.formulations.toArray()) as unknown as Row[],
    choices: (await db.formulationChoices.toArray()) as unknown as Row[],
  });
  await db.formulations.toCollection().modify((row) => void fixFormulationV7(row as unknown as Row));
  await db.formulationChoices.toCollection().modify((row) => void fixChoiceV7(row as unknown as Row));
  if (plan.choices.length || plan.sources.length) await applyV7(db, plan);
  await db.meta.put({ key: UPGRADE_REPORT, value: upgradeReport(plan) });
}

/** Where this installation keeps what the v7 upgrade did (meta: local, never in a backup or synchronised). */
export const UPGRADE_REPORT = 'upgrade-v7';

/** What the upgrade did, for the chef and for diagnosis. */
export function upgradeReport(plan: V7Plan): { at: string; choicesKept: number; sourcesMade: number; newlyResolved: V7Plan['newlyResolved']; noKitchenChanges: string[] } {
  return { at: new Date().toISOString(), choicesKept: plan.choices.length, sourcesMade: plan.sources.length, newlyResolved: plan.newlyResolved, noKitchenChanges: plan.noKitchenChanges };
}
