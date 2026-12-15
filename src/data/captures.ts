/**
 * Captures and the links between records (F3; GUS_ARCHITECTURE §7.1–§7.4,
 * D111, D112, D114). Every write goes through here.
 *
 * - **Capture before classification** (GUS §10): a capture needs no title,
 *   kind or owner. It starts `unknown` for disclosure.
 * - **Restriction** (§7.4): a capture's photos and recordings are always at
 *   least as restricted as the capture (tightened with it, never loosened by
 *   it). Loosening the capture is the chef's recorded choice.
 * - **Links** are found from either end through their index (`fromKey`,
 *   `toKey`), never by reading every capture (D170).
 * - **Evidence** (§7.3) points at the exact revision, and element where
 *   given, of a formulation. It's pending until the chef works it in, keeps
 *   it separate or sets it aside, and never changes an adopted revision.
 * - **Deletion** is a tombstone of the capture, its links and its media, as
 *   one change that Undo brings back. The bytes stay until nothing refers to
 *   them and the chef collects garbage.
 */

import { isEmptyCapture } from '../domain/capture/capture';
import { isEvidential, refKey, type AssociationOrigin, type AssociationRole, type CaptureStatus, type EvidenceOutcome, type NavigationalRef, type RecordRef } from '../domain/capture/types';
import { isAtLeastAsStrict, loosen, type LooseningAssertion, type Restriction } from '../domain/restriction/restriction';
import type { Deleted } from './deletion';
import { createRecord, tombstone, updateRecord } from './records';
import { tightenUncertaintiesFor, uncertaintiesAbout } from './uncertainties';
import type { Association, Capture, GusDatabase, MediaRecord } from './schema';

export class CaptureError extends Error {}

/** What a deletion or removal tombstoned, for Undo; a removal also gives the capture's media as they were. */
export interface CaptureUndo {
  rows: Deleted['rows'];
  capture?: { id: string; mediaRecordIds: string[] };
}

export interface NewCapture {
  title?: string;
  body?: string;
  description?: string;
  mediaRecordIds?: string[];
  /** The record the chef was on when they captured: linked as `about`, and removable (GUS §36). */
  context?: NavigationalRef | null;
  kitchenId?: string | null;
  /** When it was captured. Defaults to now; null only for imports that don't know (A-11). */
  capturedAt?: string | null;
  /** Imports (A-11): where it came from. */
  imported?: { runId: string; sourcePath: string; fileModifiedAt: string | null };
}

const live = <T extends { deletedAt: string | null }>(row: T | undefined): row is T => Boolean(row && !row.deletedAt);

async function liveCapture(db: GusDatabase, id: string): Promise<Capture> {
  const capture = await db.captures.get(id);
  if (!live(capture)) throw new CaptureError('That capture no longer exists.');
  return capture;
}

/** Makes each media record at least as restricted as `restriction`. Only ever tightens. */
export async function tightenMedia(db: GusDatabase, mediaIds: readonly string[], restriction: Restriction): Promise<void> {
  for (const id of mediaIds) {
    const media = await db.mediaRecords.get(id);
    if (live(media) && !isAtLeastAsStrict(media.restriction, restriction)) await updateRecord<MediaRecord>(db, 'mediaRecords', id, { restriction });
  }
}

/** Keeps a new capture. Refuses an empty one: there's nothing to keep. */
export async function createCapture(db: GusDatabase, input: NewCapture): Promise<string> {
  const fields = {
    title: input.title ?? '',
    body: input.body ?? '',
    description: input.description ?? '',
    mediaRecordIds: [...new Set(input.mediaRecordIds ?? [])],
  };
  if (isEmptyCapture(fields)) throw new CaptureError('There’s nothing to keep yet.');
  return db.transaction(async (db) => {
    for (const id of fields.mediaRecordIds) if (!live(await db.mediaRecords.get(id))) throw new CaptureError('A photo or file was removed before it could be kept.');
    const restriction: Restriction = 'unknown';
    const id = await createRecord<Capture>(db, 'captures', {
      ...fields,
      capturedAt: input.capturedAt === undefined ? new Date().toISOString() : input.capturedAt,
      kitchenId: input.kitchenId ?? null,
      restriction,
      restrictionAssertion: null,
      status: 'open',
      origin: input.imported ? 'import' : 'capture',
      importRunId: input.imported?.runId ?? null,
      sourcePath: input.imported?.sourcePath ?? null,
      fileModifiedAt: input.imported?.fileModifiedAt ?? null,
    });
    await tightenMedia(db, fields.mediaRecordIds, restriction);
    if (input.context) await link(db, { kind: 'capture', id }, input.context, { role: 'about', createdBy: 'capture-context' });
    return id;
  });
}

