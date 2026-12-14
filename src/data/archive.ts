/**
 * Archiving and restoring (W5.7; F2-Q6). Archiving is reversible and is an
 * ordinary recorded change of `archivedAt` through `updateRecord` (F9 C3):
 * never a removal, never a move to another table. An archived record is left
 * out of lists and pickers for new references, and everything that already
 * names it keeps resolving it and shows it as archived.
 *
 * Per kind:
 * - Ingredient, product, supplier, dish, menu: `setArchived`. Nothing else
 *   changes: a menu keeps its dishes, a dish stays on its menus, lines and
 *   links keep their ingredient, product or supplier.
 * - Formulation: `formulationArchivePlan` says, before anything is written,
 *   where it is in force (and by what), what the rules would give there
 *   without it, what else would change, which references follow it, and
 *   whether it has an open draft or kept alternatives. `archiveFormulation`
 *   records the chef's decision for each kitchen where it was in force: keep
 *   it in force while archived (a choice), choose another (a choice), or leave
 *   it to the rules. It refuses if anything in the plan changed meanwhile.
 * - Preparation: `preparationArchivePlan` and `archivePreparation`; its
 *   formulations are archived with it only when the chef says so, and then
 *   whatever was in force in a kitchen stays in force there, recorded as the
 *   chef's choice (the dialog says so before it is confirmed). Restoring it
 *   restores the formulations archived with it (the same `archivedAt`).
 *
 * Tap counts (from the record's page): archive 2 (Archive…, Archive); a
 * formulation in force 3 to 4 (Archive…, a decision per kitchen, Archive);
 * restore 2 (Restore…, Restore).
 */

import { canStayChosen, isOperational, resolveInForce, type InForce, type InForceData } from '../domain/formulations/inForce';
import { inForceChanges, inForceKey, withArchived, withRestored, type InForceChange } from '../domain/formulations/archiveEffects';
import { keptAlternatives } from './drafts';
import { createRecord, tombstone, updateRecord } from './records';
import type { Formulation, FormulationChoice, GusDatabase, Kitchen, Preparation } from './schema';

export class ArchiveError extends Error {}

/** The kinds archived by a plain field change, with nothing else to decide. */
export type SimplyArchived = 'ingredients' | 'products' | 'suppliers' | 'dishes' | 'menus';

const NAMES: Record<SimplyArchived, string> = { ingredients: 'ingredient', products: 'product', suppliers: 'supplier', dishes: 'dish', menus: 'menu' };

/** Archives (`archived` true) or restores a record of a simply archived kind. */
export async function setArchived(db: GusDatabase, kind: SimplyArchived, id: string, archived: boolean): Promise<void> {
  await db.transaction(async (db) => {
    const row = (await db.table(kind).get(id)) as { archivedAt: string | null; deletedAt: string | null } | undefined;
    if (!row || row.deletedAt) throw new ArchiveError(`That ${NAMES[kind]} no longer exists.`);
    if (Boolean(row.archivedAt) === archived) return;
    await updateRecord(db, kind, id, { archivedAt: archived ? new Date().toISOString() : null } as never);
  });
}

// ─── Formulations ─────────────────────────────────────────────────────────

/** Where the in-force decision is made: every kitchen in use, and "no kitchen". */
async function contexts(db: GusDatabase): Promise<Kitchen[]> {
  return (await db.kitchens.toArray()).filter((k) => !k.deletedAt && !k.archived).sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}

/** What resolves the formulation in force for one preparation, in the kitchens given. Targeted reads. */
async function inForceData(db: GusDatabase, preparationId: string, kitchenIds: readonly string[]): Promise<{ formulations: Formulation[]; choices: FormulationChoice[] }> {
  const [formulations, choices] = await Promise.all([
    db.formulations.where('preparationId').equals(preparationId).toArray(),
    kitchenIds.length ? db.formulationChoices.where('[contextId+preparationId]').anyOf(kitchenIds.map((k) => [k, preparationId])).toArray() : Promise.resolve([]),
  ]);
  return { formulations: formulations.filter((f) => !f.deletedAt), choices: choices.filter((c) => !c.deletedAt) };
}

export interface ContextLine {
  contextId: string | null;
  kitchenName: string | null;
}

export interface ServesIn extends ContextLine {
  /** How it is in force here now. */
  via: 'choice' | 'single-candidate';
  /** What the rules give here once it is archived, if the chef leaves it to them. */
  afterRules: InForce;
  /** "No kitchen" can't hold a choice: only the rules' outcome can be shown. */
  canKeep: boolean;
}

