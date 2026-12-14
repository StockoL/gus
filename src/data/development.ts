/**
 * What the formulation development screens read (S2): the editor, the
 * comparison, and the drafts waiting in the Library. Read-only, so safe in
 * live queries; every write is in drafts.ts, culinary.ts or src/app/formulations.
 */

import type { ComparisonSide } from '../domain/comparison/compare';
import type { FormulationContent, LineTarget, RevisionYield } from '../domain/culinary/types';
import type { Weights } from '../domain/scaling/scaling';
import { contentReferences } from './culinary';
import { draftOf, headRevision } from './drafts';
import { shownName } from './library';
import { project } from './projection';
import type { Formulation, FormulationDraft, FormulationRevision, GusDatabase, Kitchen } from './schema';

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export interface NamedRecord {
  id: string;
  name: string;
  aliases: string[];
}

export interface EditorView {
  formulation: Formulation;
  preparation: { id: string; name: string; aliases: string[] };
  /** How the formulation is named on screen ("Example Kitchen", "Your practice", its name). */
  label: string;
  draft: FormulationDraft | null;
  /** The revision the draft began from, for identity and "what changed". */
  base: FormulationRevision | null;
  /** The formulation's head now; differs from `base` when it moved since the draft began. */
  head: FormulationRevision | null;
  ingredients: NamedRecord[];
  preparations: NamedRecord[];
  /** For pinning a preparation line: each preparation's formulations. */
  formulationsByPreparation: Record<string, { id: string; label: string }[]>;
  kitchens: Kitchen[];
  /** Plain names (line text is made from them); `archived` says which are archived, for marking. */
  names: Record<string, string>;
  archived: string[];
  revisionCount: number;
}

/** A formulation's name for the screen: its own, else its kitchen's, else what it is. */
export function formulationLabel(f: Formulation, kitchenName: string | null): string {
  return f.name || kitchenName || (f.personalPractice === true ? 'Your practice' : 'Formulation');
}

/**
 * The editor (S2). Matching typed names needs every ingredient's and
 * preparation's name and other names (the "known" lists), so those two tables
 * are read whole, but as field projections only (W5 collection scalability).
 * Formulations are read only for the preparations the draft and its revisions
 * name (for pinning a line); names for anything else they name are read by key.
 */
export async function editorView(db: GusDatabase, formulationId: string): Promise<EditorView | null> {
  const formulation = await db.formulations.get(formulationId);
  if (!formulation || formulation.deletedAt) return null;
  const preparation = await db.preparations.get(formulation.preparationId);
  if (!preparation || preparation.deletedAt) return null;
  type Named = { name: string; aliases: string[]; archivedAt: string | null };
  const [ingredients, preparations, kitchens, draft, head, revisions] = await Promise.all([
    project<Named>(db, 'ingredients', ['name', 'aliases', 'archivedAt']),
    project<Named>(db, 'preparations', ['name', 'aliases', 'archivedAt']),
    db.kitchens.toArray(),
    draftOf(db, formulationId),
    headRevision(db, formulation),
    db.formulationRevisions.where('formulationId').equals(formulationId).toArray(),
  ]);
  const kitchenName = new Map(live(kitchens).map((k) => [k.id, k.name]));
  const base = draft?.baseRevisionId ? ((await db.formulationRevisions.get(draft.baseRevisionId)) ?? null) : null;
  const contents = [draft?.content, base?.content, head?.content].filter((c): c is FormulationContent => Boolean(c));
  const refs = contents.map(contentReferences);
  const named = { ingredientIds: new Set(refs.flatMap((r) => r.ingredientIds)), preparationIds: new Set(refs.flatMap((r) => r.preparationIds)) };
  const formulations = named.preparationIds.size ? await db.formulations.where('preparationId').anyOf([...named.preparationIds]).toArray() : [];
  const formulationsByPreparation: EditorView['formulationsByPreparation'] = {};
  // Pickers for new references leave archived records out (W5.7); names still resolve every one.
  for (const f of live(formulations).filter((f) => !f.archivedAt)) {
    (formulationsByPreparation[f.preparationId] ??= []).push({ id: f.id, label: formulationLabel(f, f.kitchenId ? (kitchenName.get(f.kitchenId) ?? null) : null) });
  }
  const names: Record<string, string> = {};
  const archived = new Set<string>();
  for (const r of [...ingredients, ...preparations]) {
    names[r.id] = r.name;
    if (r.archivedAt) archived.add(r.id);
  }
  // Deleted records a line still names keep their names (read by key).
  const missing = { ingredients: [...named.ingredientIds].filter((id) => !(id in names)), preparations: [...named.preparationIds].filter((id) => !(id in names)) };
  for (const r of [...(await db.ingredients.bulkGet(missing.ingredients)), ...(await db.preparations.bulkGet(missing.preparations))]) if (r) names[r.id] = r.name;
  return {
    formulation,
    preparation: { id: preparation.id, name: preparation.name, aliases: preparation.aliases },
    label: formulationLabel(formulation, formulation.kitchenId ? (kitchenName.get(formulation.kitchenId) ?? null) : null),
    draft,
    base,
    head,
    ingredients: ingredients.filter((i) => !i.archivedAt).map((i) => ({ id: i.id, name: i.name, aliases: i.aliases })).sort(byName),
    preparations: preparations.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name, aliases: p.aliases })).sort(byName),
    formulationsByPreparation,
    kitchens: live(kitchens).filter((k) => !k.archived).sort(byName),
    names,
    archived: [...archived],
    revisionCount: live(revisions).length,
  };
}

