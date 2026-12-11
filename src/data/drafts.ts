/**
 * Drafts (S2; GUS_ARCHITECTURE §4.3, D101, GUS §45). Developing work on a
 * formulation, kept apart from what's adopted:
 * - at most one draft per formulation; its id is the formulation's id;
 * - autosave (`saveDraft`) writes only here and never adopts;
 * - a draft lives in the database, so it survives navigation, reload,
 *   interruption and restart, and goes into backups;
 * - discarding is explicit and undoable (the tombstone keeps the content);
 *   nothing else ever discards a draft;
 * - drafts carry change metadata (D121) like every record, ready for continuity.
 *   When continuity arrives (S9), two devices' drafts of one formulation are
 *   both kept for the chef: never merged, never adopted by sync.
 * Adoption itself is in src/app/formulations/adopt.ts.
 */

import { blankContent, copyContent } from '../domain/formulations/editing';
import type { FormulationContent, RevisionYield } from '../domain/culinary/types';
import { createRecord, tombstone, updateRecord } from './records';
import type { Formulation, FormulationDraft, FormulationRevision, GusDatabase } from './schema';

export class DraftError extends Error {
  constructor(
    readonly reason: 'no-formulation' | 'no-draft',
    message: string,
  ) {
    super(message);
  }
}

/**
 * The formulation's head: the revision a new draft starts from and adoption
 * checks against. Its adopted revision; when none is adopted (Mep recipes with
 * no current version, D-1 to D-3), its latest; null when it has none.
 */
export async function headRevision(db: GusDatabase, formulation: Formulation): Promise<FormulationRevision | null> {
  if (formulation.adoptedRevisionId) {
    const adopted = await db.formulationRevisions.get(formulation.adoptedRevisionId);
    if (adopted && !adopted.deletedAt) return adopted;
  }
  const all = (await db.formulationRevisions.where('formulationId').equals(formulation.id).toArray()).filter((r) => !r.deletedAt);
  return all.sort((a, b) => b.number - a.number)[0] ?? null;
}

/** The formulation's draft, if it has one (read-only: safe in a live query). */
export async function draftOf(db: GusDatabase, formulationId: string): Promise<FormulationDraft | null> {
  const draft = await db.formulationDrafts.get(formulationId);
  return draft && !draft.deletedAt ? draft : null;
}

/**
 * Fields that start a draft (new, or reusing a discarded or adopted one's record).
 * The content version keeps counting up across drafts, so a window still holding an
 * earlier draft can never write over a new one (D133); alternatives start empty.
 */
async function startFields(db: GusDatabase, formulationId: string, fields: { baseRevisionId: string | null; content: FormulationContent; yield: RevisionYield | null }, sessionId: string | null) {
  const previous = await db.formulationDrafts.get(formulationId);
  return {
    formulationId,
    baseRevisionId: fields.baseRevisionId,
    content: copyContent(fields.content),
    yield: fields.yield ? structuredClone(fields.yield) : null,
    startedAt: new Date().toISOString(),
    contentVersion: (previous?.contentVersion ?? 0) + 1,
    contentSession: sessionId,
    alternatives: [],
  };
}

async function writeStart(db: GusDatabase, formulationId: string, fields: Awaited<ReturnType<typeof startFields>>) {
  if (await db.formulationDrafts.get(formulationId)) await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, fields, { revive: true });
  else await createRecord<FormulationDraft>(db, 'formulationDrafts', { id: formulationId, ...fields });
}

async function liveFormulation(db: GusDatabase, formulationId: string): Promise<Formulation> {
  const formulation = await db.formulations.get(formulationId);
  if (!formulation || formulation.deletedAt) throw new DraftError('no-formulation', 'That formulation no longer exists.');
  return formulation;
}

/**
 * Opens the formulation's draft, starting one from the head if there isn't
 * one. Starting a draft changes nothing adopted. A discarded draft's record is
 * reused (as a new change), so the history of the draft stays one record.
 */
export async function openDraft(db: GusDatabase, formulationId: string): Promise<FormulationDraft> {
  return db.transaction(async (db) => {
    const existing = await draftOf(db, formulationId);
    if (existing) return existing;
    const formulation = await liveFormulation(db, formulationId);
    const head = await headRevision(db, formulation);
    await writeStart(db, formulationId, await startFields(db, formulationId, { baseRevisionId: head?.id ?? null, content: head ? head.content : blankContent(), yield: head?.yield ?? null }, null));
    return (await db.formulationDrafts.get(formulationId))!;
  });
}

