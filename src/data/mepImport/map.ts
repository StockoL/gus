/**
 * Mep v14 rows → Gus records (GUS_MIGRATION §4–§7). Pure and deterministic:
 * the same backup always gives the same records, ids and relationships.
 *
 * S1 maps the culinary core properly: kitchens, list values, components →
 * preparations, variations → formulations, versions → revisions (ordered by
 * ancestry; lines and steps embedded, with conservative element identity),
 * ingredients, products, suppliers, dishes, dish lines and media. Everything
 * else is kept as TEMPORARY legacy, named in the report, until the slice that
 * builds its feature. Nothing is invented: unknown stays unknown, not-recorded
 * stays not recorded, and restrictions never loosen.
 *
 * Bounded (F2 W2, D165 obligation 2): `mapMep` reads one table at a time from
 * a MepSource, in batches, and hands its output to a MappingSink in batches.
 * Relationships are resolved through compact maps of ids (and the few fields
 * a rule needs), never by holding earlier tables' rows. Each output's
 * restriction is checked against its Mep row's as it's made (GUS_MIGRATION §6).
 * `mapMepV14` runs it over the reference reader's result and collects
 * everything, for tests.
 */

import { measurementOf } from '../../domain/quantity/read';
import { formatQuantity } from '../../domain/units/units';
import { fromMepMark, strictest, type Restriction } from '../../domain/restriction/restriction';
import { isOperational, resolveInForce } from '../../domain/formulations/inForce';
import type * as C from '../../domain/culinary/types';
import type { Quantity } from '../../domain/quantity/types';
import { importedId } from './uuidv5';
import { canonicalJson, MEP_V14_TABLES, type MepBackup, type MepRow } from './legacy/readMepExport';
import { isAtLeastAsStrict } from '../../domain/restriction/restriction';
import { memorySource, type MepSource } from './source';
import type { RestrictionCheck } from './restrictions';

const NO_KITCHEN = 'none';
const realKitchen = (id: unknown): string | null => (typeof id === 'string' && id && id !== NO_KITCHEN ? id : null);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const timestamps = (row: MepRow) => ({ createdAt: str(row.createdAt) || undefined, updatedAt: str(row.updatedAt) || str(row.createdAt) || undefined });

/** Tables S1 maps; every other Mep table is kept as temporary legacy. */
export const MAPPED_IN_S1 = ['kitchens', 'listValues', 'components', 'variations', 'versions', 'lines', 'steps', 'ingredients', 'products', 'suppliers', 'dishes', 'dishComponents', 'media'] as const;

/** Settings that are Mep interface or device state: intentionally omitted (§4.7). */
const OMITTED_SETTINGS = ['hints.seen', 'library.recent', 'storage.persistence', 'storage.marker'];

export type Stampable = { id: string; aggregateId?: string; createdAt?: string; updatedAt?: string };
export type GusRow<T> = T & Stampable;

export interface ImportedMedia {
  id: string;
  hash: string;
  type: string;
  size: number;
  restriction: Restriction;
  inherentlyWorkplace: boolean;
}

export interface LegacyRow extends Stampable {
  sourceTable: string;
  sourceId: string | null;
  reason: 'unexpected-table' | 'unmapped-field' | 'orphan' | 'superseded-setting' | 'no-equivalent';
  temporary: boolean;
  data: unknown;
  related: { kind: string; id: string } | null;
  restriction: Restriction;
  state: 'unreviewed';
  resolution: string;
}

export interface ImportMapRow extends Stampable {
  mepTable: string;
  mepId: string;
  gusKind: string;
  gusId: string;
  element: { revisionId: string; elementId: string } | null;
}

export type Category = 'fully-mapped' | 'mapped-with-uncertainty' | 'legacy' | 'temporary-legacy' | 'omitted';

export interface MappingResult {
  records: {
    kitchens: GusRow<C.Kitchen>[];
    listValues: GusRow<C.ListValue>[];
    preparations: GusRow<C.Preparation>[];
    formulations: GusRow<C.Formulation>[];
    formulationRevisions: GusRow<C.FormulationRevision>[];
    formulationChoiceSuggestions: GusRow<C.FormulationChoiceSuggestion>[];
    ingredients: GusRow<C.Ingredient>[];
    products: GusRow<C.Product>[];
    suppliers: GusRow<C.Supplier>[];
    dishes: GusRow<C.Dish>[];
    dishLines: GusRow<C.DishLine>[];
    sources: GusRow<{ kind: 'unknown'; title: string; restriction: Restriction; note: string }>[];
  };
  media: ImportedMedia[];
  legacy: LegacyRow[];
  importMap: ImportMapRow[];
  /** Per Mep table: how many rows fell into each category (§7). */
  accounting: Record<string, Partial<Record<Category, number>>>;
  /** The kitchen Mep was set to (`place`), as a device preference to offer. */
  place: string | null;
  review: {
    /** Preparations with several formulations and no resolution in a kitchen: a suggestion was stored. */
    choicesToReview: { preparationId: string; kitchenId: string; suggestionId: string }[];
    restrictionFlags: { formulationId: string; flag: string }[];
    readinessDifferences: { formulationId: string; readiness: string }[];
    suggestedCorrections: { ingredientId: string; name: string; why: string }[];
    possibleDuplicateSources: { title: string; sourceIds: string[] }[];
    historicalUncertainty: string[];
    informational: string[];
  };
}

