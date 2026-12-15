/**
 * What search knows about each record (W6; GUS_ARCHITECTURE §9): one entry per
 * searchable record, made from that record's own words. Pure: the data layer
 * (src/data/search.ts) reads the records and keeps the entries current in the
 * same commit as the change; the storage core keeps a full-text index of the
 * entries' `t…` fields.
 *
 * An entry holds only what the record itself says: its name, its aliases, how
 * it is classified (a preparation's type and tags, a dish's tags) and its
 * contents (ingredient lines as written, method, guidance, notes). Names of
 * other records are never copied in, so renaming one can't leave a stale
 * entry behind; how records are related comes from the relationships
 * themselves (the derived "used in" indexes), never from search. The
 * classification's words are list values' (DECISION 16), which are only ever
 * added, never renamed or removed (data/lists.ts): renaming one, if it is ever
 * allowed, must derive again the entries of the records that use it.
 *
 * Words are compared as names are (domain/ingredients/names.ts): case and
 * accents folded, punctuation dropped, and each word also kept in its singular
 * form, so "shallots" finds "shallot" and the reverse.
 */

import { normalizeName, singular } from '../ingredients/names';
import type { Restriction } from '../restriction/restriction';
import type { Capture } from '../capture/types';
import type { Dish, Formulation, FormulationRevision, Ingredient, IngredientLine, Menu, Preparation, Product, Supplier } from '../culinary/types';

export type SearchKind = 'preparation' | 'formulation' | 'ingredient' | 'product' | 'supplier' | 'dish' | 'menu' | 'capture';

/** Where in a record a piece of its contents is. */
export type FieldKind = 'line' | 'method' | 'working' | 'ready' | 'watch' | 'doneWhen' | 'storage' | 'note' | 'description' | 'plating' | 'contact' | 'captured';

export interface SearchField {
  field: FieldKind;
  text: string;
}

/** How a record is classified: a type or a tag from the chef's lists. */
export type ClassKind = 'type' | 'tag';

export interface SearchClass {
  field: ClassKind;
  text: string;
}

export interface SearchEntry {
  /** `kind:recordId`. */
  id: string;
  kind: SearchKind;
  recordId: string;
  /** A formulation's preparation, a product's ingredient: named when shown, never copied in. */
  parentId: string | null;
  name: string;
  aliases: string[];
  /** Its type and tags, by name. Schema 10. */
  classes: SearchClass[];
  fields: SearchField[];
  /** Archived itself, or (formulations, products) its preparation or ingredient is. */
  archived: boolean;
  /** Formulations, dishes and menus carry a restriction; other kinds have none. */
  restriction: Restriction | null;
  kitchenId: string | null;
  /** The indexed words (the storage core's `~` fields). A search's results come back without them. */
  tName: string;
  tAliases: string;
  tClass: string;
  tContent: string;
  /** `live` or `archived`: lets the index leave archived records out before counting. */
  tState: string;
}

/** The words of a text as search compares them. */
export function wordsOf(text: string): string[] {
  const n = normalizeName(text);
  return n ? n.split(' ') : [];
}

/** Indexed form: every word, and its singular where that differs. */
export function indexText(texts: readonly string[]): string {
  const out: string[] = [];
  for (const text of texts) {
    for (const w of wordsOf(text)) {
      out.push(w);
      const one = singular(w);
      if (one !== w) out.push(one);
    }
  }
  return out.join(' ');
}

export const entryId = (kind: SearchKind, recordId: string) => `${kind}:${recordId}`;

function entry(kind: SearchKind, recordId: string, parts: { name: string; aliases?: string[]; classes?: SearchClass[]; fields?: SearchField[]; archived: boolean; restriction?: Restriction | null; kitchenId?: string | null; parentId?: string | null }): SearchEntry {
  const aliases = (parts.aliases ?? []).filter((a) => a.trim());
  const classes = (parts.classes ?? []).filter((c) => c.text.trim());
  const fields = (parts.fields ?? []).filter((f) => f.text.trim());
  return {
    id: entryId(kind, recordId),
    kind,
    recordId,
    parentId: parts.parentId ?? null,
    name: parts.name,
    aliases,
    classes,
    fields,
    archived: parts.archived,
    restriction: parts.restriction ?? null,
    kitchenId: parts.kitchenId ?? null,
    tName: indexText([parts.name]),
    tAliases: indexText(aliases),
    tClass: indexText(classes.map((c) => c.text)),
    tContent: indexText(fields.map((f) => f.text)),
    tState: parts.archived ? 'archived' : 'live',
  };
}

