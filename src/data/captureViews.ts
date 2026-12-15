/**
 * What the Inbox and a capture's page show (F3.2). Read only, so safe inside
 * live queries. Reads are targeted (D170): the captures with one status by
 * their index, a capture's media and links by key, and the names of linked
 * records by key; never every record.
 */

import { captureLabel, countMedia, type MediaCounts } from '../domain/capture/capture';
import { isEvidential, refKey, type AssociationRole, type CaptureStatus, type EvidenceNow, type EvidenceOutcome, type RecordKind, type RecordRef, type UncertaintyKind, type UncertaintyResolution } from '../domain/capture/types';
import type { Restriction } from '../domain/restriction/restriction';
import { lineText } from '../domain/search/entries';
import { capturesWithStatus, linksFrom, linksTo } from './captures';
import { headRevision } from './drafts';
import type { Capture, Dot, FormulationRevision, GusDatabase, MediaRecord, Uncertainty } from './schema';
import { effectiveRestriction, uncertaintiesAbout } from './uncertainties';

const live = <T extends { deletedAt: string | null }>(row: T | undefined): row is T => Boolean(row && !row.deletedAt);

export interface InboxItem {
  id: string;
  label: string;
  /** When it was captured; null when not known. */
  capturedAt: string | null;
  media: MediaCounts;
  /** How many records it's linked to. */
  links: number;
  restriction: Restriction;
  imported: boolean;
}

export interface InboxView {
  items: InboxItem[];
  /** How many are set aside, for the chef's own "Show set aside" choice. Never shown as work to do. */
  setAside: number;
}

/** The open captures (or the set-aside ones), newest first. */
export async function inboxView(db: GusDatabase, status: Extract<CaptureStatus, 'open' | 'set-aside'>): Promise<InboxView> {
  const captures = await capturesWithStatus(db, status);
  const media = await mediaById(db, captures.flatMap((c) => c.mediaRecordIds));
  const items = await Promise.all(
    captures.map(async (c) => {
      const types = c.mediaRecordIds.map((m) => media.get(m)?.type).filter((t): t is string => Boolean(t));
      return {
        id: c.id,
        label: captureLabel(c, types),
        capturedAt: c.capturedAt,
        media: countMedia(types),
        links: (await linksFrom(db, { kind: 'capture', id: c.id })).length,
        restriction: c.restriction,
        imported: c.origin === 'import',
      };
    }),
  );
  const setAside = status === 'set-aside' ? captures.length : (await db.captures.where('status').equals('set-aside').toArray()).filter(live).length;
  return { items, setAside };
}

async function mediaById(db: GusDatabase, ids: readonly string[]): Promise<Map<string, MediaRecord>> {
  const rows = ids.length ? await db.mediaRecords.bulkGet([...new Set(ids)]) : [];
  return new Map(rows.filter(live).map((m) => [m.id, m]));
}

export interface LinkedRecord {
  associationId: string;
  role: AssociationRole;
  kind: RecordKind;
  id: string;
  /** Its name now; "(deleted)" when it has been deleted since. */
  name: string;
  /** Where it opens; null for a deleted record. */
  href: string | null;
  deleted: boolean;
  part: string | null;
  createdBy: string;
  /** Evidence only. */
  outcome: EvidenceOutcome | null;
  revisionNumber: number | null;
  /** Evidence only: the line or step it was attached to, in that revision's words. */
  element: string | null;
  /** Evidence only: how that compares with the recipe now. */
  now: EvidenceNow | null;
}

