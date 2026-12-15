/**
 * Reconciling two branches (F9 checkpoint 3; F9_PLAN §3 "Divergence"; D178 U-1).
 *
 * After two devices edited at once, a received package's differing records
 * are kept beside the notebook as `branchRecords` (package.ts → bringForward).
 * This module shows what differs, grouped by what the chef thinks about (a
 * preparation, a dish, a menu, a capture…), and writes the chef's choices.
 * The pure rules are in domain/transfer/reconcile.ts.
 *
 * Every choice:
 * - is refused if what it was shown no longer holds (a `fingerprint` of the
 *   record and its versions, checked inside the same commit: D135's pattern);
 * - writes the chosen content as a new change of this device that covers
 *   every version it settles, so it travels and is never undone by an older
 *   package; the versions not chosen stay, as history, with their media;
 * - brings along what the chosen version needs that isn't in the notebook
 *   (its new revision, its photo, its ingredient), and refuses when it needs
 *   something the chef chose to leave out;
 * - never loosens a restriction, and keeps photos at least as restricted as
 *   the capture or dish that shows them.
 * Only the device that holds editing authority can settle (the core refuses
 * the commit otherwise).
 */

import { refKey } from '../../domain/capture/types';
import { CHANGE_FIELDS, difference, differingFields, settledRecord, type Versioned } from '../../domain/transfer/reconcile';
import { isAtLeastAsStrict, strictest, type Restriction } from '../../domain/restriction/restriction';
import { covers, joinVersions } from '../../domain/versions/versionVector';
import { tightenMedia } from '../captures';
import { updateIndexesForDish, updateIndexesForFormulation } from '../indexes';
import { ensureNotebook, nextDots } from '../records';
import type { BranchRecord, Capture, Dish, GusDatabase, RecordBase, RecordTableName } from '../schema';
import { tightenUncertaintiesFor } from '../uncertainties';

export class ReconcileError extends Error {
  constructor(
    readonly problem: 'stale' | 'needs' | 'refused',
    message: string,
  ) {
    super(message);
  }
}

const STALE = 'This changed since it was shown (on this device or by a package). Nothing was changed: look again before choosing.';

// ─── What differs ──────────────────────────────────────────────────────────

export type SubjectKind = 'preparation' | 'dish' | 'menu' | 'capture' | 'ingredient' | 'product' | 'supplier' | 'source' | 'kitchen' | 'list' | 'setting' | 'photo';

/** One version of a record, in the chef's terms. */
export interface VersionView {
  /** The kept version's id; null for the notebook's own record. */
  id: string | null;
  deleted: boolean;
  /** Last changed on this device (otherwise on another). */
  madeHere: boolean;
  changedAt: string;
  restriction: Restriction | null;
  /** What it says, briefly: a name, a title, the first words. */
  summary: string;
  /** For a version kept from the other branch: whether a later version from there includes it. */
  earlier: boolean;
}

export interface DifferenceView {
  table: RecordTableName;
  recordId: string;
  recordKey: string;
  /** What the record is, in the chef's words. */
  what: string;
  kind: 'new' | 'changed-there' | 'changed-both' | 'same';
  /** What happened, in a sentence. */
  status: string;
  /** What differs, in the chef's words. */
  differs: string[];
  current: VersionView | null;
  /** The other versions still to choose between (two or more when there were repeated divergences). */
  others: VersionView[];
  fingerprint: string;
}

export interface SubjectView {
  key: string;
  kind: SubjectKind;
  id: string;
  name: string;
  differences: DifferenceView[];
  /** What uses it or is about it, by name: affected by whichever version is kept. */
  affected: string[];
  /** Only new captures (with their photos, links and notes): they can be brought across together. */
  additive: boolean;
  fingerprint: string;
}

export interface SettledView {
  id: string;
  what: string;
  state: BranchRecord['state'];
  settledAt: string | null;
  summary: string;
}

export interface ReconciliationView {
  /** Records with versions still to settle. */
  outstanding: number;
  subjects: SubjectView[];
  /** Versions already settled, newest first: kept as history. */
  settled: SettledView[];
}

