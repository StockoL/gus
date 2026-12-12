/**
 * The migration register (GUS_MIGRATION §7.1; F2_PLAN W4.1; D152, D166):
 * every one of Mep v14's 43 tables, every field of each, and every settings
 * key, with exactly one treatment at the Notebook release. The mapping reads
 * it (fields of a mapped table it doesn't place are kept as legacy, so nothing
 * vanishes), the report counts against it, a test fails if any table, field or
 * setting is missing from it, and §7.1 of GUS_MIGRATION.md is generated from it.
 *
 * Field treatments:
 *   mapped     a Gus field with the same meaning
 *   uncertain  mapped, with limits recorded (derived text, legacy categories, yields…)
 *   legacy     kept as Mep held it, in a legacy record linked to the Gus record (mapped
 *              tables), or in the row's own legacy record (tables kept whole)
 *   omitted    deliberately not carried, with the reason
 *   relation   (tables kept whole) a reference: kept, and resolved to the Gus record
 *              where the target was mapped (`LegacyRecord.links`)
 *
 * Releases: when a table kept as legacy is planned to be mapped (F2_PLAN F2-Q3);
 * `null` means permanent legacy: no planned feature.
 *
 * Source of the field list: Mep's own types (mep-chef-notebook `src/data/types.ts`,
 * schema 14), checked against every fixture by `register.test.ts`.
 */

export type FieldTreatment = 'mapped' | 'uncertain' | 'legacy' | 'omitted' | 'relation';
export type Release = 'F3' | 'F4' | 'F8' | 'FPU' | 'after FPU' | 'undecided';

export interface FieldEntry {
  treatment: FieldTreatment;
  /** The Gus field, or what happens, in a few words. */
  to: string;
  /** A relation's target table in Mep (for resolving to the Gus record). */
  target?: string;
  /** A legacy field of a mapped table: the step planned to map it; absent for permanent legacy. */
  release?: Release;
}

export interface TableEntry {
  /** Where its rows go in Gus. */
  to: string;
  /** Mapped now, or kept whole as legacy until `release`. */
  kind: 'mapped' | 'legacy';
  /** Kept-whole tables: when they're planned to be mapped; null for permanent legacy. */
  release: Release | null;
  /** Row-level rule, in a few words. */
  rows: string;
  fields: Record<string, FieldEntry>;
}

const m = (to: string): FieldEntry => ({ treatment: 'mapped', to });
const u = (to: string): FieldEntry => ({ treatment: 'uncertain', to });
const l = (to: string, release?: Release): FieldEntry => ({ treatment: 'legacy', to, ...(release ? { release } : {}) });
const o = (to: string): FieldEntry => ({ treatment: 'omitted', to });
const r = (target: string, to = `resolved to the Gus record of the ${target} row`): FieldEntry => ({ treatment: 'relation', to, target });
/** A kept-whole table's plain fields. */
const kept = (...names: string[]): Record<string, FieldEntry> => Object.fromEntries(names.map((n) => [n, l('kept as Mep held it')]));
const ROW = { id: m('id (the same id)'), createdAt: m('createdAt'), updatedAt: m('updatedAt') };
const LEGACY_ROW = { id: l('sourceId; the legacy record has its own Gus id'), createdAt: l('kept'), updatedAt: l('kept') };