// ─── Comparison ───────────────────────────────────────────────────────────

/**
 * A side of a comparison, as a token in the address:
 *   r:<revisionId>     a revision
 *   f:<formulationId>  a formulation's head (adopted, or latest)
 *   d:<formulationId>  a formulation's draft
 */
export type SideToken = string;

export interface SideOption {
  token: SideToken;
  label: string;
  group: string;
}

export interface LoadedSide extends ComparisonSide {
  token: SideToken;
  preparationId: string;
  formulationId: string;
}

export interface ComparisonData {
  a: LoadedSide | null;
  b: LoadedSide | null;
  /** What either side can be switched to: the formulations, revisions and drafts nearby. */
  options: SideOption[];
  names: Record<string, string>;
  weights: Record<string, Weights>;
}

async function loadSide(db: GusDatabase, token: SideToken | null, kitchenName: Map<string, string>): Promise<LoadedSide | null> {
  if (!token) return null;
  const [kind, id] = [token.slice(0, 1), token.slice(2)];
  let formulation: Formulation | undefined;
  let content: FormulationContent | null = null;
  let yieldValue: RevisionYield | null = null;
  let label = '';
  if (kind === 'r') {
    const r = await db.formulationRevisions.get(id);
    if (!r || r.deletedAt) return null;
    formulation = await db.formulations.get(r.formulationId);
    content = r.content;
    yieldValue = r.yield;
    label = `revision ${r.number}`;
  } else {
    formulation = await db.formulations.get(id);
    if (!formulation || formulation.deletedAt) return null;
    if (kind === 'd') {
      const d = await draftOf(db, id);
      if (!d) return null;
      content = d.content;
      yieldValue = d.yield;
      label = 'draft';
    } else {
      const h = await headRevision(db, formulation);
      if (!h) return null;
      content = h.content;
      yieldValue = h.yield;
      label = h.id === formulation.adoptedRevisionId ? 'current' : `revision ${h.number}, not adopted`;
    }
  }
  if (!formulation || !content) return null;
  const preparation = await db.preparations.get(formulation.preparationId);
  const name = formulationLabel(formulation, formulation.kitchenId ? (kitchenName.get(formulation.kitchenId) ?? null) : null);
  return { token, label: `${preparation ? shownName(preparation.name, preparation.archivedAt) : 'Preparation'}: ${shownName(name, formulation.archivedAt)}, ${label}`, content, yield: yieldValue, preparationId: formulation.preparationId, formulationId: formulation.id };
}

/**
 * The sides to offer for a preparation: each formulation, its revisions and
 * its draft; plus derivation relatives. W5: derivation is found over a field
 * projection (no index names it), then only the related preparations'
 * formulations are read whole; archived ones are offered, marked.
 */