const WHAT: Record<string, string> = {
  settings: 'A setting',
  mediaRecords: 'A photo or recording',
  kitchens: 'The kitchen',
  listValues: 'A list entry',
  preparations: 'The preparation',
  formulations: 'A recipe',
  formulationRevisions: 'A recipe version',
  formulationDrafts: 'The draft',
  formulationChoices: 'Which recipe is used',
  ingredients: 'The ingredient',
  products: 'The product',
  suppliers: 'The supplier',
  dishes: 'The dish',
  dishLines: 'A line of the dish',
  menus: 'The menu',
  menuDishes: 'A dish on the menu',
  menuSectionAssignments: 'Who makes a line for the menu',
  sources: 'A source',
  captures: 'The capture',
  associations: 'A link',
  uncertainties: 'An uncertainty',
};

const FIELD_WORDS: Record<string, string> = {
  name: 'name',
  aliases: 'other names',
  title: 'title',
  body: 'words',
  description: 'description',
  note: 'note',
  content: 'ingredients or method',
  yield: 'yield',
  restriction: 'whose it is',
  restrictionAssertion: 'whose it is',
  status: 'status',
  resolution: 'resolution',
  earlierResolutions: 'earlier resolutions',
  adoptedRevisionId: 'version in use',
  formulationId: 'recipe chosen',
  archivedAt: 'archived',
  mediaRecordIds: 'photos and recordings',
  outcome: 'outcome',
  quantityPerPortion: 'amount per portion',
  target: 'what it uses',
  order: 'order',
  price: 'price',
  value: 'value',
  allergens: 'allergens',
  platingPhotoId: 'plating photo',
  platingSpec: 'plating',
  days: 'days',
  evidenceIds: 'evidence',
};
const words = (fields: string[]) => [...new Set(fields.map((f) => FIELD_WORDS[f] ?? f.replace(/([A-Z])/g, ' $1').toLowerCase()))];

const shorten = (text: string, n = 80) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** What a version says, briefly. */
function summaryOf(table: string, v: Versioned, names: Map<string, string>): string {
  const s = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');
  switch (table) {
    case 'formulationRevisions':
      return `Version ${String(v.number ?? '?')}${s('changeNote') ? `: ${shorten(s('changeNote'), 60)}` : ''}`;
    case 'formulationDrafts':
      return 'A draft in progress';
    case 'formulationChoices':
      return `Uses ${names.get(s('formulationId')) ?? 'another recipe'}`;
    case 'dishLines': {
      const t = v.target as { kind: string; ingredientId?: string; preparationId?: string } | undefined;
      return names.get(t?.ingredientId ?? t?.preparationId ?? '') ?? 'A line';
    }
    case 'menuDishes':
      return names.get(s('dishId')) ?? 'A dish';
    case 'captures':
      return shorten(s('title') || s('body') || s('description') || 'A capture');
    case 'associations':
      return `${String(v.role ?? 'link')} ${names.get((v.to as { id?: string } | undefined)?.id ?? '') ?? ''}`.trim();
    case 'uncertainties':
      return shorten(`${String(v.kind ?? '').replace(/-/g, ' ')}${s('note') ? `: ${s('note')}` : ''}${v.resolution ? ` (resolved: ${(v.resolution as { note: string }).note || (v.resolution as { kind: string }).kind})` : ' (open)'}`);
    case 'mediaRecords':
      return s('filename') || String(v.type ?? 'media');
    case 'settings':
      return s('key');
    case 'listValues':
      return s('value');
    default:
      return shorten(s('name') || s('title') || s('note') || WHAT[table] || table);
  }
}

/** Ids a record names (any string shaped like a record id), metadata aside. */
function namedIds(v: Versioned): Set<string> {
  const out = new Set<string>();
  const walk = (x: unknown) => {
    if (typeof x === 'string') {
      if (ID.test(x)) out.add(x);
    } else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') Object.values(x as Record<string, unknown>).forEach(walk);
  };
  for (const [k, x] of Object.entries(v)) if (!(CHANGE_FIELDS as readonly string[]).includes(k)) walk(x);
  out.delete(v.id);
  return out;
}
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Loaded {
  /** Every kept version, by record. */
  byRecord: Map<string, BranchRecord[]>;
  outstanding: BranchRecord[];
  all: BranchRecord[];
  current: Map<string, RecordBase | undefined>;
}

