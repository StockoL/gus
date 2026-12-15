/**
 * Ranking and match reasons (W6; GUS_ARCHITECTURE §9). Pure and deterministic.
 *
 * Order: an exact name, then an exact alias, then every word in the name
 * (from its start before elsewhere), then every word in an alias, then every
 * word in one of its types or tags, then contents by where the words are (an
 * ingredient line before the method, the method before guidance and notes).
 * Between names the words match equally, the one they fill more of comes
 * first ("puree": Pommes purée before Short rib, pommes purée). Only then does
 * the current kitchen count; then the name, alphabetically, then the record's
 * id, so the same notebook and query always give the same order.
 *
 * Every result says why it matched. The best matches lead, whatever their
 * kind; the rest are grouped by kind, so grouping never hides a strong match.
 */

import { singular } from '../ingredients/names';
import { wordsOf, type ClassKind, type FieldKind, type SearchEntry, type SearchKind } from './entries';

export interface SearchQuery {
  /** What was typed. */
  text: string;
  /** Its words, compared as names are. The last may be unfinished. */
  words: string[];
}

export function readQuery(text: string): SearchQuery | null {
  const words = wordsOf(text);
  return words.length ? { text, words } : null;
}

/**
 * The full-text query (FTS5 syntax) for the candidates: every word, in its
 * written or singular form, the last also as a prefix (still being typed).
 * Words are a–z and 0–9 only (wordsOf), so quoting them is enough.
 */
export function ftsQuery(q: SearchQuery, where: 'names' | 'all', state: 'live' | 'archived' | 'any'): string {
  const terms = q.words.map((w, i) => {
    const forms = [`"${w}"${i === q.words.length - 1 ? '*' : ''}`];
    const one = singular(w);
    if (one !== w) forms.push(`"${one}"`);
    return forms.length > 1 ? `(${forms.join(' OR ')})` : forms[0]!;
  });
  // Types and tags are found with names, so a long list of content matches can't crowd them out.
  const columns = where === 'names' ? '{tName tAliases tClass}' : '{tName tAliases tClass tContent}';
  const words = `${columns} : (${terms.join(' AND ')})`;
  // Archived entries are few: leaving them out (NOT) costs far less than intersecting with every live one.
  return state === 'any' ? words : state === 'live' ? `${words} NOT tState : "archived"` : `${words} AND tState : "archived"`;
}

/** Field weights for the core's BM25, in the order of the `~` fields: name, aliases, types and tags, contents, state. */
export const FTS_WEIGHTS = [10, 8, 4, 1, 0];

/** A run of text, marked where a searched word is. */
export interface Segment {
  text: string;
  hit: boolean;
}

export type ReasonKind = 'name' | 'alias' | ClassKind | FieldKind;

export interface Reason {
  kind: ReasonKind;
  /** The name, alias or field text, shortened around the match. */
  segments: Segment[];
}

export interface Match {
  entry: SearchEntry;
  score: number;
  /** Exact name or alias (the chef named the record): the only matches that bring its relationships. */
  exact: boolean;
  /** How much of the name or alias matched the words fill (0 to 1): between equal scores, the fuller first. */
  fit: number;
  reasons: Reason[];
}

const FIELD_WEIGHT: Record<FieldKind, number> = { line: 6, method: 5, description: 5, working: 4, ready: 4, watch: 4, doneWhen: 4, storage: 4, note: 3, plating: 3, contact: 2, captured: 3 };

/** Does a word of the text match a searched word (the last searched word may be unfinished)? */
function sameWord(searched: string, word: string, unfinished: boolean): boolean {
  if (word === searched || singular(word) === singular(searched)) return true;
  return unfinished && word.startsWith(searched);
}

/** Which searched words a text holds. */
function wordsIn(q: SearchQuery, text: string): Set<number> {
  const words = wordsOf(text);
  const found = new Set<number>();
  q.words.forEach((s, i) => {
    if (words.some((w) => sameWord(s, w, i === q.words.length - 1))) found.add(i);
  });
  return found;
}

/** Does the text start with the searched words, in order? */
function startsWithQuery(q: SearchQuery, text: string): boolean {
  const words = wordsOf(text);
  return q.words.every((s, i) => words[i] !== undefined && sameWord(s, words[i]!, i === q.words.length - 1));
}

/** Exactly the name, as names are compared (case, accents, a plural last word). */
function sameName(q: SearchQuery, text: string): boolean {
  const a = q.words.join(' ');
  const b = wordsOf(text).join(' ');
  return b.length > 0 && (a === b || singular(a) === singular(b));
}

const SNIPPET = 90;