/**
 * A line's own words: as the chef wrote it (D131). A line Gus composed (imported
 * or earlier, no wording kept) contributes only what it holds as text (its
 * unresolved wording, qualifier and state); the ingredient it names is found
 * through the relationship, not copied in.
 */
export function lineText(line: IngredientLine): string {
  if (line.written?.trim()) return line.written.trim();
  return [line.target.kind === 'unresolved' ? line.target.text : '', line.qualifier ?? '', line.state].filter((t) => t.trim()).join(', ');
}

/** List values' wording by id (types and tags): a value no longer there is left out. */
export type ListWords = ReadonlyMap<string, string>;

const classesOf = (words: ListWords, typeId: string | null, tagIds: readonly string[]): SearchClass[] => [
  ...(typeId && words.has(typeId) ? [{ field: 'type' as const, text: words.get(typeId)! }] : []),
  ...tagIds.filter((id) => words.has(id)).map((id) => ({ field: 'tag' as const, text: words.get(id)! })),
];

export function preparationEntry(p: Preparation, words: ListWords = new Map()): SearchEntry {
  return entry('preparation', p.id, { name: p.name, aliases: p.aliases, classes: classesOf(words, p.typeId, p.tagIds ?? []), archived: Boolean(p.archivedAt) });
}

/** A formulation's adopted revision is what it says; one with none adopted has only its name and note. */
export function formulationEntry(f: Formulation, adopted: FormulationRevision | null, preparationArchived: boolean): SearchEntry {
  const fields: SearchField[] = [];
  const c = adopted?.content;
  if (c) {
    for (const g of c.groups) for (const l of g.lines) fields.push({ field: 'line', text: lineText(l) });
    for (const s of c.steps) {
      fields.push({ field: 'method', text: s.text });
      for (const cue of s.cues ?? []) fields.push({ field: cue.kind, text: cue.text });
    }
    for (const d of c.doneWhen) fields.push({ field: 'doneWhen', text: d.text });
    for (const d of c.storageAndUse) fields.push({ field: 'storage', text: d.text });
  }
  fields.push({ field: 'note', text: f.note });
  return entry('formulation', f.id, { name: f.name, fields, archived: Boolean(f.archivedAt) || preparationArchived, restriction: f.restriction, kitchenId: f.kitchenId, parentId: f.preparationId });
}

export function ingredientEntry(i: Ingredient): SearchEntry {
  return entry('ingredient', i.id, { name: i.name, aliases: i.aliases, archived: Boolean(i.archivedAt) });
}

export function productEntry(p: Product, ingredientArchived: boolean): SearchEntry {
  return entry('product', p.id, { name: p.brand, archived: Boolean(p.archivedAt) || ingredientArchived, kitchenId: p.kitchenId, parentId: p.ingredientId });
}

export function supplierEntry(s: Supplier): SearchEntry {
  return entry('supplier', s.id, { name: s.name, fields: [{ field: 'contact', text: s.contact }], archived: Boolean(s.archivedAt), kitchenId: s.kitchenId });
}

export function dishEntry(d: Dish, words: ListWords = new Map()): SearchEntry {
  return entry('dish', d.id, {
    name: d.name,
    classes: classesOf(words, null, d.tagIds ?? []),
    fields: [
      { field: 'description', text: d.description },
      { field: 'plating', text: d.platingSpec },
    ],
    archived: Boolean(d.archivedAt),
    restriction: d.restriction,
    kitchenId: d.kitchenId,
  });
}

export function menuEntry(m: Menu): SearchEntry {
  return entry('menu', m.id, { name: m.name, archived: Boolean(m.archivedAt), restriction: m.restriction, kitchenId: m.kitchenId });
}

/**
 * A capture (F3, D154): found by its title, its description and what was typed
 * or dictated, never by anything read from its photos or recordings. With no
 * title, its name is the first line of its words, so it reads as it does in
 * the Inbox; a capture with no words at all can't be found by words.
 */
export function captureEntry(c: Capture & { id: string }): SearchEntry {
  const first = (text: string) => text.trim().split(/\r?\n/)[0]?.trim() ?? '';
  const name = first(c.title) || first(c.body) || first(c.description);
  return entry('capture', c.id, {
    name,
    fields: [
      { field: 'captured', text: c.body },
      { field: 'description', text: c.description },
    ],
    archived: false,
    restriction: c.restriction,
    kitchenId: c.kitchenId,
  });
}