/** Mep's display form of a quantity, kept as derived text (§5). */
function mepQuantity(amount: unknown, unit: unknown): Quantity {
  if (typeof amount !== 'number') return { text: '', textOrigin: 'derived', value: { kind: 'unknown' }, measurement: null, container: null, remainder: '' };
  const u = str(unit, 'each');
  return { text: formatQuantity(amount, u), textOrigin: 'derived', value: { kind: 'exact', amount, unit: u }, measurement: measurementOf(u), container: null, remainder: '' };
}

/** Mep step parts with component references renamed to preparation references (same ids). */
function stepParts(parts: unknown): C.StepPart[] {
  if (!Array.isArray(parts)) return [];
  return parts.map((part: Record<string, unknown>) => {
    const { dependsOnComponentIds, templateComponentId, ...rest } = part;
    return { ...rest, text: str(part.text), dependsOnPreparationIds: Array.isArray(dependsOnComponentIds) ? dependsOnComponentIds : [], templatePreparationId: templateComponentId ?? null } as C.StepPart;
  });
}

/** Versions in ancestry order: parents before children; date only breaks ties between siblings and roots. */
function ancestryOrder(versions: MepRow[]): MepRow[] {
  const byParent = new Map<string | null, MepRow[]>();
  const ids = new Set(versions.map((v) => String(v.id)));
  for (const v of versions) {
    const parent = typeof v.parentId === 'string' && ids.has(v.parentId) ? v.parentId : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), v]);
  }
  const ordered: MepRow[] = [];
  const queue = [...(byParent.get(null) ?? [])].sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt)));
  while (queue.length) {
    const next = queue.shift()!;
    ordered.push(next);
    queue.push(...[...(byParent.get(String(next.id)) ?? [])].sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt))));
  }
  return ordered;
}

const normalise = (text: string) => text.replace(/\s+/g, ' ').trim();
const lineKey = (l: MepRow) => `${str(l.ingredientId) || `c:${str(l.componentId)}`}`;


/** Where the mapping's output goes, a batch at a time. */
export interface MappingSink {
  records(table: keyof MappingResult['records'], rows: Stampable[]): Promise<void>;
  legacy(rows: LegacyRow[]): Promise<void>;
  importMap(rows: ImportMapRow[]): Promise<void>;
}

/** What the mapping knows when it's done: everything except the records themselves. */
export interface MappingSummary {
  media: ImportedMedia[];
  accounting: MappingResult['accounting'];
  place: string | null;
  review: MappingResult['review'];
  /** Records made, by table (legacyRecords, importMap and mediaRecords included). */
  created: Record<string, number>;
  /** Temporary legacy rows by Mep table. */
  temporaryLegacy: Record<string, number>;
  /** Each output's restriction against its Mep row's, checked as it was made (§6). */
  restrictions: RestrictionCheck;
}

const BATCH = 500;

/** The reference mapping: the whole result collected in memory (tests, fixtures). */
export async function mapMepV14(backup: MepBackup): Promise<MappingResult & { summary: MappingSummary }> {
  const records: MappingResult['records'] = { kitchens: [], listValues: [], preparations: [], formulations: [], formulationRevisions: [], formulationChoiceSuggestions: [], ingredients: [], products: [], suppliers: [], dishes: [], dishLines: [], sources: [] };
  const legacy: LegacyRow[] = [];
  const importMap: ImportMapRow[] = [];
  const summary = await mapMep(memorySource(backup), {
    records: async (table, rows) => void (records[table] as Stampable[]).push(...rows),
    legacy: async (rows) => void legacy.push(...rows),
    importMap: async (rows) => void importMap.push(...rows),
  });
  return { records, media: summary.media, legacy, importMap, accounting: summary.accounting, place: summary.place, review: summary.review, summary };
}