export const REGISTER: Record<string, TableEntry> = {
  // ─── Mapped ───────────────────────────────────────────────────────────
  kitchens: {
    to: 'kitchens',
    kind: 'mapped',
    release: null,
    rows: 'Each kitchen; Mep’s built-in “No kitchen” becomes no kitchen (null)',
    fields: { ...ROW, name: m('name'), archived: m('archived'), sheetName: l('the kitchen’s word for its sheet; kept until sheets arrive (FPU)', 'FPU'), builtIn: o('the built-in “No kitchen” is null in Gus, not a record'), usualSectionId: l('kept until sections arrive (FPU)', 'FPU') },
  },
  listValues: {
    to: 'listValues',
    kind: 'mapped',
    release: null,
    rows: 'Each value; the list `component-types` is called `preparation-types`',
    fields: { ...ROW, list: m('list (component-types → preparation-types)'), kitchenId: m('kitchenId (“No kitchen” → null)'), value: m('value'), order: m('order'), hidden: m('hidden'), mergedIntoId: l('kept for history: Mep had already moved every reference to the merged value') },
  },
  ingredients: {
    to: 'ingredients',
    kind: 'mapped',
    release: null,
    rows: 'Each ingredient; names holding an amount are suggested corrections, never renamed',
    fields: { ...ROW, name: m('name'), aliases: m('aliases'), kind: m('kind'), allergens: m('allergens (null stays “not recorded”)'), density: m('density'), unitWeights: m('unitWeights'), yieldLossPercent: m('yieldLossPercent') },
  },
  products: {
    to: 'products',
    kind: 'mapped',
    release: null,
    rows: 'Each product; always workplace; its label photo is always workplace',
    fields: { ...ROW, ingredientId: m('ingredientId'), kitchenId: m('kitchenId'), supplierId: m('supplierId'), brand: m('brand'), pack: m('pack'), contains: m('contains'), mayContain: m('mayContain'), labelPhotoId: m('labelPhotoId (the media record, linked)'), checkedOn: m('checkedOn'), price: m('price (kept, not shown)'), priceDate: m('priceDate') },
  },
  suppliers: {
    to: 'suppliers',
    kind: 'mapped',
    release: null,
    rows: 'Each supplier; always workplace',
    fields: { ...ROW, kitchenId: m('kitchenId'), name: m('name'), contact: m('contact'), cutOff: m('cutOff'), minimumOrder: m('minimumOrder'), deliveryDays: m('deliveryDays') },
  },
  media: {
    to: 'mediaRecords + content store',
    kind: 'mapped',
    release: null,
    rows: 'Every row its own media record; bytes stored once by SHA-256 and verified; Mep’s stored copies, not originals',
    fields: { ...ROW, type: m('type'), workplace: m('restriction (effective, never looser: own mark, notes, plating, label and sheet photos)'), file: u('bytes, by hash and size (Mep shrank photos when saving them)') },
  },
  components: {
    to: 'preparations',
    kind: 'mapped',
    release: null,
    rows: 'Each component',
    fields: { ...ROW, name: m('name'), typeId: m('typeId'), tagIds: m('tagIds'), aliases: m('aliases') },
  },
  variations: {
    to: 'formulations (+ a source)',
    kind: 'mapped',
    release: null,
    rows: 'Each variation (§4.2)',
    fields: {
      ...ROW,
      workplace: m('restriction (never inferred from source)'),
      componentId: m('preparationId'),
      source: u('legacy.sourceCategory; “mine” → personalPractice true, else not recorded'),
      sourceDetail: u('a Source of its own (kind unknown) and attributionText, verbatim'),
      kitchenId: m('kitchenId'),
      forkedFromId: u('derivedFrom (copy; revision at fork time unknown)'),
      status: u('legacy.readiness; suitability worked out by Gus'),
      baseYield: u('the adopted revision’s yield, marked as recorded for the recipe, not the version'),
      note: m('note'),
      suggestedToChef: l('a legacy record linked to the formulation (no Gus equivalent)'),
      currentVersionId: u('adoptedRevisionId, for continuity (changeKind import, adoptedBy null)'),
    },
  },
  versions: {
    to: 'formulationRevisions',
    kind: 'mapped',
    release: null,
    rows: 'Each version, in recorded ancestry; a version of no variation is kept as legacy (orphan)',
    fields: { ...ROW, variationId: m('formulationId'), parentId: m('parentRevisionId'), changeNote: m('changeNote') },
  },
  lines: {
    to: 'ingredient lines in a revision',
    kind: 'mapped',
    release: null,
    rows: 'Each line, an element of its version’s revision; element ids kept only where continuity is certain',
    fields: { ...ROW, versionId: m('the revision it belongs to'), ingredientId: m('target (ingredient)'), componentId: m('target (live preparation)'), productId: m('target.productId'), quantity: u('quantity (exact; text derived from Mep’s display)'), unit: u('quantity unit'), prepNote: m('state'), order: m('position in the group') },
  },
  steps: {
    to: 'method steps in a revision',
    kind: 'mapped',
    release: null,
    rows: 'Each step, an element of its version’s revision; same id only for identical text',
    fields: { ...ROW, versionId: m('the revision it belongs to'), order: m('position'), text: m('text'), parts: m('parts (component references → preparation references)'), confirmed: m('confirmed') },
  },
  dishes: {
    to: 'dishes',
    kind: 'mapped',
    release: null,
    rows: 'Each dish',
    fields: { ...ROW, workplace: m('restriction'), name: m('name'), kitchenId: m('kitchenId (“No kitchen” → null)'), description: m('description'), platingPhotoId: m('platingPhotoId (the media record, linked)'), platingSpec: m('platingSpec'), tagIds: m('tagIds') },
  },
  dishComponents: {
    to: 'dishLines',
    kind: 'mapped',
    release: null,
    rows: 'Each dish line; the five dish-line rules checked',
    fields: { ...ROW, dishId: m('dishId'), componentId: m('target (preparation)'), ingredientId: m('target (ingredient)'), productId: m('target.productId'), quantityPerPortion: u('quantityPerPortion (text derived)'), prepNote: m('state'), inPrep: m('inPrep'), order: m('order') },
  },
  menus: {
    to: 'menus',
    kind: 'mapped',
    release: null,
    rows: 'Each menu (F2-Q1)',
    fields: { ...ROW, workplace: m('restriction'), kitchenId: m('kitchenId (“No kitchen” → null)'), name: m('name'), typeId: m('typeId'), status: m('status'), starts: m('starts'), ends: m('ends'), copiedFromId: m('copiedFromId'), days: m('days'), serviceIds: m('serviceIds (services are legacy until FPU; the ids resolve through the import map)') },
  },
  menuDishes: {
    to: 'menuDishes',
    kind: 'mapped',
    release: null,
    rows: 'Each dish on a menu; restriction is the menu’s',
    fields: { ...ROW, menuId: m('menuId'), dishId: m('dishId'), courseId: m('courseId'), order: m('order'), price: m('price (kept, not shown; D152)'), targetGpPercent: m('targetGpPercent (kept, not shown)') },
  },
  menuSectionAssignments: {
    to: 'menuSectionAssignments',
    kind: 'mapped',
    release: null,
    rows: 'Each assignment, by dish line; one Mep’s v10 upgrade couldn’t match to a line (dishLineId null) is kept as legacy (orphan), linked to its menu dish',
    fields: {
      ...ROW,
      menuDishId: m('menuDishId'),
      dishLineId: m('dishLineId'),
      componentId: o('a copy of the dish line’s component (Mep v10); the line is the reference'),
      ingredientId: o('a copy of the dish line’s ingredient (Mep v10); the line is the reference'),
      sectionId: m('sectionId (sections are legacy until FPU; the id resolves through the import map)'),
    },
  },

  // ─── Kept whole as legacy, until a named step (F2-Q3) ─────────────────
  notes: {
    to: 'legacy: captures (inbox, kitchen) in F3; journal entries (attempt, journal) in F8',
    kind: 'legacy',
    release: 'F3',
    rows: 'Each note; `inbox` and `kitchen` planned for F3, `attempt` and `journal` for F8 (per row)',
    fields: { ...LEGACY_ROW, ...kept('kind', 'journal', 'body', 'workplace'), mediaIds: r('media'), kitchenId: r('kitchens'), sectionId: r('sections'), links: l('kept; each link resolved to its Gus record (variation → formulation)') },
  },
  techniques: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each technique', fields: { ...LEGACY_ROW, ...kept('name', 'aliases', 'notes', 'mistakes'), categoryId: r('listValues'), mediaIds: r('media') } },
  techniqueVariants: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each variant', fields: { ...LEGACY_ROW, ...kept('context', 'notes'), techniqueId: r('techniques') } },
  techniqueKitchenNotes: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each note; always workplace', fields: { ...LEGACY_ROW, ...kept('notes'), techniqueId: r('techniques'), kitchenId: r('kitchens') } },
  methodTemplates: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each template', fields: { ...LEGACY_ROW, ...kept('steps'), techniqueId: r('techniques') } },
  sections: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each section', fields: { ...LEGACY_ROW, ...kept('name', 'order', 'hidden'), kitchenId: r('kitchens'), mergedIntoId: r('sections') } },
  sectionItems: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each item on a section’s list', fields: { ...LEGACY_ROW, ...kept('par', 'shelfPosition', 'order'), sectionId: r('sections'), componentId: r('components'), ingredientId: r('ingredients') } },
  checklists: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each checklist', fields: { ...LEGACY_ROW, ...kept('kind', 'items'), sectionId: r('sections') } },
  checklistRuns: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each day’s ticks', fields: { ...LEGACY_ROW, ...kept('date', 'ticked'), checklistId: r('checklists') } },
  services: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each service', fields: { ...LEGACY_ROW, ...kept('name', 'order', 'hidden', 'iWorkThis', 'windows'), kitchenId: r('kitchens'), mergedIntoId: r('services') } },
  shiftPatterns: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each pattern', fields: { ...LEGACY_ROW, ...kept('start', 'end', 'days'), kitchenId: r('kitchens') } },
  events: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each event', fields: { ...LEGACY_ROW, ...kept('date', 'name', 'covers', 'notes'), kitchenId: r('kitchens'), replacesServiceId: r('services'), menuId: r('menus') } },
  eventServices: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each service time of an event', fields: { ...LEGACY_ROW, ...kept('name', 'start', 'end'), eventId: r('events') } },
  equipment: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each piece of equipment', fields: { ...LEGACY_ROW, ...kept('name'), kitchenId: r('kitchens'), typeId: r('listValues') } },
  houseRules: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each rule', fields: { ...LEGACY_ROW, ...kept('kind', 'value'), kitchenId: r('kitchens'), componentId: r('components'), componentTypeId: r('listValues') } },
  sheets: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each sheet, historical; always workplace', fields: { ...LEGACY_ROW, ...kept('date', 'covers', 'writtenAt'), kitchenId: r('kitchens'), sectionIds: r('sections'), photoId: r('media') } },
  sheetItems: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each task, historical; always workplace', fields: { ...LEGACY_ROW, ...kept('text', 'quantity', 'topUpTo', 'done', 'order', 'source'), sheetId: r('sheets'), componentId: r('components'), sectionItemId: r('sectionItems'), serviceId: r('services') } },
  timings: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each timing, preparation level', fields: { ...LEGACY_ROW, ...kept('stepKey', 'quantity', 'minutes', 'interrupted', 'inServiceWindow'), equipmentId: r('equipment'), kitchenId: r('kitchens') } },
  partRuns: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each run, historical (never restarted)', fields: { ...LEGACY_ROW, ...kept('date', 'jobId', 'partKey', 'stepKey', 'mode', 'quantity', 'startedAt', 'doneAt', 'interrupted', 'inServiceWindow'), kitchenId: r('kitchens'), equipmentTypeId: r('listValues') } },
  batches: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each batch, without a snapshot', fields: { ...LEGACY_ROW, ...kept('madeAt', 'useBy'), componentId: r('components'), kitchenId: r('kitchens') } },
  stockCounts: { to: 'legacy', kind: 'legacy', release: 'FPU', rows: 'Each dated count', fields: { ...LEGACY_ROW, ...kept('date', 'counts'), sectionId: r('sections') } },
  orderDrafts: { to: 'legacy', kind: 'legacy', release: 'after FPU', rows: 'Each draft, historical', fields: { ...LEGACY_ROW, ...kept('date', 'lines'), supplierId: r('suppliers') } },
  wasteEntries: { to: 'legacy', kind: 'legacy', release: 'after FPU', rows: 'Each entry', fields: { ...LEGACY_ROW, ...kept('text', 'quantity', 'cost', 'date'), kitchenId: r('kitchens'), sectionId: r('sections'), componentId: r('components'), ingredientId: r('ingredients'), reasonId: r('listValues') } },
  weeklyGoals: { to: 'legacy', kind: 'legacy', release: 'after FPU', rows: 'Each goal', fields: { ...LEGACY_ROW, ...kept('week', 'text', 'reflection', 'suggestedFrom') } },
  collections: { to: 'legacy', kind: 'legacy', release: 'undecided', rows: 'Each collection, until its relationship with knowledge organisation is settled', fields: { ...LEGACY_ROW, ...kept('name', 'members') } },
  wordListEntries: { to: 'legacy', kind: 'legacy', release: 'F4', rows: 'Each word (F2_PLAN: chef words for the step reader)', fields: { ...LEGACY_ROW, ...kept('word', 'mode'), equipmentTypeId: r('listValues') } },

  // ─── Settings: by key (SETTINGS below) ────────────────────────────────
  settings: { to: 'by key (below)', kind: 'mapped', release: null, rows: 'Each key by its own rule', fields: { key: m('the key’s rule (below)'), value: m('per key') } },
};