async function sideOptions(db: GusDatabase, preparationIds: string[], kitchenName: Map<string, string>): Promise<SideOption[]> {
  if (!preparationIds.length) return [];
  const links = await project<{ preparationId: string; derivedFrom: Formulation['derivedFrom'] }>(db, 'formulations', ['preparationId', 'derivedFrom']);
  // Derivation relatives: formulations derived from these, and what these were derived from.
  const mine = links.filter((f) => preparationIds.includes(f.preparationId));
  const related = new Set(preparationIds);
  for (const f of links) {
    if (f.derivedFrom && mine.some((m) => m.id === f.derivedFrom!.formulationId)) related.add(f.preparationId);
    if (mine.some((m) => m.derivedFrom?.formulationId === f.id)) related.add(f.preparationId);
  }
  const options: SideOption[] = [];
  for (const preparationId of related) {
    const preparation = await db.preparations.get(preparationId);
    for (const f of live(await db.formulations.where('preparationId').equals(preparationId).toArray())) {
      const group = `${preparation ? shownName(preparation.name, preparation.archivedAt) : ''}: ${shownName(formulationLabel(f, f.kitchenId ? (kitchenName.get(f.kitchenId) ?? null) : null), f.archivedAt)}`;
      const revisions = live(await db.formulationRevisions.where('formulationId').equals(f.id).toArray()).sort((a, b) => b.number - a.number);
      if (revisions.length) options.push({ token: `f:${f.id}`, label: 'Current', group });
      if (await draftOf(db, f.id)) options.push({ token: `d:${f.id}`, label: 'Draft (not adopted)', group });
      for (const r of revisions) options.push({ token: `r:${r.id}`, label: `Revision ${r.number}${r.id === f.adoptedRevisionId ? ' (current)' : ''}`, group });
    }
  }
  return options;
}

export async function comparisonData(db: GusDatabase, a: SideToken | null, b: SideToken | null): Promise<ComparisonData> {
  const kitchens = live(await db.kitchens.toArray());
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const [sideA, sideB] = await Promise.all([loadSide(db, a, kitchenName), loadSide(db, b, kitchenName)]);
  // Only what the two sides name, read by key (W5 collection scalability); archived ones marked (W5.7).
  const refs = [sideA, sideB].flatMap((side) => (side ? [contentReferences(side.content)] : []));
  const [ingredients, preparations] = await Promise.all([db.ingredients.bulkGet([...new Set(refs.flatMap((r) => r.ingredientIds))]), db.preparations.bulkGet([...new Set(refs.flatMap((r) => r.preparationIds))])]);
  const names: Record<string, string> = {};
  const weights: Record<string, Weights> = {};
  for (const i of ingredients) {
    if (!i) continue;
    names[i.id] = shownName(i.name, i.archivedAt);
    weights[i.id] = { density: i.density, unitWeights: i.unitWeights };
  }
  for (const p of preparations) if (p) names[p.id] = shownName(p.name, p.archivedAt);
  const preparationIds = [...new Set([sideA?.preparationId, sideB?.preparationId].filter((x): x is string => Boolean(x)))];
  return { a: sideA, b: sideB, options: await sideOptions(db, preparationIds, kitchenName), names, weights };
}

/** A target's name, for alignment and display. */
export function targetName(target: LineTarget, names: Record<string, string>): string {
  if (target.kind === 'unresolved') return target.text || 'Not linked';
  return names[target.kind === 'ingredient' ? target.ingredientId : target.preparationId] ?? 'Missing';
}

// ─── Drafts waiting ───────────────────────────────────────────────────────

export interface DraftSummary {
  formulationId: string;
  preparationId: string;
  name: string;
  updatedAt: string;
}

/**
 * Drafts not adopted, newest first, with what they belong to; an archived
 * formulation's or preparation's draft is listed, marked (W5.7). Read as a
 * field projection: the Library lists these on every change, and a draft's
 * content isn't needed for its name.
 */
export async function draftsWaiting(db: GusDatabase): Promise<DraftSummary[]> {
  const drafts = (await project<{ formulationId: string; updatedAt: string }>(db, 'formulationDrafts', ['formulationId', 'updatedAt'])).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const kitchens = new Map(live(await db.kitchens.toArray()).map((k) => [k.id, k.name]));
  const out: DraftSummary[] = [];
  for (const d of drafts) {
    const f = await db.formulations.get(d.formulationId);
    if (!f || f.deletedAt) continue;
    const p = await db.preparations.get(f.preparationId);
    const all = live(await db.formulations.where('preparationId').equals(f.preparationId).toArray());
    const label = all.length > 1 ? ` (${formulationLabel(f, f.kitchenId ? (kitchens.get(f.kitchenId) ?? null) : null)})` : '';
    out.push({ formulationId: f.id, preparationId: f.preparationId, name: shownName(`${p?.name ?? 'Preparation'}${label}`, f.archivedAt ?? p?.archivedAt), updatedAt: d.updatedAt });
  }
  return out;
}