export async function mapMep(source: MepSource, sink: MappingSink): Promise<MappingSummary> {
  const accounting: MappingResult['accounting'] = {};
  const created: Record<string, number> = {};
  const temporaryLegacy: Record<string, number> = {};
  const restrictions: RestrictionCheck = { looser: [], tightened: [] };
  const compare = (what: string, mep: Restriction, gus: Restriction) => {
    if (!isAtLeastAsStrict(gus, mep)) restrictions.looser.push({ what, mep, gus });
    else if (gus !== mep) restrictions.tightened.push({ what, mep, gus });
  };
  const count = (table: string, category: Category, n = 1) => {
    const entry = (accounting[table] ??= {});
    entry[category] = (entry[category] ?? 0) + n;
  };
  const review: MappingResult['review'] = { choicesToReview: [], restrictionFlags: [], readinessDifferences: [], suggestedCorrections: [], possibleDuplicateSources: [], historicalUncertainty: [], informational: [] };

  // Output, buffered per table and flushed in batches.
  const out = new Map<string, Stampable[]>();
  let legacyOut: LegacyRow[] = [];
  let mapOut: ImportMapRow[] = [];
  const flushTable = async (table: string) => {
    const rows = out.get(table);
    if (!rows?.length) return;
    out.set(table, []);
    await sink.records(table as keyof MappingResult['records'], rows);
  };
  const emit = async (table: keyof MappingResult['records'], row: Stampable) => {
    const rows = out.get(table) ?? [];
    rows.push(row);
    out.set(table, rows);
    created[table] = (created[table] ?? 0) + 1;
    if (rows.length >= BATCH) await flushTable(table);
  };
  const flushLegacy = async () => {
    if (!legacyOut.length) return;
    const rows = legacyOut;
    legacyOut = [];
    await sink.legacy(rows);
  };
  const flushMap = async () => {
    if (!mapOut.length) return;
    const rows = mapOut;
    mapOut = [];
    await sink.importMap(rows);
  };
  const keep = async (row: LegacyRow) => {
    legacyOut.push(row);
    created.legacyRecords = (created.legacyRecords ?? 0) + 1;
    if (row.temporary) temporaryLegacy[row.sourceTable] = (temporaryLegacy[row.sourceTable] ?? 0) + 1;
    // A legacy record carrying a Mep mark of its own is never looser than it (§6).
    const data = row.data as Record<string, unknown> | null;
    if (data && typeof data === 'object' && 'workplace' in data) compare(`legacy ${row.sourceTable} ${row.sourceId}`, fromMepMark(data.workplace as boolean | null), row.restriction);
    if (legacyOut.length >= BATCH) await flushLegacy();
  };
  const mapEntry = async (mepTable: string, mepId: string, gusKind: string, gusId: string, element: ImportMapRow['element'] = null) => {
    mapOut.push({ id: importedId(`map:${mepTable}`, element ? `${mepId}@${element.revisionId}` : mepId), mepTable, mepId, gusKind, gusId, element });
    created.importMap = (created.importMap ?? 0) + 1;
    if (mapOut.length >= BATCH) await flushMap();
  };
  const each = async (table: string, fn: (row: MepRow) => Promise<void>) => {
    for await (const rows of source.batches(table, BATCH)) for (const row of rows) await fn(row);
  };

  // ─── Kitchens and list values ──────────────────────────────────────────
  const kitchenIds: string[] = [];
  let builtIn = 0;
  await each('kitchens', async (k) => {
    if (k.id === NO_KITCHEN || k.builtIn) {
      builtIn++;
      return;
    }
    count('kitchens', 'fully-mapped');
    await mapEntry('kitchens', String(k.id), 'kitchens', String(k.id));
    kitchenIds.push(String(k.id));
    await emit('kitchens', { id: String(k.id), name: str(k.name), archived: Boolean(k.archived), ...timestamps(k) } as Stampable);
  });
  if (builtIn) {
    count('kitchens', 'fully-mapped', builtIn);
    review.informational.push('Mep’s built-in “No kitchen” is “no kitchen” (null) in Gus.');
  }
  await each('listValues', async (v) => {
    count('listValues', 'fully-mapped');
    await mapEntry('listValues', String(v.id), 'listValues', String(v.id));
    await emit('listValues', { id: String(v.id), list: str(v.list) === 'component-types' ? 'preparation-types' : str(v.list), kitchenId: realKitchen(v.kitchenId), value: str(v.value), order: Number(v.order ?? 0), hidden: Boolean(v.hidden), ...timestamps(v) } as Stampable);
  });

  // ─── Ingredients, products, suppliers ─────────────────────────────────
  await each('ingredients', async (i) => {
    count('ingredients', 'fully-mapped');
    await mapEntry('ingredients', String(i.id), 'ingredients', String(i.id));
    const name = str(i.name);
    if (/\b(to taste|enough to cover|as required|for dusting|to finish)\b/i.test(name)) review.suggestedCorrections.push({ ingredientId: String(i.id), name, why: 'The name holds an amount; Gus reads that as a quantity. Correcting it would be a correction revision of the formulations that use it.' });
    await emit('ingredients', {
      id: String(i.id),
      name,
      aliases: Array.isArray(i.aliases) ? (i.aliases as string[]) : [],
      kind: i.kind === 'bought-in' ? ('bought-in' as const) : ('basic' as const),
      allergens: Array.isArray(i.allergens) ? (i.allergens as C.Ingredient['allergens']) : null,
      density: typeof i.density === 'number' ? i.density : null,
      unitWeights: (i.unitWeights ?? {}) as C.Ingredient['unitWeights'],
      yieldLossPercent: typeof i.yieldLossPercent === 'number' ? i.yieldLossPercent : null,
      ...timestamps(i),
    } as Stampable);
  });
  // Photos that are always workplace: product labels and sheet photos (§4.5), by id.
  const inherent = new Set<string>();
  await each('products', async (p) => {
    count('products', 'fully-mapped');
    await mapEntry('products', String(p.id), 'products', String(p.id));
    const pack = p.pack as { amount: number; unit: string } | null;
    if (p.labelPhotoId) inherent.add(String(p.labelPhotoId));
    await emit('products', {
      id: String(p.id),
      ingredientId: String(p.ingredientId),
      kitchenId: realKitchen(p.kitchenId),
      supplierId: (p.supplierId as string | null) ?? null,
      brand: str(p.brand),
      pack: pack ? { amount: pack.amount, unit: pack.unit } : null,
      contains: (p.contains ?? []) as C.Product['contains'],
      mayContain: (p.mayContain ?? []) as C.Product['mayContain'],
      labelPhotoId: (p.labelPhotoId as string | null) ?? null,
      checkedOn: (p.checkedOn as string | null) ?? null,
      price: typeof p.price === 'number' ? p.price : null,
      priceDate: (p.priceDate as string | null) ?? null,
      ...timestamps(p),
    } as Stampable);
  });
  await each('suppliers', async (s) => {
    count('suppliers', 'fully-mapped');
    await mapEntry('suppliers', String(s.id), 'suppliers', String(s.id));
    await emit('suppliers', { id: String(s.id), kitchenId: realKitchen(s.kitchenId), name: str(s.name), contact: str(s.contact), cutOff: (s.cutOff as string | null) ?? null, minimumOrder: typeof s.minimumOrder === 'number' ? s.minimumOrder : null, deliveryDays: (s.deliveryDays ?? []) as number[], ...timestamps(s) } as Stampable);
  });
  await each('sheets', async (s) => {
    if (s.photoId) inherent.add(String(s.photoId));
  });

  // ─── Media: every row its own record (§4.5) ───────────────────────────
  const media: ImportedMedia[] = [];
  for (const m of source.media) {
    const isInherent = inherent.has(m.id);
    count('media', 'mapped-with-uncertainty');
    await mapEntry('media', m.id, 'mediaRecords', m.id);
    media.push({ id: m.id, hash: m.hash, type: m.type, size: m.size, restriction: isInherent ? 'workplace' : fromMepMark(m.workplace), inherentlyWorkplace: isInherent });
  }
  created.mediaRecords = media.length;
  if (media.length) review.historicalUncertainty.push(`${media.length} photos and recordings are Mep’s stored copies (Mep shrank photos when saving them), not full-resolution originals.`);

  // ─── Components → preparations ────────────────────────────────────────
  const preparationIds: string[] = [];
  await each('components', async (c) => {
    count('components', 'fully-mapped');
    await mapEntry('components', String(c.id), 'preparations', String(c.id));
    preparationIds.push(String(c.id));
    await emit('preparations', { id: String(c.id), name: str(c.name), aliases: (c.aliases ?? []) as string[], typeId: (c.typeId as string | null) ?? null, tagIds: (c.tagIds ?? []) as string[], archivedAt: null, ...timestamps(c) } as Stampable);
  });

  // ─── Variations → formulations; versions → revisions ──────────────────
  // Compact: the variation ids (for forks and orphaned versions), and per
  // preparation what Mep's pick and Gus's in-force rule read.
  const variationIds = new Set<string>();
  await each('variations', async (v) => void variationIds.add(String(v.id)));
  type Compact = Pick<C.Formulation, 'id' | 'preparationId' | 'kitchenId' | 'personalPractice' | 'development' | 'archivedAt' | 'adoptedRevisionId' | 'legacy'> & { deletedAt: null; source: unknown; createdAt: string };
  const byPreparation = new Map<string, Compact[]>();
  const sourceTitles = new Map<string, string[]>();
  let ideas = false;
  await each('variations', async (variation) => {
    count('variations', 'mapped-with-uncertainty');
    const vid = String(variation.id);
    await mapEntry('variations', vid, 'formulations', vid);
    const restriction = fromMepMark(variation.workplace as boolean | null);
    const sourceRefs: C.SourceRef[] = [];
    const detail = str(variation.sourceDetail);
    if (detail) {
      const sourceId = importedId('source', vid);
      // Identity and workplace status of a Mep source text are uncertain: never looser than unknown (§6).
      const sourceRow = { id: sourceId, kind: 'unknown' as const, title: detail, restriction: strictest(restriction, 'unknown'), note: 'Recorded in Mep as the recipe’s source.', ...timestamps(variation) };
      compare(`source of formulation ${vid}`, restriction, sourceRow.restriction);
      await emit('sources', sourceRow);
      sourceRefs.push({ sourceId, locator: null });
      sourceTitles.set(detail, [...(sourceTitles.get(detail) ?? []), sourceId]);
    }
    const forked = typeof variation.forkedFromId === 'string' && variationIds.has(variation.forkedFromId) ? variation.forkedFromId : null;
    const suggested = variation.suggestedToChef as { on: string; response: string | null } | null;
    if (suggested) {
      const row = legacyRow('variations', vid, 'no-equivalent', false, { suggestedToChef: suggested }, { kind: 'formulation', id: vid }, restriction);
      compare(`legacy variations for formulation ${vid}`, restriction, row.restriction);
      await keep(row);
    }
    if (variation.status === 'ready') review.readinessDifferences.push({ formulationId: vid, readiness: 'ready' });
    if (variation.source === 'idea') ideas = true;
    const formulation = {
      id: vid,
      preparationId: String(variation.componentId),
      name: '',
      restriction,
      kitchenId: realKitchen(variation.kitchenId),
      // D123: "Mine" in Mep establishes the chef's personal practice; nothing else does.
      // Not read from the workplace mark (disclosure), nor from a fork (derivation).
      personalPractice: variation.source === 'mine' ? true : null,
      sourceRefs,
      derivedFrom: forked ? { formulationId: forked, revisionId: null, relation: 'copy' as const, note: '' } : null,
      development: null,
      labelIds: [],
      note: str(variation.note),
      batchLimit: null,
      adoptedRevisionId: null as string | null,
      archivedAt: null,
      legacy: { sourceCategory: (variation.source as C.FormulationLegacy['sourceCategory']) ?? null, readiness: (variation.status as C.FormulationLegacy['readiness']) ?? null, attributionText: detail || null },
      ...timestamps(variation),
    };
    compare(`formulation ${vid}`, restriction, formulation.restriction);

    // This variation's versions, in ancestry order, each with its lines and steps (fetched together).
    const ordered = ancestryOrder(await source.group('versions', vid));
    const gusLineIds = new Map<string, Map<string, string>>(); // versionId → mep line id → gus line id
    const gusStepIds = new Map<string, Map<string, string>>();
    const baseYield = variation.baseYield as { amount: number; unit: string } | null;
    const byOrder = (a: MepRow, b: MepRow) => Number(a.order ?? 0) - Number(b.order ?? 0);
    for (const [index, version] of ordered.entries()) {
      count('versions', 'mapped-with-uncertainty');
      const versionId = String(version.id);
      const parentId = typeof version.parentId === 'string' ? version.parentId : null;
      const parentLines = parentId ? await source.group('lines', parentId) : [];
      const parentSteps = parentId ? await source.group('steps', parentId) : [];
      const lines = [...(await source.group('lines', versionId))].sort(byOrder);
      const steps = [...(await source.group('steps', versionId))].sort(byOrder);

      // Conservative element identity (§4.1): same target, quantity and prep note, target appearing once in both.
      const lineIds = new Map<string, string>();
      const once = (list: MepRow[], key: string) => list.filter((l) => lineKey(l) === key).length === 1;
      for (const l of lines) {
        const key = lineKey(l);
        const match = parentId && once(lines, key) && once(parentLines, key) ? parentLines.find((p) => lineKey(p) === key && p.quantity === l.quantity && p.unit === l.unit && str(p.prepNote) === str(l.prepNote)) : undefined;
        lineIds.set(String(l.id), match ? (gusLineIds.get(parentId!)?.get(String(match.id)) ?? String(match.id)) : String(l.id));
      }
      gusLineIds.set(versionId, lineIds);
      const stepIds = new Map<string, string>();
      const usedParentSteps = new Set<string>();
      for (const s of steps) {
        const match = parentSteps.find((p) => !usedParentSteps.has(String(p.id)) && normalise(str(p.text)) === normalise(str(s.text)));
        if (match) usedParentSteps.add(String(match.id));
        stepIds.set(String(s.id), match ? (gusStepIds.get(parentId!)?.get(String(match.id)) ?? String(match.id)) : String(s.id));
      }
      gusStepIds.set(versionId, stepIds);

      const isAdopted = variation.currentVersionId === versionId;
      const groupLines: C.FormulationRevision['content']['groups'][number]['lines'] = [];
      for (const l of lines) {
        const gusId = lineIds.get(String(l.id))!;
        await mapEntry('lines', String(l.id), 'formulationRevisions', versionId, { revisionId: versionId, elementId: gusId });
        count('lines', 'mapped-with-uncertainty');
        const target: C.LineTarget = l.ingredientId
          ? { kind: 'ingredient', ingredientId: String(l.ingredientId), productId: (l.productId as string | null) ?? null }
          : l.componentId
            ? { kind: 'preparation', preparationId: String(l.componentId), formulationId: null }
            : { kind: 'unresolved', text: '' };
        groupLines.push({ id: gusId, derivedFromLineId: null, target, quantity: mepQuantity(l.quantity, l.unit), scaling: null, state: str(l.prepNote), basis: null, sourceRefs: [], uncertainties: [] } as never);
      }
      const revisionSteps: C.FormulationRevision['content']['steps'] = [];
      for (const s of steps) {
        const gusId = stepIds.get(String(s.id))!;
        await mapEntry('steps', String(s.id), 'formulationRevisions', versionId, { revisionId: versionId, elementId: gusId });
        count('steps', 'fully-mapped');
        revisionSteps.push({ id: gusId, text: str(s.text), parts: stepParts(s.parts), confirmed: Boolean(s.confirmed), sourceRefs: [], uncertainties: [] } as never);
      }
      const revision: C.FormulationRevision & Stampable = {
        id: versionId,
        aggregateId: formulation.id,
        formulationId: formulation.id,
        number: index + 1,
        parentRevisionId: parentId && ordered.some((o) => o.id === parentId) ? parentId : null,
        changeKind: 'import',
        changeNote: str(version.changeNote),
        adoptedAt: str(version.createdAt),
        adoptedBy: null,
        yield: isAdopted && baseYield ? { quantity: mepQuantity(baseYield.amount, baseYield.unit), provenance: 'mep-variation-level', note: 'Mep recorded yield for the recipe, not per version.' } : null,
        uncertainties: isAdopted && baseYield ? [] : [{ kind: 'unknown-yield', note: isAdopted ? 'No yield was recorded in Mep.' : 'Mep recorded yield for the recipe as a whole, not for this earlier version.' }],
        content: { groups: [{ id: importedId('group', versionId), name: null, lines: groupLines }], steps: revisionSteps, doneWhen: [], storageAndUse: [] },
        createdAt: str(version.createdAt) || undefined,
        updatedAt: str(version.updatedAt) || str(version.createdAt) || undefined,
      };
      await emit('formulationRevisions', revision);
      await mapEntry('versions', versionId, 'formulationRevisions', versionId);
    }
    // Adoption is never invented (D100, D-2 and D-3). Mep's current saved version becomes the
    // adopted revision for continuity: its changeKind 'import' and adoptedBy null tell it apart
    // from an adoption made in Gus. A recipe with no versions gets no revision at all, and one
    // whose current version wasn't recorded gets none adopted: both stay readable and
    // available for development, but can't be in force until a revision is adopted.
    if (ordered.length === 0) {
      review.informational.push(`A recipe had nothing recorded in Mep: it can be read and developed, and isn’t used in a kitchen until a revision is adopted (${formulation.id}).`);
    } else {
      const current = str(variation.currentVersionId);
      if (ordered.some((o) => String(o.id) === current)) formulation.adoptedRevisionId = current;
      else review.historicalUncertainty.push(`A recipe’s current version wasn’t recorded in Mep, so none is adopted: its versions can be read, and it isn’t used in a kitchen until one is adopted (${formulation.id}).`);
    }
    await emit('formulations', formulation as Stampable);
    const compact: Compact = { id: formulation.id, preparationId: formulation.preparationId, kitchenId: formulation.kitchenId, personalPractice: formulation.personalPractice, development: null, archivedAt: null, adoptedRevisionId: formulation.adoptedRevisionId, legacy: formulation.legacy, deletedAt: null, source: variation.source, createdAt: str(variation.createdAt) };
    byPreparation.set(compact.preparationId, [...(byPreparation.get(compact.preparationId) ?? []), compact]);
  });
  if (ideas) review.informational.push('Recipes marked “idea” in Mep keep that as a legacy category; Gus doesn’t record them as experimental.');
  // Duplicate source texts are kept apart, and listed as possible duplicates (§4.2).
  for (const [title, ids] of sourceTitles) if (ids.length > 1) review.possibleDuplicateSources.push({ title, sourceIds: ids });
  // Versions whose recipe isn't in the backup: kept as legacy, never dropped.
  await each('versions', async (v) => {
    if (!variationIds.has(String(v.variationId))) await keep(legacyRow('versions', String(v.id), 'orphan', false, v, null, 'unknown'));
  });
  if (source.count('versions')) review.historicalUncertainty.push('Mep recorded yield for each recipe, not each version: only the adopted revision carries it, marked as such.');

  // ─── Dishes and dish lines ────────────────────────────────────────────
  // For media's effective restriction (§6): each plating photo's dish marks.
  const platingMarks = new Map<string, Restriction[]>();
  await each('dishes', async (d) => {
    count('dishes', 'fully-mapped');
    await mapEntry('dishes', String(d.id), 'dishes', String(d.id));
    const restriction = fromMepMark(d.workplace as boolean | null);
    const dish = { id: String(d.id), name: str(d.name), description: str(d.description), kitchenId: realKitchen(d.kitchenId), restriction, platingPhotoId: (d.platingPhotoId as string | null) ?? null, platingSpec: str(d.platingSpec), tagIds: (d.tagIds ?? []) as string[], ...timestamps(d) };
    compare(`dish ${dish.id}`, restriction, dish.restriction);
    if (dish.platingPhotoId) platingMarks.set(dish.platingPhotoId, [...(platingMarks.get(dish.platingPhotoId) ?? []), restriction]);
    await emit('dishes', dish);
  });
  await each('dishComponents', async (l) => {
    count('dishComponents', 'fully-mapped');
    await mapEntry('dishComponents', String(l.id), 'dishLines', String(l.id));
    const per = l.quantityPerPortion as { amount: number; unit: string } | null;
    const target: C.DishLine['target'] = l.componentId
      ? { kind: 'preparation', preparationId: String(l.componentId), formulationId: null }
      : { kind: 'ingredient', ingredientId: String(l.ingredientId), productId: (l.productId as string | null) ?? null };
    await emit('dishLines', { id: String(l.id), aggregateId: String(l.dishId), dishId: String(l.dishId), target, quantityPerPortion: per ? mepQuantity(per.amount, per.unit) : null, state: str(l.prepNote), inPrep: l.componentId ? null : ((l.inPrep as boolean | null) ?? null), order: Number(l.order ?? 0), ...timestamps(l) } as Stampable);
  });

  // ─── Formulation suggestions (§4.2, §9): wherever Gus can't resolve but Mep picked one ─────
  // Mep's getVariationInUse always picked something, falling back to the oldest recipe even
  // from another kitchen. Gus never assumes that (D100); Mep's pick is offered as a suggestion.
  for (const preparationId of preparationIds) {
    const own = [...(byPreparation.get(preparationId) ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (own.length === 0) continue;
    const inForceData = { formulations: own as unknown as C.Formulation[], choices: [], suggestions: [] };
    for (const kitchenId of kitchenIds) {
      if (resolveInForce(preparationId, [kitchenId], inForceData).status !== 'unresolved') continue;
      // What Mep's getVariationInUse would have picked: house recipe in this kitchen, else the chef's own, else the oldest.
      const mepPick = own.find((v) => v.source === 'house' && v.kitchenId === kitchenId) ?? own.find((v) => v.source === 'mine') ?? own[0]!;
      // Only offered if it can be chosen: Mep's pick with no adopted revision can't be used yet.
      if (!isOperational(mepPick as unknown as C.Formulation)) continue;
      const id = importedId('suggestion', `${preparationId}|${kitchenId}`);
      await emit('formulationChoiceSuggestions', { id, contextId: kitchenId, preparationId, formulationId: mepPick.id, origin: 'mep-import' } as Stampable);
      review.choicesToReview.push({ preparationId, kitchenId, suggestionId: mepPick.id });
    }
  }

  // ─── Settings (§4.7) ──────────────────────────────────────────────────
  let place: string | null = null;
  let omitted = false;
  await each('settings', async (s) => {
    const key = String(s.key);
    if (key === 'place') {
      // Mep stored { kitchenId } (and, earlier, the bare id).
      const value = s.value as { kitchenId?: unknown } | string | null;
      place = realKitchen(typeof value === 'object' && value !== null ? value.kitchenId : value);
      count('settings', 'fully-mapped');
    } else if (OMITTED_SETTINGS.includes(key)) {
      count('settings', 'omitted');
      omitted = true;
    } else if (key === 'workplace.review' || key === 'workplace.unconfirmed') {
      for (const id of Array.isArray(s.value) ? (s.value as string[]) : []) review.restrictionFlags.push({ formulationId: id, flag: key === 'workplace.review' ? 'Check whether this is workplace material (copied from a workplace recipe)' : 'Workplace status wasn’t confirmed in Mep' });
      await keep(legacyRow('settings', key, 'superseded-setting', true, s, null, 'workplace'));
      count('settings', 'temporary-legacy');
    } else if (key === 'tidy.kept') {
      await keep(legacyRow('settings', key, 'superseded-setting', false, s, null, 'unknown'));
      count('settings', 'legacy');
    } else {
      // scale.<id>, portions.<id>, backup and anything else: kept until their features exist.
      await keep(legacyRow('settings', key, key.startsWith('scale.') || key.startsWith('portions.') || key === 'backup' ? 'superseded-setting' : 'unmapped-field', true, s, null, 'unknown'));
      count('settings', 'temporary-legacy');
    }
  });
  if (omitted) review.informational.push(`Mep interface settings left out on purpose: ${OMITTED_SETTINGS.join(', ')}.`);

  // ─── Everything else: temporary legacy until its slice ────────────────
  // Notes using a photo, for the photo's effective restriction (§6): their marks and their legacy records'.
  const noteMarks = new Map<string, { mep: Restriction[]; gus: Restriction[] }>();
  for (const table of MEP_V14_TABLES) {
    if ((MAPPED_IN_S1 as readonly string[]).includes(table) || table === 'settings') continue;
    await each(table, async (row) => {
      const mark = 'workplace' in row ? fromMepMark(row.workplace as boolean | null) : table.startsWith('menu') || table === 'sheets' || table === 'sheetItems' || table === 'techniqueKitchenNotes' ? 'workplace' : 'unknown';
      const orphan = table === 'menuSectionAssignments' && row.dishLineId === null;
      const kept = legacyRow(table, String(row.id), orphan ? 'orphan' : 'no-equivalent', !orphan, row, orphan ? { kind: 'menuDish', id: String(row.menuDishId) } : null, mark);
      await keep(kept);
      count(table, orphan ? 'legacy' : 'temporary-legacy');
      if (table === 'notes' && Array.isArray(row.mediaIds)) {
        for (const mediaId of row.mediaIds as string[]) {
          const entry = noteMarks.get(mediaId) ?? { mep: [], gus: [] };
          entry.mep.push(fromMepMark(row.workplace as boolean | null));
          entry.gus.push(kept.restriction);
          noteMarks.set(mediaId, entry);
        }
      }
    });
  }
  for (const table of source.unexpectedTables) {
    await each(table, async (row) => {
      await keep(legacyRow(table, typeof row.id === 'string' ? row.id : null, 'unexpected-table', false, row, null, 'unknown'));
      count(table, 'legacy');
    });
  }
  review.informational.push(...source.transformations);

  // Media: Mep's effective restriction (own mark, notes, plating photo of its dish, label and sheet photos) against Gus's.
  const mepMarks = new Map(source.media.map((m) => [m.id, m.workplace]));
  for (const m of media) {
    const notes = noteMarks.get(m.id);
    const plating = platingMarks.get(m.id) ?? [];
    const mep = strictest(fromMepMark(mepMarks.get(m.id) ?? null), ...(notes?.mep ?? []), ...plating, ...(inherent.has(m.id) ? (['workplace'] as const) : []));
    const gus = strictest(m.restriction, ...(notes?.gus ?? []), ...plating, ...(m.inherentlyWorkplace ? (['workplace'] as const) : []));
    compare(`media ${m.id}`, mep, gus);
  }

  for (const table of [...out.keys()]) await flushTable(table);
  await flushLegacy();
  await flushMap();
  return { media, accounting, place, review, created, temporaryLegacy, restrictions };

  function legacyRow(sourceTable: string, sourceId: string | null, reason: LegacyRow['reason'], temporary: boolean, data: unknown, related: LegacyRow['related'], restriction: Restriction): LegacyRow {
    // A legacy record is never looser than the row it came from (§6): unknown at the least, unless known personal.
    // Without an id, its identity comes from its content, canonically (the same whichever reader parsed it).
    return { id: importedId(`legacy:${sourceTable}:${reason}`, sourceId ?? canonicalJson(data).slice(0, 200)), sourceTable, sourceId, reason, temporary, data, related, restriction, state: 'unreviewed', resolution: '' };
  }
}