/** A record's name and page, read by key. Formulations are named with their preparation. */
async function describe(db: GusDatabase, ref: RecordRef): Promise<{ name: string; href: string | null; deleted: boolean }> {
  const gone = { name: 'Deleted record', href: null, deleted: true };
  switch (ref.kind) {
    case 'preparation': {
      const p = await db.preparations.get(ref.id);
      return live(p) ? { name: p.name, href: `/library/preparation/${p.id}`, deleted: false } : gone;
    }
    case 'formulation': {
      const f = await db.formulations.get(ref.id);
      if (!live(f)) return gone;
      const p = await db.preparations.get(f.preparationId);
      const name = [live(p) ? p.name : null, f.name ? `“${f.name}”` : null].filter(Boolean).join(' ') || 'A formulation';
      return { name, href: `/library/preparation/${f.preparationId}?f=${f.id}`, deleted: false };
    }
    case 'dish': {
      const d = await db.dishes.get(ref.id);
      return live(d) ? { name: d.name, href: `/library/dish/${d.id}`, deleted: false } : gone;
    }
    case 'ingredient': {
      const i = await db.ingredients.get(ref.id);
      return live(i) ? { name: i.name, href: `/library/ingredient/${i.id}`, deleted: false } : gone;
    }
    case 'menu': {
      const m = await db.menus.get(ref.id);
      return live(m) ? { name: m.name, href: `/library/menu/${m.id}`, deleted: false } : gone;
    }
    case 'product': {
      const p = await db.products.get(ref.id);
      return live(p) ? { name: p.brand || 'Unbranded product', href: `/library/ingredient/${p.ingredientId}`, deleted: false } : gone;
    }
    case 'supplier': {
      const s = await db.suppliers.get(ref.id);
      return live(s) ? { name: s.name, href: `/library/supplier/${s.id}`, deleted: false } : gone;
    }
    case 'capture': {
      const c = await db.captures.get(ref.id);
      if (!live(c)) return gone;
      const media = await mediaById(db, c.mediaRecordIds);
      return { name: captureLabel(c, c.mediaRecordIds.map((m) => media.get(m)?.type ?? '').filter(Boolean)), href: `/inbox/${c.id}`, deleted: false };
    }
  }
}

/** The words of a line or step in a revision, or null when it isn't there. */
function wordsIn(r: FormulationRevision, elementId: string): string | null {
  for (const g of r.content.groups) for (const l of g.lines) if (l.id === elementId) return l.written ?? lineText(l);
  for (const s of r.content.steps) if (s.id === elementId) return s.text;
  return null;
}

/** The words of the line or step evidence was attached to, in that revision. */
async function elementWords(db: GusDatabase, revisionId: string, elementId: string | null): Promise<{ number: number | null; element: string | null }> {
  const r = await db.formulationRevisions.get(revisionId);
  if (!r) return { number: null, element: null };
  return { number: r.number, element: elementId ? wordsIn(r, elementId) : null };
}

/** Evidence against the recipe as it is now (F3.4; `EvidenceNow`). */
export async function evidenceNow(db: GusDatabase, ref: { id: string; revisionId: string; elementId: string | null }): Promise<EvidenceNow> {
  const f = await db.formulations.get(ref.id);
  if (!live(f)) return { state: 'gone' };
  const head = await headRevision(db, f);
  if (!head) return { state: 'gone' };
  if (head.id === ref.revisionId) return { state: 'current' };
  if (!ref.elementId) return { state: 'earlier', currentNumber: head.number };
  const now = wordsIn(head, ref.elementId);
  if (now === null) return { state: 'element-removed', currentNumber: head.number };
  const kept = await db.formulationRevisions.get(ref.revisionId);
  const then = kept ? wordsIn(kept, ref.elementId) : null;
  return then === now ? { state: 'element-same', currentNumber: head.number } : { state: 'element-changed', currentNumber: head.number, now };
}

async function linked(db: GusDatabase, associationId: string, ref: RecordRef, a: { role: AssociationRole; part: string | null; createdBy: string; outcome: EvidenceOutcome | null }): Promise<LinkedRecord> {
  const d = await describe(db, ref);
  const ev = isEvidential(ref) ? await elementWords(db, ref.revisionId, ref.elementId) : { number: null, element: null };
  const now = isEvidential(ref) ? await evidenceNow(db, ref) : null;
  return { associationId, role: a.role, kind: ref.kind, id: ref.id, ...d, part: a.part, createdBy: a.createdBy, outcome: a.outcome, revisionNumber: ev.number, element: ev.element, now };
}

export interface CaptureMedia {
  id: string;
  type: string;
  size: number;
  filename: string | null;
  origin: MediaRecord['origin'];
  capturedAt: string | null;
  restriction: Restriction;
}

