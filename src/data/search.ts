/**
 * Searching the notebook (W6; F2_PLAN §3 W6; GUS_ARCHITECTURE §9): one search
 * across preparations, formulations, ingredients, products, suppliers, dishes
 * and menus, by name and alias, then by contents. Local and deterministic: no
 * network, no AI, no literature.
 *
 * Three ways of finding things, kept apart:
 * - **a record by name**: its name or an alias (`reason.kind` name, alias);
 * - **contents**: words in its ingredient lines as written, method, guidance
 *   and notes (the field is the reason);
 * - **related records**: when the search names an ingredient or preparation
 *   exactly, what uses it, from the relationships the notebook records
 *   ("used in"). Search never suggests a relationship of its own.
 *
 * The storage core finds candidates in the full-text index of
 * `searchEntries` (searchIndex.ts keeps it current), at most a bounded
 * number; this module ranks them, says why each matched, names their
 * preparation or ingredient (read by key), and leaves archived records out
 * unless asked, saying how many there are. Nothing reads a whole table.
 */

import { readQuery, ftsQuery, FTS_WEIGHTS, matchEntry, rank, arrange, type Match, type Reason } from '../domain/search/rank';
import type { SearchEntry, SearchKind } from '../domain/search/entries';
import type { Restriction } from '../domain/restriction/restriction';
import { engine } from './store/engine';
import { usesNamed, type UsedIn } from './library';
import type { GusDatabase } from './schema';

/** Candidates read from the index: every name match up to this, and the best content matches up to this. */
export const NAME_CANDIDATES = 200;
export const CONTENT_CANDIDATES = 200;
/** How many of an exact match's uses are named (its page lists them all). */
export const RELATED_SHOWN = 12;

export interface SearchResult {
  key: string;
  kind: SearchKind;
  recordId: string;
  href: string;
  /** The Library page it opens, as `kind:id` (a formulation's preparation, a product's ingredient). */
  opens: string;
  /** The record's name; a formulation's and a product's say whose they are in `of`. */
  name: string;
  /** "Chicken stock" for a formulation, "Butter" for a product. */
  of: string | null;
  reasons: Reason[];
  archived: boolean;
  restriction: Restriction | null;
  /** In the kitchen chosen on this device. */
  here: boolean;
  score: number;
}

export interface RelatedRecords {
  /** The ingredient or preparation the search named exactly. */
  about: { kind: 'ingredient' | 'preparation'; id: string; name: string; href: string };
  usedIn: (UsedIn & { href: string })[];
  /** Uses not named here (archived ones left out unless asked, and beyond RELATED_SHOWN). */
  more: number;
}

export interface SearchView {
  query: string;
  best: SearchResult[];
  groups: { kind: SearchKind; results: SearchResult[] }[];
  /** Matches in the index, archived ones included only when asked. */
  total: number;
  /** Matches the index has beyond the candidates read (add a word to narrow them). */
  beyond: number;
  /** Archived records that match, left out because archived ones weren't asked for. */
  archivedLeftOut: number;
  related: RelatedRecords[];
}

const TABLE = 'searchEntries';

/** The Library page a result opens: a formulation on its preparation's, a product on its ingredient's. */
function pageOf(e: SearchEntry): { opens: string; href: string } {
  switch (e.kind) {
    case 'formulation':
      return { opens: `preparation:${e.parentId}`, href: `/library/preparation/${e.parentId}?f=${e.recordId}` };
    case 'product':
      return { opens: `ingredient:${e.parentId}`, href: `/library/ingredient/${e.parentId}` };
    case 'capture':
      return { opens: `capture:${e.recordId}`, href: `/inbox/${e.recordId}` };
    default:
      return { opens: `${e.kind}:${e.recordId}`, href: `/library/${e.kind}/${e.recordId}` };
  }
}