/**
 * Starts the draft on the chef's first change in the editor, from what the
 * editor showed: the base it loaded and the content as changed. Opening the
 * editor only to look writes nothing.
 * - If another window started a draft meanwhile, nothing is overwritten: this
 *   window's content is kept as an alternative (D133), and `created` is false.
 * - If a draft was adopted or discarded after this window opened (`openedAt`), a
 *   stale window never brings it back: refused as `no-draft` (D133).
 */
export async function beginDraft(
  db: GusDatabase,
  formulationId: string,
  baseRevisionId: string | null,
  content: FormulationContent,
  yieldValue: RevisionYield | null,
  window: { sessionId: string; openedAt: string } | null = null,
): Promise<{ draft: FormulationDraft; created: boolean }> {
  return db.transaction(async (db) => {
    const existing = await draftOf(db, formulationId);
    if (existing) {
      if (window) await keepAlternative(db, existing, window.sessionId, content, yieldValue);
      return { draft: (await db.formulationDrafts.get(formulationId))!, created: false };
    }
    await liveFormulation(db, formulationId);
    const gone = await db.formulationDrafts.get(formulationId);
    if (window && gone?.deletedAt && gone.deletedAt > window.openedAt) throw new DraftError('no-draft', 'This draft was adopted or discarded in another window after this one opened.');
    if (baseRevisionId && (await db.formulationRevisions.get(baseRevisionId))?.formulationId !== formulationId) throw new DraftError('no-formulation', 'That revision belongs to another formulation.');
    await writeStart(db, formulationId, await startFields(db, formulationId, { baseRevisionId, content, yield: yieldValue }, window?.sessionId ?? null));
    return { draft: (await db.formulationDrafts.get(formulationId))!, created: true };
  });
}

/** Starts a draft with given content (a new or derived formulation). Replaces nothing adopted. */
export async function startDraftWith(db: GusDatabase, formulationId: string, content: FormulationContent, yieldValue: RevisionYield | null): Promise<void> {
  await db.transaction(async (db) => {
    await liveFormulation(db, formulationId);
    await writeStart(db, formulationId, await startFields(db, formulationId, { baseRevisionId: null, content, yield: yieldValue }, null));
  });
}

/** How a window saves (D133): its id, the content version it last loaded or wrote, and where its work goes. */
export interface SaveGuard {
  sessionId: string;
  expectedVersion: number;
  /** 'alternative' once this window's version is kept beside another window's. */
  mode: 'draft' | 'alternative';
}

export type SaveResult = { kept: 'draft'; version: number } | { kept: 'alternative' };

/** Writes or replaces this window's own alternative; never another window's. */
async function keepAlternative(db: GusDatabase, draft: FormulationDraft, sessionId: string, content: FormulationContent, yieldValue: RevisionYield | null): Promise<void> {
  const mine = { sessionId, content: copyContent(content), yield: yieldValue ? structuredClone(yieldValue) : null, savedAt: new Date().toISOString(), removedAt: null };
  const others = (draft.alternatives ?? []).filter((a) => a.sessionId !== sessionId);
  await updateRecord<FormulationDraft>(db, 'formulationDrafts', draft.id, { alternatives: [...others, mine] });
}

/**
 * Autosave: writes the draft's content and yield. Never adopts, never touches
 * the formulation or its revisions. Refuses when the draft has gone (adopted or
 * discarded), so a stale window can't resurrect it.
 *
 * With a guard (every editor window, D133), the check and the write are one
 * transaction: if another window replaced the content since this one loaded or
 * saved it, nothing is overwritten. This window's version goes into its own
 * alternative, durably, and later saves keep updating it there.
 */
export async function saveDraft(db: GusDatabase, formulationId: string, changes: { content?: FormulationContent; yield?: RevisionYield | null }, guard?: SaveGuard): Promise<SaveResult> {
  return db.transaction(async (db) => {
    const draft = await draftOf(db, formulationId);
    if (!draft) throw new DraftError('no-draft', 'This draft was adopted or discarded, so it can’t be saved.');
    const version = draft.contentVersion ?? 0;
    if (guard && (guard.mode === 'alternative' || version !== guard.expectedVersion)) {
      await keepAlternative(db, draft, guard.sessionId, changes.content ?? draft.content, changes.yield !== undefined ? changes.yield : draft.yield);
      return { kept: 'alternative' };
    }
    await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, { ...changes, contentVersion: version + 1, contentSession: guard?.sessionId ?? draft.contentSession ?? null });
    return { kept: 'draft', version: version + 1 };
  });
}

/** The alternatives removed deliberately and still recoverable while the draft exists (D135). */
export function removedAlternatives(draft: FormulationDraft | null): NonNullable<FormulationDraft['alternatives']> {
  return (draft?.alternatives ?? []).filter((a) => a.removedAt);
}