async function load(db: GusDatabase): Promise<Loaded> {
  const all = await db.branchRecords.toArray();
  const byRecord = new Map<string, BranchRecord[]>();
  for (const b of all) byRecord.set(b.recordKey, [...(byRecord.get(b.recordKey) ?? []), b]);
  const outstanding = all.filter((b) => b.state === 'outstanding');
  const current = new Map<string, RecordBase | undefined>();
  for (const key of new Set(outstanding.map((b) => b.recordKey))) {
    const b = byRecord.get(key)![0]!;
    current.set(key, await db.table<RecordBase>(b.table).get(b.recordId));
  }
  return { byRecord, outstanding, all, current };
}

/** What shown to the chef must still hold for their choice: the record's change and its outstanding versions. */
function fingerprintOf(current: RecordBase | undefined, outstanding: readonly BranchRecord[]): string {
  const c = current ? `${current.dot.deviceId}:${current.dot.counter}` : '-';
  return [c, ...outstanding.map((b) => `${b.id}:${b.dot.deviceId}:${b.dot.counter}`).sort()].join('|');
}

/** A record's version, or the other branch's, as the subject it belongs to. */
async function subjectOf(db: GusDatabase, table: string, v: Versioned, alts: Map<string, BranchRecord>): Promise<{ kind: SubjectKind; id: string }> {
  /** The record as here, or as kept from the other branch when it is new. */
  const find = async <T>(t: string, id: string): Promise<T | undefined> => ((await db.table<T>(t).get(id)) ?? (alts.get(`${t}:${id}`)?.version as T | undefined));
  const s = (k: string) => String(v[k] ?? '');
  switch (table) {
    case 'preparations':
      return { kind: 'preparation', id: v.id };
    case 'formulations':
    case 'formulationChoices':
      return { kind: 'preparation', id: s('preparationId') };
    case 'formulationRevisions':
    case 'formulationDrafts': {
      const f = await find<{ preparationId: string }>('formulations', s('formulationId'));
      return { kind: 'preparation', id: f?.preparationId ?? s('formulationId') };
    }
    case 'dishes':
      return { kind: 'dish', id: v.id };
    case 'dishLines':
      return { kind: 'dish', id: s('dishId') };
    case 'menus':
      return { kind: 'menu', id: v.id };
    case 'menuDishes':
      return { kind: 'menu', id: s('menuId') };
    case 'menuSectionAssignments': {
      const md = await find<{ menuId: string }>('menuDishes', s('menuDishId'));
      return { kind: 'menu', id: md?.menuId ?? s('menuDishId') };
    }
    case 'captures':
      return { kind: 'capture', id: v.id };
    case 'associations': {
      const from = v.from as { kind: string; id: string };
      if (from.kind === 'capture') return { kind: 'capture', id: from.id };
      if (from.kind === 'formulation') return { kind: 'preparation', id: (await find<{ preparationId: string }>('formulations', from.id))?.preparationId ?? from.id };
      return { kind: from.kind as SubjectKind, id: from.id };
    }
    case 'uncertainties': {
      const about = v.about as { kind: string; id: string };
      if (about.kind === 'capture') return { kind: 'capture', id: about.id };
      return { kind: 'preparation', id: (await find<{ preparationId: string }>('formulations', about.id))?.preparationId ?? about.id };
    }
    case 'mediaRecords': {
      const holder = [...alts.values()].find((b) => b.table === 'captures' && ((b.version.mediaRecordIds as string[] | undefined) ?? []).includes(v.id));
      if (holder) return { kind: 'capture', id: holder.recordId };
      const here = (await db.captures.toArray()).find((c) => c.mediaRecordIds.includes(v.id));
      return here ? { kind: 'capture', id: here.id } : { kind: 'photo', id: v.id };
    }
    case 'ingredients':
      return { kind: 'ingredient', id: v.id };
    case 'products':
      return { kind: 'product', id: v.id };
    case 'suppliers':
      return { kind: 'supplier', id: v.id };
    case 'sources':
      return { kind: 'source', id: v.id };
    case 'kitchens':
      return { kind: 'kitchen', id: v.id };
    case 'listValues':
      return { kind: 'list', id: s('list') };
    default:
      return { kind: 'setting', id: v.id };
  }
}

const SUBJECT_TABLE: Partial<Record<SubjectKind, string>> = {
  preparation: 'preparations',
  dish: 'dishes',
  menu: 'menus',
  capture: 'captures',
  ingredient: 'ingredients',
  product: 'products',
  supplier: 'suppliers',
  source: 'sources',
  kitchen: 'kitchens',
  photo: 'mediaRecords',
};
const SUBJECT_WORD: Record<SubjectKind, string> = {
  preparation: 'Preparation',
  dish: 'Dish',
  menu: 'Menu',
  capture: 'Capture',
  ingredient: 'Ingredient',
  product: 'Product',
  supplier: 'Supplier',
  source: 'Source',
  kitchen: 'Kitchen',
  list: 'List',
  setting: 'Settings',
  photo: 'Photo',
};