export interface Reference {
  kind: 'formulation' | 'dish';
  id: string;
  name: string;
  preparationId: string | null;
  /** The reference names this formulation itself (pinned), rather than following the one in force. */
  pinned: boolean;
}

export interface FormulationArchivePlan {
  formulationId: string;
  preparationId: string;
  /** Kitchens (and "no kitchen") where it is in force now. */
  servesIn: ServesIn[];
  /** Elsewhere, what the rules would give differently once it's archived (another may become the sole one). */
  otherChanges: (ContextLine & InForceChange)[];
  /** What can be chosen instead: the preparation's other operational formulations. */
  alternatives: { id: string; name: string }[];
  /** Formulations and dishes that use the preparation (following the one in force) or pin this one. */
  references: Reference[];
  draft: { open: boolean; keptAlternatives: number };
  /** Changes whenever anything above would; `archiveFormulation` refuses on a different one. */
  signature: string;
}

const formulationLabel = (f: Formulation, index: number) => f.name.trim() || `Formulation ${index + 1}`;

/** Formulations and dishes that use the preparation, read through the derived index (targeted). */
async function referencesTo(db: GusDatabase, preparationId: string, formulationId: string | null): Promise<Reference[]> {
  const uses = await db.preparationUses.where('preparationId').equals(preparationId).toArray();
  const [owners, dishes] = await Promise.all([
    db.formulations.bulkGet(uses.filter((u) => u.ownerKind === 'formulation').map((u) => u.ownerId)),
    db.dishes.bulkGet(uses.filter((u) => u.ownerKind === 'dish').map((u) => u.ownerId)),
  ]);
  const ownerPreparations = await db.preparations.bulkGet([...new Set(owners.filter(Boolean).map((f) => f!.preparationId))]);
  const preparationName = new Map(ownerPreparations.filter(Boolean).map((p) => [p!.id, p!.name]));
  const owner = new Map(owners.filter(Boolean).map((f) => [f!.id, f!]));
  const dishName = new Map(dishes.filter(Boolean).map((d) => [d!.id, d!.name]));
  return uses.map((u) => {
    const pinned = formulationId !== null && u.pinnedFormulationId === formulationId;
    if (u.ownerKind === 'dish') return { kind: 'dish' as const, id: u.ownerId, name: dishName.get(u.ownerId) ?? 'A dish', preparationId: null, pinned };
    const f = owner.get(u.ownerId);
    return { kind: 'formulation' as const, id: u.ownerId, name: (f && preparationName.get(f.preparationId)) ?? 'A preparation', preparationId: f?.preparationId ?? null, pinned };
  });
}

/** What archiving this formulation would do, for the chef to decide on. Read-only. */
export async function formulationArchivePlan(db: GusDatabase, formulationId: string): Promise<FormulationArchivePlan> {
  const formulation = await db.formulations.get(formulationId);
  if (!formulation || formulation.deletedAt) throw new ArchiveError('That formulation no longer exists.');
  if (formulation.archivedAt) throw new ArchiveError('That formulation is already archived.');
  const kitchens = await contexts(db);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const data = await inForceData(db, formulation.preparationId, kitchens.map((k) => k.id));
  const ids: (string | null)[] = [...kitchens.map((k) => k.id), null];
  // Left to the rules: archived, and a choice naming it no longer counts.
  const naming = data.choices.filter((c) => c.formulationId === formulationId).map((c) => c.id);
  const after = withArchived(data, [formulationId], new Date().toISOString(), naming);
  const changes = inForceChanges(formulation.preparationId, ids, data, after);
  const servesIn: ServesIn[] = [];
  const otherChanges: FormulationArchivePlan['otherChanges'] = [];
  for (const c of changes) {
    const line = { contextId: c.contextId, kitchenName: c.contextId ? (kitchenName.get(c.contextId) ?? null) : null };
    if (c.before.status === 'resolved' && c.before.formulationId === formulationId) servesIn.push({ ...line, via: c.before.via, afterRules: c.after, canKeep: c.contextId !== null });
    else otherChanges.push({ ...line, ...c });
  }
  const alternatives = data.formulations
    .map((f, i) => ({ f, name: formulationLabel(f, i) }))
    .filter(({ f }) => f.id !== formulationId && isOperational(f))
    .map(({ f, name }) => ({ id: f.id, name }));
  const draft = await db.formulationDrafts.get(formulationId);
  const open = Boolean(draft && !draft.deletedAt);
  const kept = open ? keptAlternatives(draft!).length : 0;
  const references = await referencesTo(db, formulation.preparationId, formulationId);
  const signature = JSON.stringify([
    servesIn.map((s) => [s.contextId, s.via, inForceKey(s.afterRules)]),
    otherChanges.map((o) => [o.contextId, inForceKey(o.before), inForceKey(o.after)]),
    alternatives.map((a) => a.id),
    open,
    kept,
  ]);
  return { formulationId, preparationId: formulation.preparationId, servesIn, otherChanges, alternatives, references, draft: { open, keptAlternatives: kept }, signature };
}