export interface SettingEntry {
  /** The key, or a pattern ending in `.*` for keys made from an id. */
  key: string;
  treatment: 'mapped' | 'legacy' | 'omitted';
  to: string;
  release: Release | null;
}

/** Every key Mep v14 kept in its settings table. Anything else is kept as legacy (unexpected). */
export const SETTINGS: SettingEntry[] = [
  { key: 'place', treatment: 'mapped', to: 'this device’s current kitchen', release: null },
  { key: 'workplace.review', treatment: 'mapped', to: 'restriction review flags on the formulations listed; the setting kept as legacy', release: null },
  { key: 'workplace.unconfirmed', treatment: 'mapped', to: 'restriction review flags on the formulations listed; the setting kept as legacy', release: null },
  { key: 'backup', treatment: 'legacy', to: 'kept until Gus has backup reminders', release: 'undecided' },
  { key: 'scale.*', treatment: 'legacy', to: 'working-quantity choice per preparation; kept until working quantities (FPU)', release: 'FPU' },
  { key: 'portions.*', treatment: 'legacy', to: 'portions per dish; kept until working quantities (FPU)', release: 'FPU' },
  { key: 'sectionList.*', treatment: 'legacy', to: 'the last section list used per kitchen; kept until sections (FPU)', release: 'FPU' },
  { key: 'label.initials', treatment: 'legacy', to: 'the chef’s initials for labels; kept until labels (FPU)', release: 'FPU' },
  { key: 'tidy.kept', treatment: 'legacy', to: 'components the chef kept in Mep’s tidy list; kept for history', release: null },
  { key: 'hints.seen', treatment: 'omitted', to: 'Mep interface state', release: null },
  { key: 'library.recent', treatment: 'omitted', to: 'Mep interface state', release: null },
  { key: 'storage.persistence', treatment: 'omitted', to: 'Mep browser storage state', release: null },
  { key: 'storage.marker', treatment: 'omitted', to: 'Mep browser storage state', release: null },
  { key: 'firstRun.completedAt', treatment: 'omitted', to: 'Mep first-run state', release: null },
  { key: 'equipment-bench-added', treatment: 'omitted', to: 'Mep’s own seeding marker', release: null },
  { key: 'techniques-seeded', treatment: 'omitted', to: 'Mep’s own seeding marker', release: null },
];