/** Names of records by id (current, or as kept), for summaries. */
async function nameIndex(db: GusDatabase, alts: readonly BranchRecord[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const t of ['preparations', 'formulations', 'ingredients', 'dishes', 'menus', 'captures', 'products', 'suppliers', 'kitchens'] as const) {
    for (const r of (await db.table<{ id: string; name?: string; title?: string; body?: string }>(t).toArray()) as { id: string; name?: string; title?: string; body?: string }[])
      names.set(r.id, r.name || r.title || shorten(r.body ?? '', 40));
  }
  for (const b of alts) {
    const v = b.version as { name?: string; title?: string; body?: string };
    if (!names.has(b.recordId) && (v.name || v.title || v.body)) names.set(b.recordId, v.name || v.title || shorten(v.body ?? '', 40));
  }
  return names;
}

/** What uses or is about a subject, by name (whichever version is kept, these are affected). */
async function affectedBy(db: GusDatabase, kind: SubjectKind, id: string, names: Map<string, string>): Promise<string[]> {
  const out = new Set<string>();
  if (kind === 'preparation') {
    for (const u of await db.preparationUses.where('preparationId').equals(id).toArray()) out.add(`${u.ownerKind === 'dish' ? 'Dish' : 'Recipe'}: ${names.get(u.ownerId) ?? 'unnamed'}`);
    const formulations = await db.formulations.where('preparationId').equals(id).toArray();
    for (const f of formulations) for (const u of await db.uncertainties.where('aboutKey').equals(refKey({ kind: 'formulation', id: f.id })).toArray()) if (!u.deletedAt) out.add(`Uncertainty: ${shorten(u.note || u.kind, 50)}`);
  } else if (kind === 'ingredient') {
    for (const u of await db.ingredientUses.where('ingredientId').equals(id).toArray()) out.add(`${u.ownerKind === 'dish' ? 'Dish' : 'Recipe'}: ${names.get(u.ownerId) ?? 'unnamed'}`);
  } else if (kind === 'dish') {
    for (const md of await db.menuDishes.where('dishId').equals(id).toArray()) if (!md.deletedAt) out.add(`Menu: ${names.get(md.menuId) ?? 'unnamed'}`);
  } else if (kind === 'capture') {
    const links = await db.associations.where('fromKey').equals(refKey({ kind: 'capture', id })).toArray();
    for (const a of links) if (!a.deletedAt) out.add(`${a.role === 'evidence' ? 'Evidence for' : 'Linked to'}: ${names.get(a.to.id) ?? a.to.kind}`);
    for (const u of await db.uncertainties.where('aboutKey').equals(refKey({ kind: 'capture', id })).toArray()) if (!u.deletedAt) out.add(`Uncertainty: ${shorten(u.note || u.kind, 50)}`);
    // A disagreement this capture's evidence is a piece of (its resolution was made on what the evidence said).
    const pieces = new Set(links.map((a) => a.id));
    for (const u of await db.uncertainties.toArray()) if (!u.deletedAt && u.evidenceIds.some((e) => pieces.has(e))) out.add(`Disagreement about ${names.get(u.about.id) ?? 'a recipe'}${u.status === 'resolved' ? ' (resolved)' : ''}`);
  }
  return [...out].sort();
}

const ADDITIVE = new Set(['captures', 'associations', 'mediaRecords', 'uncertainties']);

/**
 * Everything still to reconcile, by subject, with what differs in the chef's
 * terms, and what has been settled (history). Reads only (safe in a live query).
 */