/** The search, or null when nothing searchable was typed. */
export async function searchNotebook(db: GusDatabase, text: string, options: { archived: boolean; kitchenId: string | null }): Promise<SearchView | null> {
  const q = readQuery(text);
  if (!q) return null;
  await db.open();
  const e = engine();
  const state = options.archived ? 'any' : 'live';
  const [names, all, archivedOnly] = await Promise.all([
    e.textSearch(db.name, TABLE, ftsQuery(q, 'names', state), FTS_WEIGHTS, NAME_CANDIDATES),
    e.textSearch(db.name, TABLE, ftsQuery(q, 'all', state), FTS_WEIGHTS, CONTENT_CANDIDATES),
    options.archived ? null : e.textSearch(db.name, TABLE, ftsQuery(q, 'all', 'archived'), [], 1),
  ]);
  const candidates = new Map<string, SearchEntry>();
  for (const row of [...names.rows, ...all.rows]) candidates.set(row.key, row.json as unknown as SearchEntry);
  const matches = rank(
    [...candidates.values()].map((entry) => matchEntry(q, entry)).filter((m): m is Match => m !== null),
    options.kitchenId,
  );

  // Whose formulation, whose product: named by key.
  const parents = (kind: SearchKind) => [...new Set(matches.filter((m) => m.entry.kind === kind).map((m) => m.entry.parentId!))];
  const [preparations, ingredients] = await Promise.all([db.preparations.bulkGet(parents('formulation')), db.ingredients.bulkGet(parents('product'))]);
  const parentName = new Map([...preparations, ...ingredients].filter((p) => p && !p.deletedAt).map((p) => [p!.id, p!.name]));

  const result = (m: Match): SearchResult => ({
    key: m.entry.id,
    kind: m.entry.kind,
    recordId: m.entry.recordId,
    ...pageOf(m.entry),
    name: m.entry.name || (m.entry.kind === 'product' ? 'Unbranded' : ''),
    of: m.entry.parentId ? (parentName.get(m.entry.parentId) ?? null) : null,
    reasons: m.reasons,
    archived: m.entry.archived,
    restriction: m.entry.restriction,
    here: options.kitchenId !== null && m.entry.kitchenId === options.kitchenId,
    score: m.score,
  });
  const arranged = arrange(matches.map((m) => ({ entry: m.entry, result: result(m) })));

  // What uses an ingredient or preparation named exactly (at most two of them): from the recorded relationships.
  const exact = matches.filter((m) => m.exact && (m.entry.kind === 'ingredient' || m.entry.kind === 'preparation')).slice(0, 2);
  const related = await Promise.all(exact.map((m) => usesOf(db, m.entry, options.archived)));

  return {
    query: text,
    best: arranged.best.map((x) => x.result),
    groups: arranged.groups.map((g) => ({ kind: g.kind, results: g.items.map((x) => x.result) })),
    total: all.total,
    beyond: Math.max(0, all.total - candidates.size),
    archivedLeftOut: archivedOnly?.total ?? 0,
    related: related.filter((r) => r.usedIn.length > 0 || r.more > 0),
  };
}

async function usesOf(db: GusDatabase, entry: SearchEntry, archived: boolean): Promise<RelatedRecords> {
  const kind = entry.kind as 'ingredient' | 'preparation';
  const uses = kind === 'ingredient' ? await db.ingredientUses.where('ingredientId').equals(entry.recordId).toArray() : await db.preparationUses.where('preparationId').equals(entry.recordId).toArray();
  const [dishes, owners] = await Promise.all([db.dishes.bulkGet(uses.filter((u) => u.ownerKind === 'dish').map((u) => u.ownerId)), db.formulations.bulkGet(uses.filter((u) => u.ownerKind === 'formulation').map((u) => u.ownerId))]);
  const ownerPreparations = await db.preparations.bulkGet([...new Set(owners.filter(Boolean).map((f) => f!.preparationId))]);
  // One row per preparation (its formulations may each use it), named as the record pages name them.
  const seen = new Set<string>();
  const named = usesNamed(uses, dishes, owners, ownerPreparations)
    .filter((u) => {
      const id = u.preparationId ?? u.id;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((u) => ({ ...u, href: u.kind === 'dish' ? `/library/dish/${u.id}` : `/library/preparation/${u.preparationId}` }));
  const collator = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true });
  const shown = named.filter((u) => archived || !u.archived).sort((a, b) => collator.compare(a.name, b.name));
  return {
    about: { kind, id: entry.recordId, name: entry.name, href: `/library/${kind}/${entry.recordId}` },
    usedIn: shown.slice(0, RELATED_SHOWN),
    more: named.length - Math.min(shown.length, RELATED_SHOWN),
  };
}