/** What the chef saw when deciding to adopt: checked again, atomically, at adoption (D135). */
export interface DraftSnapshot {
  contentVersion: number;
  /** Removed versions as `sessionId@savedAt`, sorted. */
  removed: string[];
}

export function draftSnapshot(draft: FormulationDraft): DraftSnapshot {
  return { contentVersion: draft.contentVersion ?? 0, removed: removedAlternatives(draft).map((a) => `${a.sessionId}@${a.savedAt}`).sort() };
}

/** The alternatives still kept (not removed). */
export function keptAlternatives(draft: FormulationDraft | null): NonNullable<FormulationDraft['alternatives']> {
  return (draft?.alternatives ?? []).filter((a) => !a.removedAt);
}

/**
 * Makes an alternative the draft (D133): a genuine swap. The draft's current
 * content becomes an alternative (under the window that wrote it), the chosen
 * alternative becomes the content, and nothing is lost. `bySession` is the window
 * that will go on editing it. Returns the new content version.
 */
export async function switchToAlternative(db: GusDatabase, formulationId: string, alternativeSessionId: string, bySession: string): Promise<number> {
  return db.transaction(async (db) => {
    const draft = await draftOf(db, formulationId);
    if (!draft) throw new DraftError('no-draft', 'This draft was adopted or discarded.');
    const chosen = keptAlternatives(draft).find((a) => a.sessionId === alternativeSessionId);
    if (!chosen) throw new DraftError('no-draft', 'That version is no longer kept.');
    const outgoing = { sessionId: draft.contentSession ?? `earlier-${draft.contentVersion ?? 0}`, content: draft.content, yield: draft.yield, savedAt: draft.updatedAt, removedAt: null };
    const rest = (draft.alternatives ?? []).filter((a) => a.sessionId !== alternativeSessionId && a.sessionId !== outgoing.sessionId);
    const version = (draft.contentVersion ?? 0) + 1;
    await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, {
      content: chosen.content,
      yield: chosen.yield,
      contentVersion: version,
      contentSession: bySession,
      alternatives: [...rest, outgoing],
    });
    return version;
  });
}

/** Removes an alternative deliberately; undoable (`restoreAlternative`) until the draft is adopted or discarded. */
export async function removeAlternative(db: GusDatabase, formulationId: string, sessionId: string): Promise<void> {
  await setAlternativeRemoved(db, formulationId, sessionId, new Date().toISOString());
}

export async function restoreAlternative(db: GusDatabase, formulationId: string, sessionId: string): Promise<void> {
  await setAlternativeRemoved(db, formulationId, sessionId, null);
}

async function setAlternativeRemoved(db: GusDatabase, formulationId: string, sessionId: string, removedAt: string | null) {
  await db.transaction(async (db) => {
    const draft = await draftOf(db, formulationId);
    if (!draft) throw new DraftError('no-draft', 'This draft was adopted or discarded, so its versions can’t be changed any more.');
    if (!(draft.alternatives ?? []).some((a) => a.sessionId === sessionId)) throw new DraftError('no-draft', 'That version is no longer kept with this draft.');
    await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, { alternatives: (draft.alternatives ?? []).map((a) => (a.sessionId === sessionId ? { ...a, removedAt } : a)) });
  });
}

/** Discards the draft (explicit only). The content is kept in the tombstone for `undoDiscard`. */
export async function discardDraft(db: GusDatabase, formulationId: string): Promise<void> {
  await tombstone(db, 'formulationDrafts', formulationId);
}

/** Brings back a discarded draft as it was, unless a new draft was started since. */
export async function undoDiscard(db: GusDatabase, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    const draft = await db.formulationDrafts.get(formulationId);
    if (draft?.deletedAt) await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, {}, { revive: true });
  });
}

/**
 * Re-bases the draft on the formulation's current head, keeping the draft's
 * content: the chef's deliberate answer to "the formulation changed since this
 * draft began", after comparing. Nothing is merged.
 */
export async function rebaseDraft(db: GusDatabase, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await liveFormulation(db, formulationId);
    if (!(await draftOf(db, formulationId))) throw new DraftError('no-draft', 'There’s no draft to bring up to date.');
    const head = await headRevision(db, formulation);
    await updateRecord<FormulationDraft>(db, 'formulationDrafts', formulationId, { baseRevisionId: head?.id ?? null });
  });
}

/** Every live draft, newest first: for "Drafts not adopted" in the Library. */
export async function allDrafts(db: GusDatabase): Promise<FormulationDraft[]> {
  return (await db.formulationDrafts.toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