/** The chef's decision for one kitchen where the formulation was in force. */
export type InForceDecision = { keep: true } | { choose: string } | { rules: true };

/** Records `formulationId` as the chef's choice in `kitchenId` (creating or replacing the choice). */
async function recordChoice(db: GusDatabase, kitchenId: string, preparationId: string, formulationId: string, existing: FormulationChoice | undefined): Promise<void> {
  const chosenAt = new Date().toISOString();
  if (existing) {
    if (existing.formulationId !== formulationId || existing.madeBy !== 'chef') await updateRecord<FormulationChoice>(db, 'formulationChoices', existing.id, { formulationId, chosenAt, madeBy: 'chef' });
  } else await createRecord<FormulationChoice>(db, 'formulationChoices', { contextKind: 'kitchen', contextId: kitchenId, preparationId, formulationId, chosenAt, madeBy: 'chef' });
}

/**
 * Archives a formulation with the chef's decisions (one for each kitchen in
 * the plan's `servesIn`). Refused, with nothing written, if the plan changed
 * since the chef read it (`signature`), or a decision is missing or invalid.
 */
export async function archiveFormulation(db: GusDatabase, formulationId: string, decisions: Readonly<Record<string, InForceDecision>>, signature: string): Promise<void> {
  await db.transaction(async (db) => {
    const plan = await formulationArchivePlan(db, formulationId);
    if (plan.signature !== signature) throw new ArchiveError('Something about this formulation changed while you were deciding. Look again before archiving it.');
    const data = await inForceData(db, plan.preparationId, plan.servesIn.flatMap((s) => (s.contextId ? [s.contextId] : [])));
    for (const s of plan.servesIn) {
      if (!s.contextId) continue;
      const decision = decisions[s.contextId];
      if (!decision) throw new ArchiveError(`Choose what stays in force in ${s.kitchenName ?? 'that kitchen'}.`);
      const existing = data.choices.find((c) => c.contextId === s.contextId);
      if ('keep' in decision) await recordChoice(db, s.contextId, plan.preparationId, formulationId, existing);
      else if ('choose' in decision) {
        const other = data.formulations.find((f) => f.id === decision.choose);
        if (!other || other.id === formulationId || !isOperational(other)) throw new ArchiveError('That formulation can’t be chosen: it is archived, has nothing adopted, or is gone.');
        await recordChoice(db, s.contextId, plan.preparationId, other.id, existing);
      } else if (existing && existing.formulationId === formulationId) await tombstone(db, 'formulationChoices', existing.id);
    }
    await updateRecord<Formulation>(db, 'formulations', formulationId, { archivedAt: new Date().toISOString() });
  });
}

export interface RestorePlan {
  /** What restoring would change in force (it may make a kitchen's choice necessary again, or settle one). */
  changes: (ContextLine & InForceChange)[];
}

/** What restoring this formulation would change in force. Read-only. */
export async function formulationRestorePlan(db: GusDatabase, formulationId: string): Promise<RestorePlan> {
  const formulation = await db.formulations.get(formulationId);
  if (!formulation || formulation.deletedAt) throw new ArchiveError('That formulation no longer exists.');
  const kitchens = await contexts(db);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const data: InForceData = await inForceData(db, formulation.preparationId, kitchens.map((k) => k.id));
  const changes = inForceChanges(formulation.preparationId, [...kitchens.map((k) => k.id), null], data, withRestored(data, [formulationId]));
  return { changes: changes.map((c) => ({ ...c, contextId: c.contextId, kitchenName: c.contextId ? (kitchenName.get(c.contextId) ?? null) : null })) };
}

export async function restoreFormulation(db: GusDatabase, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ArchiveError('That formulation no longer exists.');
    if (!formulation.archivedAt) return;
    const preparation = await db.preparations.get(formulation.preparationId);
    if (preparation?.archivedAt) throw new ArchiveError('Its preparation is archived. Restore the preparation first.');
    await updateRecord<Formulation>(db, 'formulations', formulationId, { archivedAt: null });
  });
}

// ─── Preparations ─────────────────────────────────────────────────────────