export interface CaptureView {
  capture: Capture;
  label: string;
  media: CaptureMedia[];
  /** What it's linked to. */
  links: LinkedRecord[];
  /** Captures that link to this one. */
  linkedFrom: LinkedRecord[];
}

/** A capture's page, or null when it doesn't exist (or was deleted). */
export async function captureView(db: GusDatabase, id: string): Promise<CaptureView | null> {
  const capture = await db.captures.get(id);
  if (!live(capture)) return null;
  const media = await mediaById(db, capture.mediaRecordIds);
  const shown = capture.mediaRecordIds.map((m) => media.get(m)).filter((m): m is MediaRecord => Boolean(m));
  const ref = { kind: 'capture' as const, id };
  const links = await Promise.all((await linksFrom(db, ref)).map((a) => linked(db, a.id, a.to, a)));
  const linkedFrom = await Promise.all((await linksTo(db, ref)).map((a) => linked(db, a.id, a.from, a)));
  return {
    capture,
    label: captureLabel(capture, shown.map((m) => m.type)),
    media: shown.map((m) => ({ id: m.id, type: m.type, size: m.size, filename: m.filename ?? null, origin: m.origin ?? 'unknown', capturedAt: m.capturedAt ?? null, restriction: m.restriction })),
    links,
    linkedFrom,
  };
}

export interface LinkedCapture {
  associationId: string;
  captureId: string;
  label: string;
  capturedAt: string | null;
  role: AssociationRole;
  part: string | null;
  outcome: EvidenceOutcome | null;
  /** Evidence: the revision it was attached to. */
  revisionNumber: number | null;
  revisionId: string | null;
  elementId: string | null;
  element: string | null;
  /** Evidence: the formulation it's for, and how it compares with that recipe now. */
  formulationId: string | null;
  now: EvidenceNow | null;
}

/**
 * The captures linked to a record, newest first (GUS §38: found on the record,
 * never by searching the Inbox). For a preparation, also those linked to any
 * of its formulations, as evidence or otherwise.
 */
export async function capturesLinkedTo(db: GusDatabase, ref: { kind: RecordKind; id: string }): Promise<LinkedCapture[]> {
  const refs = [ref];
  if (ref.kind === 'preparation') {
    for (const f of (await db.formulations.where('preparationId').equals(ref.id).toArray()).filter(live)) refs.push({ kind: 'formulation', id: f.id });
  }
  const associations = (await Promise.all(refs.map((r) => linksTo(db, r)))).flat().filter((a) => a.from.kind === 'capture');
  const captures = new Map((await db.captures.bulkGet([...new Set(associations.map((a) => a.from.id))])).filter(live).map((c) => [c.id, c]));
  const media = await mediaById(db, [...captures.values()].flatMap((c) => c.mediaRecordIds));
  const out: LinkedCapture[] = [];
  for (const a of associations) {
    const c = captures.get(a.from.id);
    if (!c) continue;
    const ev = isEvidential(a.to) ? await elementWords(db, a.to.revisionId, a.to.elementId) : { number: null, element: null };
    out.push({
      associationId: a.id,
      captureId: c.id,
      label: captureLabel(c, c.mediaRecordIds.map((m) => media.get(m)?.type ?? '').filter(Boolean)),
      capturedAt: c.capturedAt,
      role: a.role,
      part: a.part,
      outcome: a.outcome,
      revisionNumber: ev.number,
      revisionId: isEvidential(a.to) ? a.to.revisionId : null,
      elementId: isEvidential(a.to) ? a.to.elementId : null,
      element: ev.element,
      formulationId: isEvidential(a.to) ? a.to.id : null,
      now: isEvidential(a.to) ? await evidenceNow(db, a.to) : null,
    });
  }
  return out.sort((x, y) => (y.capturedAt ?? '').localeCompare(x.capturedAt ?? ''));
}

/** A record's name and page now: for the record a capture starts from. Null when it's gone. */
export async function recordName(db: GusDatabase, ref: RecordRef): Promise<{ name: string; href: string | null } | null> {
  const d = await describe(db, ref);
  return d.deleted ? null : { name: d.name, href: d.href };
}