export async function reconciliationView(db: GusDatabase): Promise<ReconciliationView> {
  const { deviceId } = ((await db.meta.get('device'))?.value as { deviceId: string } | undefined) ?? { deviceId: '' };
  const loaded = await load(db);
  const alts = new Map(loaded.outstanding.map((b) => [b.recordKey, b]));
  const names = await nameIndex(db, loaded.all);
  const view = (id: string | null, table: string, v: Versioned, earlier = false): VersionView => ({
    id,
    deleted: Boolean(v.deletedAt),
    madeHere: v.dot.deviceId === deviceId,
    changedAt: v.updatedAt,
    restriction: typeof v.restriction === 'string' ? (v.restriction as Restriction) : null,
    summary: summaryOf(table, v, names),
    earlier,
  });

  const subjects = new Map<string, SubjectView>();
  for (const [key, current] of loaded.current) {
    const outstanding = (loaded.byRecord.get(key) ?? []).filter((b) => b.state === 'outstanding');
    if (!outstanding.length) continue;
    const table = outstanding[0]!.table;
    const versions = outstanding.map((b) => b.version as Versioned);
    const kinds = versions.map((v) => difference(current as Versioned | undefined, v));
    const kind: DifferenceView['kind'] = kinds.includes('new') ? 'new' : kinds.includes('changed-both') ? 'changed-both' : kinds.includes('changed-there') ? 'changed-there' : 'same';
    const c = current as Versioned | undefined;
    const deletedThere = versions.some((v) => v.deletedAt) && c && !c.deletedAt;
    const deletedHere = c?.deletedAt && versions.some((v) => !v.deletedAt);
    const status =
      kind === 'new'
        ? versions.every((v) => v.deletedAt)
          ? 'Added and then deleted on the other device.'
          : 'Added on the other device; not in this notebook.'
        : kind === 'same'
          ? 'The versions now say the same thing.'
          : deletedThere
            ? kind === 'changed-both'
              ? 'Deleted on the other device, and changed here.'
              : 'Deleted on the other device; still here.'
            : deletedHere
              ? kind === 'changed-both'
                ? 'Deleted here, and changed on the other device.'
                : 'Deleted here; the other device still has it.'
              : kind === 'changed-both'
                ? outstanding.length > 1
                  ? `Changed on this device and, ${outstanding.length} times, on others.`
                  : 'Changed on both devices.'
                : 'Changed only on the other device.';
    const differs = c ? words(versions.flatMap((v) => differingFields(c, v))) : [];
    const diff: DifferenceView = {
      table,
      recordId: outstanding[0]!.recordId,
      recordKey: key,
      what: WHAT[table] ?? table,
      kind,
      status,
      differs,
      current: c ? view(null, table, c) : null,
      others: outstanding.map((b) => view(b.id, table, b.version as Versioned, outstanding.some((o) => o !== b && covers(o.version.vv, b.version.vv)))),
      fingerprint: fingerprintOf(current, outstanding),
    };
    const subject = await subjectOf(db, table, (c ?? versions[0]!) as Versioned, alts);
    const sKey = `${subject.kind}:${subject.id}`;
    const existing = subjects.get(sKey);
    if (existing) existing.differences.push(diff);
    else {
      const t = SUBJECT_TABLE[subject.kind];
      const named = names.get(subject.id) ?? (t ? (await db.table<{ name?: string }>(t).get(subject.id))?.name : undefined);
      subjects.set(sKey, {
        key: sKey,
        kind: subject.kind,
        id: subject.id,
        name: `${SUBJECT_WORD[subject.kind]}: ${named ?? (subject.kind === 'list' ? subject.id : subject.kind === 'setting' ? 'notebook settings' : 'unnamed')}`,
        differences: [diff],
        affected: await affectedBy(db, subject.kind, subject.id, names),
        additive: false,
        fingerprint: '',
      });
    }
  }
  for (const s of subjects.values()) {
    s.differences.sort((a, b) => (a.what < b.what ? -1 : a.what > b.what ? 1 : 0));
    s.additive = s.kind === 'capture' && s.differences.every((d) => d.kind === 'new' && ADDITIVE.has(d.table));
    s.fingerprint = s.differences.map((d) => `${d.recordKey}#${d.fingerprint}`).sort().join(',');
  }
  const settled = loaded.all
    .filter((b) => b.state !== 'outstanding')
    .sort((a, b) => ((a.settled?.at ?? '') < (b.settled?.at ?? '') ? 1 : -1))
    .map((b) => ({ id: b.id, what: WHAT[b.table] ?? b.table, state: b.state, settledAt: b.settled?.at ?? null, summary: summaryOf(b.table, b.version as Versioned, names) }));
  const list = [...subjects.values()].sort((a, b) => Number(a.additive) - Number(b.additive) || (a.name < b.name ? -1 : 1));
  return { outstanding: list.reduce((n, s) => n + s.differences.length, 0), subjects: list, settled };
}