/** Changes what a capture says. Its media and links are changed separately. */
export async function editCapture(db: GusDatabase, id: string, changes: { title?: string; body?: string; description?: string }): Promise<void> {
  await db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    const next = { title: changes.title ?? capture.title, body: changes.body ?? capture.body, description: changes.description ?? capture.description };
    if (next.title === capture.title && next.body === capture.body && next.description === capture.description) return;
    if (isEmptyCapture({ ...next, mediaRecordIds: capture.mediaRecordIds })) throw new CaptureError('A capture can’t be left empty. Delete it instead.');
    await updateRecord<Capture>(db, 'captures', id, next);
  });
}

/** Adds media to a capture: tightened to the capture's restriction. */
export async function addCaptureMedia(db: GusDatabase, id: string, mediaRecordIds: readonly string[]): Promise<void> {
  await db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    const added = mediaRecordIds.filter((m) => !capture.mediaRecordIds.includes(m));
    if (!added.length) return;
    for (const m of added) if (!live(await db.mediaRecords.get(m))) throw new CaptureError('A photo or file was removed before it could be kept.');
    await updateRecord<Capture>(db, 'captures', id, { mediaRecordIds: [...capture.mediaRecordIds, ...added] });
    await tightenMedia(db, added, capture.restriction);
  });
}

/**
 * Takes a photo, recording or file off a capture, by the chef's choice. Its
 * media record is deleted with it (a tombstone, so Undo can bring it back);
 * refused if it would leave the capture empty.
 */
export async function removeCaptureMedia(db: GusDatabase, id: string, mediaRecordId: string): Promise<CaptureUndo> {
  return db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    if (!capture.mediaRecordIds.includes(mediaRecordId)) return { rows: [] };
    const remaining = capture.mediaRecordIds.filter((m) => m !== mediaRecordId);
    if (isEmptyCapture({ ...capture, mediaRecordIds: remaining })) throw new CaptureError('That would leave the capture empty. Delete the capture instead.');
    await updateRecord<Capture>(db, 'captures', id, { mediaRecordIds: remaining });
    await tombstone(db, 'mediaRecords', mediaRecordId);
    return { rows: [{ table: 'mediaRecords', id: mediaRecordId }], capture: { id, mediaRecordIds: capture.mediaRecordIds } };
  });
}

/**
 * Changes a capture's restriction. Tightening needs nothing; loosening needs
 * the chef's recorded assertion (§7.4 rule 5). Its media are tightened with
 * it, never loosened: a photo also used elsewhere keeps its own restriction.
 */
export async function setCaptureRestriction(db: GusDatabase, id: string, requested: Restriction, assertion: LooseningAssertion | null): Promise<void> {
  await db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    if (capture.restriction === requested) return;
    const result = loosen(capture.restriction, requested, assertion);
    await updateRecord<Capture>(db, 'captures', id, { restriction: result.restriction, restrictionAssertion: result.assertion });
    await tightenMedia(db, capture.mediaRecordIds, result.restriction);
    // F3-C: what the chef noted about it, or about its evidence, goes with it (only ever tightened).
    const evidence = (await linksFrom(db, { kind: 'capture', id })).filter((a) => a.role === 'evidence');
    await tightenUncertaintiesFor(db, id, result.restriction, evidence);
  });
}

/** Open, organised or set aside: whether it still asks anything of the chef. Never a deadline. */
export async function setCaptureStatus(db: GusDatabase, id: string, status: CaptureStatus): Promise<void> {
  await db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    if (capture.status !== status) await updateRecord<Capture>(db, 'captures', id, { status });
  });
}

/**
 * Links two records. Evidence must point at an exact revision of a
 * formulation, and starts pending. The same link made twice is the same link.
 */
export async function link(
  db: GusDatabase,
  from: RecordRef,
  to: RecordRef,
  options: { role: AssociationRole; createdBy?: AssociationOrigin; part?: string | null; status?: 'direct' | 'suggested' },
): Promise<string> {
  if (options.role === 'evidence' && !isEvidential(to)) throw new CaptureError('Evidence is kept against an exact version of a recipe.');
  if (refKey(from) === refKey(to)) throw new CaptureError('A record can’t be linked to itself.');
  return db.transaction(async (db) => {
    const fromKey = refKey(from);
    const toKey = refKey(to);
    const same = (await db.associations.where('fromKey').equals(fromKey).toArray()).find(
      (a) => live(a) && a.toKey === toKey && a.role === options.role && sameRevision(a.to, to) && (a.part ?? null) === (options.part?.trim() || null),
    );
    if (same) return same.id;
    return createRecord<Association>(db, 'associations', {
      from,
      to,
      fromKey,
      toKey,
      role: options.role,
      status: options.status ?? 'direct',
      createdBy: options.createdBy ?? 'chef',
      part: options.part?.trim() || null,
      outcome: options.role === 'evidence' ? 'pending' : null,
    });
  });
}

