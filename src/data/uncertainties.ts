/**
 * Uncertainty and disagreeing evidence (F3-C; GUS §43–44, D176). Every write
 * goes through here.
 *
 * - **By hand, and optional.** The chef records what they aren't sure of
 *   (a missing quantity, unclear handwriting, a guessed ingredient…) about a
 *   capture or about a line or step of a recipe version. Nothing asks for
 *   one and nothing is worked out automatically: no conflict detection, no
 *   correction, no score.
 * - **Disagreement** joins two or more pieces of evidence for one recipe
 *   (existing evidence associations, each with its own version and part).
 *   They're shown together, open, until the chef records a resolution:
 *   corrected, kept as a separate recipe, both hold in different contexts,
 *   confirmed, or something else. Neither the newer nor the first piece is
 *   taken as right.
 * - **Originals stay.** Resolving changes only the uncertainty: the captures,
 *   their media, the evidence links and their outcomes are untouched.
 * - **Restriction** (§7.4): at least as restricted as what it's about (the
 *   capture, the recipe, every capture whose evidence disagrees) when
 *   recorded, and tightened, never loosened, on every later write.
 * - **Stale operations** are refused: resolve, reopen and edit name the
 *   change they were made against (`dot`), so an action from an old screen
 *   never overwrites a later decision.
 * - **Deletion** is a tombstone, undone with the capture Undo.
 */

import { isEvidential, refKey, type RecordRef, type ResolutionKind, type UncertaintyKind, type UncertaintyResolution } from '../domain/capture/types';
import { inherit, strictest, tighten, type Restriction } from '../domain/restriction/restriction';
import type { CaptureUndo } from './captures';
import { createRecord, tombstone, updateRecord } from './records';
import type { Association, Dot, GusDatabase, Uncertainty } from './schema';

export class UncertaintyError extends Error {}

export const UNCERTAINTY_KINDS: readonly UncertaintyKind[] = [
  'missing-quantity',
  'ambiguous-unit',
  'unclear-handwriting',
  'inferred-ingredient',
  'unconfirmed-instruction',
  'unknown-yield',
  'unknown-storage',
  'conflicting-evidence',
  'other',
];
export const RESOLUTION_KINDS: readonly ResolutionKind[] = ['corrected', 'separate', 'context', 'confirmed', 'other'];

const live = <T extends { deletedAt: string | null }>(row: T | undefined): row is T => Boolean(row && !row.deletedAt);
/** The same thing: the same record and, for a recipe's version, the same version and line or step. */
const sameAbout = (a: RecordRef, b: RecordRef) =>
  refKey(a) === refKey(b) && isEvidential(a) === isEvidential(b) && (!isEvidential(a) || !isEvidential(b) || (a.revisionId === b.revisionId && a.elementId === b.elementId));
const sameDot = (a: Dot, b: Dot) => a.deviceId === b.deviceId && a.counter === b.counter;

/** How restricted what an uncertainty is about is now: the strictest of its records. */
async function sourcesRestriction(db: GusDatabase, about: RecordRef, evidenceIds: readonly string[]): Promise<Restriction> {
  const found: Restriction[] = [];
  if (about.kind === 'capture') {
    const c = await db.captures.get(about.id);
    if (c) found.push(c.restriction);
  } else if (about.kind === 'formulation') {
    const f = await db.formulations.get(about.id);
    if (f) found.push(f.restriction);
  }
  for (const id of evidenceIds) {
    const a = await db.associations.get(id);
    if (a?.from.kind === 'capture') {
      const c = await db.captures.get(a.from.id);
      if (c) found.push(c.restriction);
    }
  }
  return inherit(...found);
}

/**
 * Its restriction as it stands: what it was recorded with, or stricter if
 * anything it's about has since been tightened. Used for showing and for any
 * later transfer (F9), never lower than what's stored.
 */
export async function effectiveRestriction(db: GusDatabase, u: Uncertainty): Promise<Restriction> {
  return strictest(u.restriction, await sourcesRestriction(db, u.about, u.evidenceIds));
}