/** How many records have versions still to settle (for the notice). Reads only. */
export async function outstandingCount(db: GusDatabase): Promise<number> {
  return new Set((await db.branchRecords.where('state').equals('outstanding').toArray()).map((b) => b.recordKey)).size;
}

// ─── Choosing ──────────────────────────────────────────────────────────────

/** For one record: use one kept version, or keep the notebook's own. */
type Plan = { recordKey: string; choice: { use: string } | 'keep' };

/**
 * Writes the chef's choices for some records, in one commit. `expected` is
 * what each record's fingerprint was when shown: if any no longer holds,
 * nothing is written.
 */
async function settle(db: GusDatabase, plans: Plan[], expected: Map<string, string>): Promise<{ written: string[] }> {
  const at = new Date().toISOString();
  const { deviceId } = (await ensureNotebook(db)).device;
  const touched = { formulations: new Set<string>(), dishes: new Set<string>() };
  const result = await db.transaction(async (tx) => {
    const outstandingAll = await tx.branchRecords.where('state').equals('outstanding').toArray();
    const byKey = new Map<string, BranchRecord[]>();
    for (const b of outstandingAll) byKey.set(b.recordKey, [...(byKey.get(b.recordKey) ?? []), b]);
    const byRecordId = new Map<string, BranchRecord[]>();
    for (const b of outstandingAll) byRecordId.set(b.recordId, [...(byRecordId.get(b.recordId) ?? []), b]);

    // What the chef saw must still hold.
    const planned = new Map<string, Plan['choice']>();
    for (const p of plans) {
      const alts = byKey.get(p.recordKey) ?? [];
      if (!alts.length) throw new ReconcileError('stale', STALE);
      const current = await tx.table<RecordBase>(alts[0]!.table).get(alts[0]!.recordId);
      if (expected.has(p.recordKey) && fingerprintOf(current, alts) !== expected.get(p.recordKey)) throw new ReconcileError('stale', STALE);
      if (typeof p.choice === 'object' && !alts.some((a) => a.id === (p.choice as { use: string }).use)) throw new ReconcileError('stale', STALE);
      planned.set(p.recordKey, p.choice);
    }

    // What a chosen version needs that the notebook doesn't have comes with it: kept versions of
    // records absent here (a new revision, its photo, its ingredient). Something the chef chose to
    // leave out is never brought back by it.
    const leftOut = new Set((await tx.branchRecords.where('state').equals('not-used').toArray()).map((b) => b.recordId));
    const queue = [...planned.entries()].filter(([, c]) => c !== 'keep').map(([k, c]) => (byKey.get(k) ?? []).find((a) => a.id === (c as { use: string }).use)!);
    while (queue.length) {
      const chosen = queue.pop()!;
      if (chosen.version.deletedAt) continue;
      for (const id of namedIds(chosen.version as Versioned)) {
        const alts = byRecordId.get(id);
        if (!alts?.length) {
          if (leftOut.has(id)) {
            const t = (await tx.branchRecords.where('state').equals('not-used').toArray()).find((b) => b.recordId === id)!;
            const here = await tx.table<RecordBase>(t.table).get(id);
            if (!here || here.deletedAt)
              throw new ReconcileError('needs', `This version uses ${WHAT[t.table]?.toLowerCase() ?? 'a record'} you chose to leave out, so it can’t be brought across on its own. Keep this notebook’s version, or add what it needs again first.`);
          }
          continue;
        }
        const key = alts[0]!.recordKey;
        if (planned.has(key)) continue;
        const here = await tx.table<RecordBase>(alts[0]!.table).get(id);
        if (here && !here.deletedAt) continue;
        const latest = alts.find((a) => alts.every((o) => covers(a.version.vv, o.version.vv)));
        if (!latest) throw new ReconcileError('needs', `This version needs ${WHAT[alts[0]!.table]?.toLowerCase() ?? 'a record'} that has more than one version still to choose between. Choose that first.`);
        planned.set(key, { use: latest.id });
        queue.push(latest);
      }
    }

    // The records to write, and the kept versions they settle.
    const writes: { table: RecordTableName; row: Versioned; settles: BranchRecord[]; used: string | null }[] = [];
    const keys = [...planned.keys()];
    const { dots, epoch } = await nextDots(tx, keys.length);
    for (const [i, key] of keys.entries()) {
      const choice = planned.get(key)!;
      const alts = byKey.get(key)!;
      const table = alts[0]!.table;
      const current = (await tx.table<RecordBase>(table).get(alts[0]!.recordId)) as Versioned | undefined;
      const versions = alts.map((a) => a.version as Versioned);
      const change = { dot: dots[i]!, epoch, at };
      let row: Versioned;
      if (choice === 'keep') {
        // The notebook's own record, as a change covering the others; with none, the record stays out (a tombstone keeps it).
        const base = current ?? versions.find((v) => versions.every((o) => covers(v.vv, o.vv))) ?? versions[0]!;
        row = settledRecord(table, base, [...(current ? [current] : []), ...versions], { ...change, deleted: !current });
      } else {
        const chosen = alts.find((a) => a.id === choice.use)!;
        row = settledRecord(table, chosen.version as Versioned, [...(current ? [current] : []), ...versions], change);
      }
      writes.push({ table, row, settles: alts, used: choice === 'keep' ? null : choice.use });
    }

    // A dish line needs its dish; a dish isn't deleted from under lines that stay.
    const writing = new Map(writes.map((w) => [`${w.table}:${w.row.id}`, w.row]));
    for (const w of writes) {
      if (w.table === 'dishLines' && !w.row.deletedAt) {
        const dishId = String(w.row.dishId);
        const dish = writing.get(`dishes:${dishId}`) ?? ((await tx.dishes.get(dishId)) as Versioned | undefined);
        if (!dish || dish.deletedAt) throw new ReconcileError('needs', 'This line’s dish is deleted in this notebook. Bring the dish across first, or keep this notebook’s version.');
      }
      if (w.table === 'dishes' && w.row.deletedAt) {
        const lines = (await tx.dishLines.where('dishId').equals(w.row.id).toArray()).filter((l) => !l.deletedAt && !writing.get(`dishLines:${l.id}`)?.deletedAt);
        if (lines.length) throw new ReconcileError('needs', `The dish has ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} here that weren’t deleted with it on the other device. Settle the whole dish, or keep it.`);
      }
    }

    // Photos are at least as restricted as what shows them (never loosened: only tightened).
    const captures = writes.some((w) => w.table === 'mediaRecords') ? await tx.captures.toArray() : [];
    for (const w of writes) {
      if (w.table !== 'mediaRecords') continue;
      const holders = captures.filter((c) => !c.deletedAt && c.mediaRecordIds.includes(w.row.id)).map((c) => (writing.get(`captures:${c.id}`) as Capture | undefined)?.restriction ?? c.restriction);
      if (holders.length) w.row.restriction = strictest(w.row.restriction as Restriction, ...holders);
    }

    for (const w of writes) await tx.table(w.table).put(w.row);
    // The kept versions settled: the chosen one used, the rest not used (kept, as history).
    const { dots: stateDots } = await nextDots(tx, writes.reduce((n, w) => n + w.settles.length, 0));
    let d = 0;
    const settledRows: BranchRecord[] = [];
    for (const w of writes) {
      for (const b of w.settles) {
        const dot = stateDots[d++]!;
        settledRows.push({ ...b, state: b.id === w.used ? 'used' : 'not-used', settled: { at, by: deviceId }, vv: joinVersions([b.vv, { [dot.deviceId]: dot.counter }]), dot, epoch, updatedAt: at });
      }
    }
    await tx.branchRecords.bulkPut(settledRows);

    for (const w of writes) {
      if (w.table === 'captures' && !w.row.deletedAt) {
        const c = w.row as unknown as Capture;
        await tightenMedia(tx, c.mediaRecordIds, c.restriction);
        const chosenRestriction = (w.used ? (w.settles.find((b) => b.id === w.used)!.version as { restriction?: Restriction }).restriction : undefined) ?? c.restriction;
        if (!isAtLeastAsStrict(chosenRestriction, c.restriction)) {
          const evidence = (await tx.associations.where('fromKey').equals(refKey({ kind: 'capture', id: c.id })).toArray()).filter((a) => !a.deletedAt && a.role === 'evidence');
          await tightenUncertaintiesFor(tx, c.id, c.restriction, evidence);
        }
      }
      if (w.table === 'dishes' && !w.row.deletedAt) {
        const dish = w.row as unknown as Dish;
        if (dish.platingPhotoId) await tightenMedia(tx, [dish.platingPhotoId], dish.restriction);
      }
      if (w.table === 'formulations') touched.formulations.add(w.row.id);
      if (w.table === 'formulationRevisions') touched.formulations.add(String(w.row.formulationId));
      if (w.table === 'dishes') touched.dishes.add(w.row.id);
      if (w.table === 'dishLines') touched.dishes.add(String(w.row.dishId));
    }
    return { written: writes.map((w) => `${w.table}:${w.row.id}`) };
  });
  for (const id of touched.formulations) await updateIndexesForFormulation(db, id);
  for (const id of touched.dishes) await updateIndexesForDish(db, id);
  return result;
}