/** Same target: the same record and, for evidence, the same revision and element. */
function sameRevision(a: RecordRef, b: RecordRef): boolean {
  if (isEvidential(a) !== isEvidential(b)) return false;
  return !isEvidential(a) || !isEvidential(b) || (a.revisionId === b.revisionId && a.elementId === b.elementId);
}

/** Removes a link (a tombstone): neither record changes. */
export async function unlink(db: GusDatabase, associationId: string): Promise<CaptureUndo> {
  return db.transaction(async (db) => {
    const a = await db.associations.get(associationId);
    if (!live(a)) return { rows: [] };
    await tombstone(db, 'associations', associationId);
    return { rows: [{ table: 'associations', id: associationId }] };
  });
}

/** What the chef did with a piece of evidence. The adopted revision is never touched here. */
export async function setEvidenceOutcome(db: GusDatabase, associationId: string, outcome: EvidenceOutcome): Promise<void> {
  await db.transaction(async (db) => {
    const a = await db.associations.get(associationId);
    if (!live(a)) throw new CaptureError('That link no longer exists.');
    if (a.role !== 'evidence') throw new CaptureError('Only evidence has an outcome.');
    if (a.outcome !== outcome) await updateRecord<Association>(db, 'associations', associationId, { outcome });
  });
}

/** Links from a record, by its index. */
export async function linksFrom(db: GusDatabase, ref: { kind: RecordRef['kind']; id: string }): Promise<Association[]> {
  return (await db.associations.where('fromKey').equals(refKey(ref)).toArray()).filter(live);
}

/** Links to a record, by its index: every revision's evidence for a formulation, for example. */
export async function linksTo(db: GusDatabase, ref: { kind: RecordRef['kind']; id: string }): Promise<Association[]> {
  return (await db.associations.where('toKey').equals(refKey(ref)).toArray()).filter(live);
}

/** Captures with a status, newest first; captures with no known date after those with one. */
export async function capturesWithStatus(db: GusDatabase, status: CaptureStatus): Promise<Capture[]> {
  const rows = (await db.captures.where('status').equals(status).toArray()).filter(live);
  return rows.sort((a, b) => (b.capturedAt ?? '').localeCompare(a.capturedAt ?? '') || b.createdAt.localeCompare(a.createdAt));
}

/**
 * Deletes a capture: the capture, its links (either way), its media and what
 * was noted about it (F3-C), each
 * a tombstone, in one change. Undo (`undoDeleteCapture`) brings back exactly
 * these.
 */
export async function deleteCapture(db: GusDatabase, id: string): Promise<CaptureUndo> {
  return db.transaction(async (db) => {
    const capture = await liveCapture(db, id);
    const rows: Deleted['rows'] = [];
    const ref = { kind: 'capture' as const, id };
    for (const a of [...(await linksFrom(db, ref)), ...(await linksTo(db, ref))]) {
      await tombstone(db, 'associations', a.id);
      rows.push({ table: 'associations', id: a.id });
    }
    // F3-C: what was noted about the capture itself goes with it. A disagreement its
    // evidence was in stays with the recipe, showing that piece as deleted.
    for (const u of await uncertaintiesAbout(db, ref)) {
      await tombstone(db, 'uncertainties', u.id);
      rows.push({ table: 'uncertainties', id: u.id });
    }
    for (const m of capture.mediaRecordIds) {
      if (!live(await db.mediaRecords.get(m))) continue;
      await tombstone(db, 'mediaRecords', m);
      rows.push({ table: 'mediaRecords', id: m });
    }
    await tombstone(db, 'captures', id);
    rows.push({ table: 'captures', id });
    return { rows };
  });
}

/** Brings back what a capture deletion or a media removal took, as new changes in the same histories. */
export async function undoCaptureChange(db: GusDatabase, deleted: CaptureUndo): Promise<void> {
  await db.transaction(async (db) => {
    for (const { table, id } of [...deleted.rows].reverse()) {
      const row = (await db.table(table).get(id)) as { deletedAt: string | null } | undefined;
      if (row?.deletedAt) await updateRecord(db, table, id, {}, { revive: true });
    }
    if (deleted.capture) {
      const capture = await db.captures.get(deleted.capture.id);
      if (live(capture)) await updateRecord<Capture>(db, 'captures', capture.id, { mediaRecordIds: deleted.capture.mediaRecordIds });
    }
  });
}