/** Checks the evidence that disagrees: two or more live evidence links for the one recipe. */
async function checkDisagreeing(db: GusDatabase, formulationId: string, evidenceIds: readonly string[]): Promise<void> {
  if (new Set(evidenceIds).size < 2) throw new UncertaintyError('Choose at least two pieces of evidence that disagree.');
  for (const id of evidenceIds) {
    const a = await db.associations.get(id);
    if (!live(a) || a.role !== 'evidence' || !isEvidential(a.to)) throw new UncertaintyError('A piece of that evidence no longer exists.');
    if (a.to.id !== formulationId) throw new UncertaintyError('Evidence that disagrees must all be for the same recipe.');
  }
}

/** Checks what it's about still exists: the capture, or the recipe and the version (and line or step) named. */
async function checkAbout(db: GusDatabase, about: RecordRef): Promise<void> {
  if (about.kind === 'capture') {
    if (!live(await db.captures.get(about.id))) throw new UncertaintyError('That capture no longer exists.');
    return;
  }
  if (about.kind !== 'formulation') throw new UncertaintyError('An uncertainty is about a capture or a recipe.');
  if (!live(await db.formulations.get(about.id))) throw new UncertaintyError('That recipe no longer exists.');
  if (!isEvidential(about)) return;
  const r = await db.formulationRevisions.get(about.revisionId);
  if (!r || r.formulationId !== about.id) throw new UncertaintyError('That version of the recipe no longer exists.');
  if (about.elementId) {
    const has = r.content.groups.some((g) => g.lines.some((l) => l.id === about.elementId)) || r.content.steps.some((s) => s.id === about.elementId);
    if (!has) throw new UncertaintyError('That line or step isn’t in that version.');
  }
}

export interface NewUncertainty {
  kind: UncertaintyKind;
  /** A capture, or a recipe's exact version (and line or step). Disagreements: the recipe. */
  about: RecordRef;
  /** Conflicting evidence only. */
  evidenceIds?: readonly string[];
  note?: string;
}

/**
 * Records an uncertainty or a disagreement. The same open one twice (same
 * kind, same thing, same evidence) is the same one: nothing is annotated twice.
 */
export async function recordUncertainty(db: GusDatabase, input: NewUncertainty): Promise<string> {
  if (!UNCERTAINTY_KINDS.includes(input.kind)) throw new UncertaintyError('Choose what isn’t certain.');
  const evidenceIds = [...new Set(input.evidenceIds ?? [])].sort();
  const note = input.note?.trim() ?? '';
  return db.transaction(async (db) => {
    if (input.kind === 'conflicting-evidence') {
      if (input.about.kind !== 'formulation' || isEvidential(input.about)) throw new UncertaintyError('A disagreement is about a recipe.');
      if (!live(await db.formulations.get(input.about.id))) throw new UncertaintyError('That recipe no longer exists.');
      await checkDisagreeing(db, input.about.id, evidenceIds);
    } else {
      if (evidenceIds.length) throw new UncertaintyError('Only a disagreement joins evidence.');
      await checkAbout(db, input.about);
    }
    const about: RecordRef = isEvidential(input.about)
      ? { kind: 'formulation', id: input.about.id, revisionId: input.about.revisionId, elementId: input.about.elementId }
      : { kind: input.about.kind, id: input.about.id };
    const aboutKey = refKey(about);
    const same = (await db.uncertainties.where('aboutKey').equals(aboutKey).toArray()).find(
      (u) => live(u) && u.status === 'open' && u.kind === input.kind && sameAbout(u.about, about) && u.evidenceIds.join() === evidenceIds.join(),
    );
    if (same) return same.id;
    return createRecord<Uncertainty>(db, 'uncertainties', {
      kind: input.kind,
      about,
      aboutKey,
      evidenceIds,
      note,
      status: 'open',
      resolution: null,
      earlierResolutions: [],
      restriction: await sourcesRestriction(db, about, evidenceIds),
    });
  });
}

/** The uncertainty, live and unchanged since `expected`; otherwise refused. */
async function current(db: GusDatabase, id: string, expected: Dot): Promise<Uncertainty> {
  const u = await db.uncertainties.get(id);
  if (!live(u)) throw new UncertaintyError('That uncertainty no longer exists.');
  if (!sameDot(u.dot, expected)) throw new UncertaintyError('That has changed since it was shown, so nothing was changed. Look again and try once more.');
  return u;
}