/** Uses one kept version for its record (the notebook's record becomes it). */
export async function useVersion(db: GusDatabase, recordKey: string, branchRecordId: string, fingerprint: string): Promise<{ written: string[] }> {
  return settle(db, [{ recordKey, choice: { use: branchRecordId } }], new Map([[recordKey, fingerprint]]));
}

/** Keeps the notebook's own record (or, for one only on the other device, leaves it out). */
export async function keepThisVersion(db: GusDatabase, recordKey: string, fingerprint: string): Promise<{ written: string[] }> {
  return settle(db, [{ recordKey, choice: 'keep' }], new Map([[recordKey, fingerprint]]));
}

/**
 * Settles a whole subject at once: `theirs` uses the other device's version
 * of every record in it (the latest, where it has several), `ours` keeps this
 * notebook's. `fingerprint` is the subject's as shown.
 */
export async function settleSubject(db: GusDatabase, subjectKey: string, side: 'theirs' | 'ours', fingerprint: string): Promise<{ written: string[] }> {
  const subject = (await reconciliationView(db)).subjects.find((s) => s.key === subjectKey);
  if (!subject || subject.fingerprint !== fingerprint) throw new ReconcileError('stale', STALE);
  const plans: Plan[] = [];
  for (const d of subject.differences) {
    if (side === 'ours') plans.push({ recordKey: d.recordKey, choice: 'keep' });
    else {
      const latest = d.others.filter((o) => !o.earlier);
      if (latest.length !== 1) throw new ReconcileError('needs', `${d.what} has ${latest.length} different versions from other devices. Choose between them one by one.`);
      plans.push({ recordKey: d.recordKey, choice: { use: latest[0]!.id! } });
    }
  }
  return settle(db, plans, new Map(subject.differences.map((d) => [d.recordKey, d.fingerprint])));
}