export interface PreparationArchivePlan {
  preparationId: string;
  /** Its formulations that aren't archived yet, with any open draft named. */
  formulations: { id: string; name: string; draftOpen: boolean; keptAlternatives: number }[];
  /** Where one of them is in force now; if they're archived too, each stays in force as the chef's choice. */
  inForce: (ContextLine & { formulationId: string; formulationName: string; via: 'choice' | 'single-candidate' })[];
  /** In force with no kitchen (the personal tier): that can't be kept by a choice, so it ends there. */
  endsWithoutKitchen: string | null;
  references: Reference[];
  signature: string;
}

export async function preparationArchivePlan(db: GusDatabase, preparationId: string): Promise<PreparationArchivePlan> {
  const preparation = await db.preparations.get(preparationId);
  if (!preparation || preparation.deletedAt) throw new ArchiveError('That preparation no longer exists.');
  if (preparation.archivedAt) throw new ArchiveError('That preparation is already archived.');
  const kitchens = await contexts(db);
  const data = await inForceData(db, preparationId, kitchens.map((k) => k.id));
  const names = new Map(data.formulations.map((f, i) => [f.id, formulationLabel(f, i)]));
  const active = data.formulations.filter((f) => !f.archivedAt);
  const drafts = await db.formulationDrafts.bulkGet(active.map((f) => f.id));
  const formulations = active.map((f, i) => {
    const d = drafts[i];
    const open = Boolean(d && !d.deletedAt);
    return { id: f.id, name: names.get(f.id)!, draftOpen: open, keptAlternatives: open ? keptAlternatives(d!).length : 0 };
  });
  const inForce: PreparationArchivePlan['inForce'] = [];
  for (const k of kitchens) {
    const r = resolveInForce(preparationId, [k.id], data);
    if (r.status === 'resolved') inForce.push({ contextId: k.id, kitchenName: k.name, formulationId: r.formulationId, formulationName: names.get(r.formulationId) ?? 'A formulation', via: r.via });
  }
  const none = resolveInForce(preparationId, [null], data);
  const endsWithoutKitchen = none.status === 'resolved' && active.some((f) => f.id === none.formulationId) ? (names.get(none.formulationId) ?? null) : null;
  const references = await referencesTo(db, preparationId, null);
  const signature = JSON.stringify([formulations.map((f) => [f.id, f.draftOpen, f.keptAlternatives]), inForce.map((i) => [i.contextId, i.formulationId, i.via]), endsWithoutKitchen]);
  return { preparationId, formulations, inForce, endsWithoutKitchen, references, signature };
}

/**
 * Archives a preparation. Its formulations are archived with it only when
 * `withFormulations` is set (the chef confirmed it); then, in each kitchen,
 * whatever was in force stays in force, recorded as the chef's choice.
 */
export async function archivePreparation(db: GusDatabase, preparationId: string, options: { withFormulations: boolean; signature: string }): Promise<void> {
  await db.transaction(async (db) => {
    const plan = await preparationArchivePlan(db, preparationId);
    if (plan.signature !== options.signature) throw new ArchiveError('Something about this preparation changed while you were deciding. Look again before archiving it.');
    const at = new Date().toISOString();
    if (options.withFormulations) {
      const data = await inForceData(db, preparationId, plan.inForce.flatMap((i) => (i.contextId ? [i.contextId] : [])));
      for (const i of plan.inForce) {
        const kept = data.formulations.find((f) => f.id === i.formulationId);
        if (!kept || !canStayChosen(kept) || !i.contextId) continue;
        await recordChoice(db, i.contextId, preparationId, i.formulationId, data.choices.find((c) => c.contextId === i.contextId));
      }
      for (const f of plan.formulations) await updateRecord<Formulation>(db, 'formulations', f.id, { archivedAt: at });
    }
    await updateRecord<Preparation>(db, 'preparations', preparationId, { archivedAt: at });
  });
}

/** Restores a preparation, and the formulations that were archived with it. */
export async function restorePreparation(db: GusDatabase, preparationId: string): Promise<{ formulationsRestored: number }> {
  return db.transaction(async (db) => {
    const preparation = await db.preparations.get(preparationId);
    if (!preparation || preparation.deletedAt) throw new ArchiveError('That preparation no longer exists.');
    if (!preparation.archivedAt) return { formulationsRestored: 0 };
    const withIt = (await db.formulations.where('preparationId').equals(preparationId).toArray()).filter((f) => !f.deletedAt && f.archivedAt === preparation.archivedAt);
    for (const f of withIt) await updateRecord<Formulation>(db, 'formulations', f.id, { archivedAt: null });
    await updateRecord<Preparation>(db, 'preparations', preparationId, { archivedAt: null });
    return { formulationsRestored: withIt.length };
  });
}