/** Changes the chef's note. Refused if it changed since `expected`. */
export async function editUncertaintyNote(db: GusDatabase, id: string, note: string, expected: Dot): Promise<void> {
  await db.transaction(async (db) => {
    const u = await current(db, id, expected);
    const next = note.trim();
    if (next === u.note) return;
    await updateRecord<Uncertainty>(db, 'uncertainties', id, { note: next, restriction: tighten(u.restriction, await sourcesRestriction(db, u.about, u.evidenceIds)) });
  });
}

/**
 * Records how it was settled. A resolution that both hold in different
 * contexts needs the contexts. Refused if it changed since `expected`, or is
 * already resolved. The captures and evidence are never touched.
 */
export async function resolveUncertainty(db: GusDatabase, id: string, resolution: { kind: ResolutionKind; note?: string }, expected: Dot): Promise<void> {
  if (!RESOLUTION_KINDS.includes(resolution.kind)) throw new UncertaintyError('Choose how it was settled.');
  const note = resolution.note?.trim() ?? '';
  if (resolution.kind === 'context' && !note) throw new UncertaintyError('Say in which context each one holds.');
  await db.transaction(async (db) => {
    const u = await current(db, id, expected);
    if (u.status === 'resolved') throw new UncertaintyError('That was already settled.');
    const settled: UncertaintyResolution = { kind: resolution.kind, note, at: new Date().toISOString() };
    await updateRecord<Uncertainty>(db, 'uncertainties', id, { status: 'resolved', resolution: settled, restriction: tighten(u.restriction, await sourcesRestriction(db, u.about, u.evidenceIds)) });
  });
}

/** Opens a settled one again. Its resolution is kept among the earlier ones. */
export async function reopenUncertainty(db: GusDatabase, id: string, expected: Dot): Promise<void> {
  await db.transaction(async (db) => {
    const u = await current(db, id, expected);
    if (u.status === 'open' || !u.resolution) return;
    await updateRecord<Uncertainty>(db, 'uncertainties', id, {
      status: 'open',
      resolution: null,
      earlierResolutions: [...u.earlierResolutions, u.resolution],
      restriction: tighten(u.restriction, await sourcesRestriction(db, u.about, u.evidenceIds)),
    });
  });
}

/** Deletes it (a tombstone): undone with `undoCaptureChange`. Nothing it was about changes. */
export async function deleteUncertainty(db: GusDatabase, id: string): Promise<CaptureUndo> {
  return db.transaction(async (db) => {
    if (!live(await db.uncertainties.get(id))) return { rows: [] };
    await tombstone(db, 'uncertainties', id);
    return { rows: [{ table: 'uncertainties', id }] };
  });
}

/** Uncertainties about a record (every version of a recipe), by their index. */
export async function uncertaintiesAbout(db: GusDatabase, ref: { kind: RecordRef['kind']; id: string }): Promise<Uncertainty[]> {
  return (await db.uncertainties.where('aboutKey').equals(refKey(ref)).toArray()).filter(live);
}

/**
 * Tightens the uncertainties about a capture, and the disagreements its
 * evidence is in, to at least `restriction`. Called when the capture is made
 * more restricted; never loosens.
 */
export async function tightenUncertaintiesFor(db: GusDatabase, captureId: string, restriction: Restriction, evidence: readonly Association[]): Promise<void> {
  const rows = [...(await uncertaintiesAbout(db, { kind: 'capture', id: captureId }))];
  const evidenceIds = new Set(evidence.map((a) => a.id));
  for (const formulationId of new Set(evidence.flatMap((a) => (isEvidential(a.to) ? [a.to.id] : [])))) {
    for (const u of await uncertaintiesAbout(db, { kind: 'formulation', id: formulationId })) if (u.evidenceIds.some((e) => evidenceIds.has(e))) rows.push(u);
  }
  for (const u of rows) {
    const next = tighten(u.restriction, restriction);
    if (next !== u.restriction) await updateRecord<Uncertainty>(db, 'uncertainties', u.id, { restriction: next });
  }
}