/** The register entry for a settings key, if Mep v14 knew it. */
export function settingEntry(key: string): SettingEntry | undefined {
  return SETTINGS.find((s) => (s.key.endsWith('.*') ? key.startsWith(s.key.slice(0, -1)) : s.key === key));
}

/** A note's planned release, by kind (F2-Q3): attempts and journal entries in F8, every other note in F3. */
export const NOTE_RELEASE: { byKind: Partial<Record<string, Release>>; otherwise: Release } = { byKind: { attempt: 'F8', journal: 'F8' }, otherwise: 'F3' };

export function noteRelease(kind: unknown): Release {
  return (typeof kind === 'string' ? NOTE_RELEASE.byKind[kind] : undefined) ?? NOTE_RELEASE.otherwise;
}

/** Where a Mep row's Gus record is, for resolving references: mapped tables keep their ids. */
export const MAPPED_KIND: Record<string, string> = {
  kitchens: 'kitchens',
  listValues: 'listValues',
  ingredients: 'ingredients',
  products: 'products',
  suppliers: 'suppliers',
  media: 'mediaRecords',
  components: 'preparations',
  variations: 'formulations',
  versions: 'formulationRevisions',
  dishes: 'dishes',
  dishComponents: 'dishLines',
  menus: 'menus',
  menuDishes: 'menuDishes',
  menuSectionAssignments: 'menuSectionAssignments',
};