/** The text marked where searched words are, shortened to about SNIPPET characters around the first. */
export function segmentsOf(q: SearchQuery, text: string): Segment[] {
  const marks: [number, number][] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const found = wordsOf(m[0]).some((w) => q.words.some((s, i) => sameWord(s, w, i === q.words.length - 1)));
    if (found) marks.push([m.index!, m.index! + m[0].length]);
  }
  let from = 0;
  let to = text.length;
  if (text.length > SNIPPET) {
    const first = marks[0]?.[0] ?? 0;
    from = Math.max(0, Math.min(first - 30, text.length - SNIPPET));
    to = Math.min(text.length, from + SNIPPET);
  }
  const out: Segment[] = [];
  let at = from;
  for (const [s, e] of marks) {
    if (e <= from || s >= to) continue;
    if (s > at) out.push({ text: text.slice(at, s), hit: false });
    out.push({ text: text.slice(Math.max(s, at), Math.min(e, to)), hit: true });
    at = Math.min(e, to);
  }
  if (at < to) out.push({ text: text.slice(at, to), hit: false });
  if (from > 0) out.unshift({ text: '…', hit: false });
  if (to < text.length) out.push({ text: '…', hit: false });
  return out;
}

/**
 * How an entry matches, or null when none of its own words do (the index
 * found it, so normally they do).
 */
export function matchEntry(q: SearchQuery, entry: SearchEntry): Match | null {
  const all = q.words.length;
  const reason = (kind: ReasonKind, text: string): Reason => ({ kind, segments: segmentsOf(q, text) });
  const fit = (text: string) => Math.min(1, all / Math.max(1, wordsOf(text).length));
  if (sameName(q, entry.name)) return { entry, score: 100, exact: true, fit: 1, reasons: [reason('name', entry.name)] };
  const alias = entry.aliases.find((a) => sameName(q, a));
  if (alias) return { entry, score: 90, exact: true, fit: 1, reasons: [reason('alias', alias)] };
  if (wordsIn(q, entry.name).size === all) return { entry, score: startsWithQuery(q, entry.name) ? 80 : 70, exact: false, fit: fit(entry.name), reasons: [reason('name', entry.name)] };
  const inAlias = entry.aliases.find((a) => wordsIn(q, a).size === all);
  if (inAlias) return { entry, score: startsWithQuery(q, inAlias) ? 65 : 60, exact: false, fit: fit(inAlias), reasons: [reason('alias', inAlias)] };
  // A type or tag holding every word: how the chef classified it, above anything it merely says.
  const inClass = (entry.classes ?? []).find((c) => wordsIn(q, c.text).size === all);
  if (inClass) return { entry, score: 55, exact: false, fit: fit(inClass.text), reasons: [reason(inClass.field, inClass.text)] };

  // Contents: the fields holding searched words, the weightiest first; together they hold every word.
  const holding = entry.fields
    .map((f, order) => ({ f, order, found: wordsIn(q, f.text) }))
    .filter((x) => x.found.size > 0)
    .sort((a, b) => b.found.size - a.found.size || FIELD_WEIGHT[b.f.field] - FIELD_WEIGHT[a.f.field] || a.order - b.order);
  if (!holding.length) return null;
  const covered = new Set<number>();
  const shown: Reason[] = [];
  for (const h of holding) {
    if ([...h.found].every((i) => covered.has(i)) && shown.length) continue;
    h.found.forEach((i) => covered.add(i));
    shown.push(reason(h.f.field, h.f.text));
    if (covered.size === all || shown.length === 2) break;
  }
  // Words found only in the name, an alias, a type or a tag still count towards the match.
  wordsIn(q, [entry.name, ...entry.aliases, ...(entry.classes ?? []).map((c) => c.text)].join(' ')).forEach((i) => covered.add(i));
  if (covered.size < all) return null;
  const best = holding[0]!;
  // Contents rank below every name, alias, type and tag match: at most 20 + 6 × 5 = 50.
  return { entry, score: 20 + FIELD_WEIGHT[best.f.field] * 5 - (best.found.size < all ? 5 : 0), exact: false, fit: 0, reasons: shown };
}

const KIND_ORDER: SearchKind[] = ['preparation', 'formulation', 'dish', 'menu', 'ingredient', 'product', 'supplier', 'capture'];
const collator = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true });

/** Best first; between equal matches the fuller fit, and only then the current kitchen, the name, the id. */
export function rank(matches: Match[], kitchenId: string | null): Match[] {
  const here = (m: Match) => (kitchenId !== null && m.entry.kitchenId === kitchenId ? 0 : 1);
  return [...matches].sort(
    (a, b) => b.score - a.score || b.fit - a.fit || here(a) - here(b) || collator.compare(a.entry.name, b.entry.name) || KIND_ORDER.indexOf(a.entry.kind) - KIND_ORDER.indexOf(b.entry.kind) || (a.entry.recordId < b.entry.recordId ? -1 : a.entry.recordId > b.entry.recordId ? 1 : 0),
  );
}

export interface Arranged<T> {
  /** The strongest results, whatever their kind. */
  best: T[];
  /** The rest by kind, each in rank order. */
  groups: { kind: SearchKind; items: T[] }[];
}

/** Up to `lead` results lead, whatever their kind; the rest are grouped. A short list isn't grouped at all. */
export function arrange<T extends { entry: SearchEntry }>(ranked: T[], lead = 5, ungroupedUpTo = 8): Arranged<T> {
  if (ranked.length <= ungroupedUpTo) return { best: ranked, groups: [] };
  const best = ranked.slice(0, lead);
  const rest = ranked.slice(lead);
  const groups = KIND_ORDER.map((kind) => ({ kind, items: rest.filter((m) => m.entry.kind === kind) })).filter((g) => g.items.length);
  return { best, groups };
}