/** The key a record is linked by, for callers that compare. */
export { refKey };
export type { EvidenceNow };

/**
 * A capture beside a draft (F3.4): what the chef is working from, opened from
 * one link (evidence or "about"). Null when the link or capture is gone.
 */
export interface WorkingFrom {
  associationId: string;
  role: AssociationRole;
  capture: Capture;
  label: string;
  media: CaptureMedia[];
  part: string | null;
  outcome: EvidenceOutcome | null;
  revisionNumber: number | null;
  element: string | null;
  now: EvidenceNow | null;
}

export async function workingFrom(db: GusDatabase, associationId: string): Promise<WorkingFrom | null> {
  const a = await db.associations.get(associationId);
  if (!live(a) || a.from.kind !== 'capture') return null;
  const view = await captureView(db, a.from.id);
  if (!view) return null;
  const ev = isEvidential(a.to) ? await elementWords(db, a.to.revisionId, a.to.elementId) : { number: null, element: null };
  return {
    associationId,
    role: a.role,
    capture: view.capture,
    label: view.label,
    media: view.media,
    part: a.part,
    outcome: a.outcome,
    revisionNumber: ev.number,
    element: ev.element,
    now: isEvidential(a.to) ? await evidenceNow(db, a.to) : null,
  };
}

/** The lines and steps of a formulation's current version, for choosing what evidence is about. */
export async function currentElements(db: GusDatabase, formulationId: string): Promise<{ revisionNumber: number; elements: { id: string; kind: 'line' | 'step'; text: string }[] } | null> {
  const f = await db.formulations.get(formulationId);
  if (!live(f)) return null;
  const head = await headRevision(db, f);
  if (!head) return null;
  const lines = head.content.groups.flatMap((g) => g.lines.map((l) => ({ id: l.id, kind: 'line' as const, text: l.written ?? lineText(l) })));
  const steps = head.content.steps.map((s, i) => ({ id: s.id, kind: 'step' as const, text: `${i + 1}. ${s.text}` }));
  return { revisionNumber: head.number, elements: [...lines, ...steps] };
}

/** A preparation's formulations, for choosing which one evidence is for. */
export async function formulationsOf(db: GusDatabase, preparationId: string): Promise<{ id: string; name: string; hasVersion: boolean }[]> {
  const fs = (await db.formulations.where('preparationId').equals(preparationId).toArray()).filter(live);
  return Promise.all(fs.map(async (f) => ({ id: f.id, name: f.name || 'Main recipe', hasVersion: Boolean(await headRevision(db, f)) })));
}

// ─── F3-C: uncertainty and disagreeing evidence (D176) ──────────────────

/** One piece of evidence in a disagreement, shown with the others. */
export interface DisagreeingPiece {
  associationId: string;
  /** Null when the capture or the link has since been deleted: the disagreement still says it was there. */
  captureId: string | null;
  label: string;
  capturedAt: string | null;
  part: string | null;
  outcome: EvidenceOutcome | null;
  revisionNumber: number | null;
  element: string | null;
  now: EvidenceNow | null;
}

export interface UncertaintyView {
  id: string;
  /** The change it was shown at: passed back so a stale action is refused. */
  dot: Dot;
  kind: UncertaintyKind;
  note: string;
  status: 'open' | 'resolved';
  resolution: UncertaintyResolution | null;
  earlierResolutions: UncertaintyResolution[];
  /** As it stands: never lower than recorded, stricter if what it's about was tightened. */
  restriction: Restriction;
  /** What it's about, as it is now. */
  about: { kind: RecordKind; id: string; name: string; href: string | null; deleted: boolean };
  /** About a recipe's line or step: that version, its words then, and how it compares now. */
  revisionNumber: number | null;
  element: string | null;
  now: EvidenceNow | null;
  /** Disagreements: every piece, in the order they were captured. Empty otherwise. */
  pieces: DisagreeingPiece[];
  createdAt: string;
}