/** Fields of a mapped table the mapping places in Gus (mapped, uncertain or omitted); the rest are kept as legacy. */
export function placedFields(table: string): Set<string> {
  const entry = REGISTER[table];
  return new Set(Object.entries(entry?.fields ?? {}).filter(([, f]) => f.treatment !== 'legacy').map(([name]) => name));
}

/** GUS_MIGRATION.md §7.1, generated from the register (a test keeps the document in step). */
export function registerMarkdown(): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const tables = Object.entries(REGISTER);
  const mapped = tables.filter(([, t]) => t.kind === 'mapped');
  const legacy = tables.filter(([, t]) => t.kind === 'legacy');
  const lines: string[] = [];
  lines.push('<!-- Generated from src/data/mepImport/register.ts by register.test.ts (GUS_WRITE_REGISTER=1). Edit the register, not this section. -->', '');
  lines.push(`Mep v14 has ${tables.length} tables: ${mapped.length} mapped (settings by key), ${legacy.length} kept whole as legacy until a named step. Every field of each has one treatment; a test fails if a fixture holds a table, field or settings key not listed here.`, '');
  lines.push('Treatments: **mapped**; **uncertain** (mapped with its limits recorded); **legacy** (kept as Mep held it, linked to the Gus record); **relation** (a reference in a table kept whole: kept, and resolved to the Gus record where the target was mapped); **omitted** (with the reason).', '');
  lines.push('Planned: the step planned to map it; **undecided** (where it belongs is still to be decided); **permanent** (a decision recorded here to keep it only as Mep held it). Anything this register doesn’t name (a table, a field or a settings key) is kept whole as **unclassified**: Gus didn’t expect it, and nothing is decided about it until it is reviewed. Unclassified material is never treated as permanent.', '');
  lines.push('#### Tables', '', '| Mep table | Gus | Kind | Planned | Rows |', '| --- | --- | --- | --- | --- |');
  for (const [name, t] of tables) lines.push(`| \`${name}\` | ${cell(t.to)} | ${t.kind === 'mapped' ? 'mapped' : 'legacy'} | ${t.kind === 'legacy' ? (t.release ?? 'permanent') : '—'} | ${cell(t.rows)} |`);
  lines.push('', '#### Fields', '');
  for (const [name, t] of tables) {
    if (name === 'settings') continue;
    lines.push(`**\`${name}\`**`, '', '| Field | Treatment | Gus |', '| --- | --- | --- |');
    for (const [field, f] of Object.entries(t.fields)) lines.push(`| \`${field}\` | ${f.treatment} | ${cell(f.to)} |`);
    lines.push('');
  }
  lines.push('#### Settings keys', '', '| Key | Treatment | Gus | Planned |', '| --- | --- | --- | --- |');
  for (const s of SETTINGS) lines.push(`| \`${s.key}\` | ${s.treatment} | ${cell(s.to)} | ${s.treatment === 'legacy' ? (s.release ?? 'permanent') : '—'} |`);
  lines.push('| anything else | legacy | kept whole as an unexpected setting | unclassified |', '');
  return lines.join('\n');
}