/**
 * Adds every capture made only on the other device, with its photos, links
 * and notes, together (they are additive: nothing here is replaced). A link
 * to something the notebook doesn't have stays to settle with that subject.
 */
export async function bringCapturesAcross(db: GusDatabase, fingerprints: Record<string, string>): Promise<{ written: string[] }> {
  const view = await reconciliationView(db);
  const additive = view.subjects.filter((s) => s.additive);
  for (const s of additive) if (fingerprints[s.key] !== s.fingerprint) throw new ReconcileError('stale', STALE);
  if (additive.length !== Object.keys(fingerprints).length) throw new ReconcileError('stale', STALE);
  const candidates = new Map<string, { recordKey: string; use: string; fingerprint: string }>();
  for (const s of additive) {
    for (const d of s.differences) {
      const latest = d.others.filter((o) => !o.earlier);
      if (latest.length === 1) candidates.set(d.recordId, { recordKey: d.recordKey, use: latest[0]!.id!, fingerprint: d.fingerprint });
    }
  }
  // Leave out anything that needs a record the notebook doesn't have and that isn't a capture's.
  const outstanding = await db.branchRecords.where('state').equals('outstanding').toArray();
  const absent = new Set<string>();
  for (const b of outstanding) if (!(await db.table<RecordBase>(b.table).get(b.recordId))) absent.add(b.recordId);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [id, c] of candidates) {
      const version = outstanding.find((b) => b.id === c.use)?.version as Versioned | undefined;
      if (!version || [...namedIds(version)].some((n) => absent.has(n) && !candidates.has(n))) {
        candidates.delete(id);
        changed = true;
      }
    }
  }
  const plans: Plan[] = [...candidates.values()].map((c) => ({ recordKey: c.recordKey, choice: { use: c.use } }));
  const expected = new Map([...candidates.values()].map((c) => [c.recordKey, c.fingerprint]));
  if (!plans.length) return { written: [] };
  return settle(db, plans, expected);
}