async function piece(db: GusDatabase, associationId: string): Promise<DisagreeingPiece> {
  const a = await db.associations.get(associationId);
  const c = a && a.from.kind === 'capture' ? await db.captures.get(a.from.id) : undefined;
  const gone = !live(a) || !live(c);
  const ev = a && isEvidential(a.to) ? await elementWords(db, a.to.revisionId, a.to.elementId) : { number: null, element: null };
  const media = live(c) ? await mediaById(db, c.mediaRecordIds) : new Map<string, MediaRecord>();
  return {
    associationId,
    captureId: gone ? null : c!.id,
    label: gone ? 'Deleted evidence' : captureLabel(c!, c!.mediaRecordIds.map((m) => media.get(m)?.type ?? '').filter(Boolean)),
    capturedAt: live(c) ? c.capturedAt : null,
    part: a?.part ?? null,
    outcome: a?.outcome ?? null,
    revisionNumber: ev.number,
    element: ev.element,
    now: a && isEvidential(a.to) ? await evidenceNow(db, a.to) : null,
  };
}

async function uncertaintyView(db: GusDatabase, u: Uncertainty): Promise<UncertaintyView> {
  const d = await describe(db, u.about);
  const ev = isEvidential(u.about) ? await elementWords(db, u.about.revisionId, u.about.elementId) : { number: null, element: null };
  const pieces = await Promise.all(u.evidenceIds.map((id) => piece(db, id)));
  pieces.sort((x, y) => (x.capturedAt ?? '').localeCompare(y.capturedAt ?? ''));
  return {
    id: u.id,
    dot: u.dot,
    kind: u.kind,
    note: u.note,
    status: u.status,
    resolution: u.resolution,
    earlierResolutions: u.earlierResolutions,
    restriction: await effectiveRestriction(db, u),
    about: { kind: u.about.kind, id: u.about.id, ...d },
    revisionNumber: ev.number,
    element: ev.element,
    now: isEvidential(u.about) ? await evidenceNow(db, u.about) : null,
    pieces,
    createdAt: u.createdAt,
  };
}

/**
 * What the chef noted as uncertain, and the disagreements, for a record: a
 * capture (about it, or with its evidence in a disagreement), a recipe, or a
 * preparation (each of its recipes). Open ones first, then newest first.
 * Found by index, never by reading every capture.
 */
export async function uncertaintiesFor(db: GusDatabase, ref: { kind: 'capture' | 'formulation' | 'preparation'; id: string }): Promise<UncertaintyView[]> {
  const found = new Map<string, Uncertainty>();
  const add = (rows: Uncertainty[], keep: (u: Uncertainty) => boolean = () => true) => rows.filter(keep).forEach((u) => found.set(u.id, u));
  if (ref.kind === 'capture') {
    add(await uncertaintiesAbout(db, ref));
    const evidence = (await linksFrom(db, ref)).filter((a) => a.role === 'evidence' && isEvidential(a.to));
    const ids = new Set(evidence.map((a) => a.id));
    for (const f of new Set(evidence.map((a) => a.to.id))) add(await uncertaintiesAbout(db, { kind: 'formulation', id: f }), (u) => u.evidenceIds.some((e) => ids.has(e)));
  } else {
    const formulations = ref.kind === 'formulation' ? [ref.id] : (await db.formulations.where('preparationId').equals(ref.id).toArray()).filter(live).map((f) => f.id);
    for (const f of formulations) add(await uncertaintiesAbout(db, { kind: 'formulation', id: f }));
  }
  const views = await Promise.all([...found.values()].map((u) => uncertaintyView(db, u)));
  return views.sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'open' ? -1 : 1));
}

/** Other evidence for the same recipe, from any capture: what a piece can be said to disagree with. */
export async function otherEvidenceFor(db: GusDatabase, associationId: string): Promise<DisagreeingPiece[]> {
  const a = await db.associations.get(associationId);
  if (!live(a) || a.role !== 'evidence' || !isEvidential(a.to)) return [];
  const others = (await linksTo(db, { kind: 'formulation', id: a.to.id })).filter((o) => o.id !== associationId && o.role === 'evidence' && o.from.kind === 'capture');
  const pieces = await Promise.all(others.map((o) => piece(db, o.id)));
  return pieces.filter((p) => p.captureId).sort((x, y) => (y.capturedAt ?? '').localeCompare(x.capturedAt ?? ''));
}
