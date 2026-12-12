/**
 * The integrity checker (GUS_ARCHITECTURE §8.1). One checker, run after every
 * operation in tests, on import and restore candidates before they're
 * committed, and on demand. It reports problems; it never repairs. Later
 * slices add their tables' rules (typed references, cycles, adoption).
 */

import type { LineTarget } from '../domain/culinary/types';
import { contentProblems } from '../domain/formulations/editing';
import { checkBlobFiles } from './mediaStore';
import { RECORD_TABLES, TERMINAL_RUN_STATES, type GusDatabase, type MediaRecord, type NotebookMeta, type RecordBase } from './schema';

export interface IntegrityProblem {
  table: string;
  id: string;
  problem: string;
}

const RESTRICTIONS = new Set(['workplace', 'unknown', 'personal']);

/**
 * Checks the whole database. Every blob's file must be there at its recorded
 * size (read from the file system, no bytes). `deep` also re-hashes every file
 * (slower; used on import and restore candidates). Either way the hashing and
 * reading happen in the storage core, streamed: no media bytes enter the page.
 */
export async function checkIntegrity(db: GusDatabase, options: { deep?: boolean } = {}): Promise<IntegrityProblem[]> {
  const problems: IntegrityProblem[] = [];
  const report = (table: string, id: string, problem: string) => problems.push({ table, id, problem });

  const notebook = (await db.meta.get('notebook'))?.value as NotebookMeta | undefined;
  if (!notebook) report('meta', 'notebook', 'missing notebook identity');

  for (const name of RECORD_TABLES) {
    for (const record of (await db.table(name).toArray()) as RecordBase[]) {
      for (const problem of recordProblems(record)) report(name, record.id, problem);
    }
  }

  const blobs = new Map((await db.blobs.toArray()).map((b) => [b.hash, b]));
  for (const media of (await db.mediaRecords.toArray()) as MediaRecord[]) {
    const blob = blobs.get(media.blobHash);
    if (!blob) report('mediaRecords', media.id, `blob ${media.blobHash} is missing`);
    else if (blob.size !== media.size) report('mediaRecords', media.id, `size ${media.size} doesn't match its blob (${blob.size})`);
    if (!RESTRICTIONS.has(media.restriction)) report('mediaRecords', media.id, `unknown restriction "${media.restriction}"`);
    if (media.inherentlyWorkplace && media.restriction !== 'workplace') report('mediaRecords', media.id, 'label or sheet photo is not workplace');
  }

  for (const run of await db.runs.toArray()) {
    if (TERMINAL_RUN_STATES.includes(run.state)) continue;
    for (const hash of run.blobHashes) if (!blobs.has(hash)) report('runs', run.id, `unfinished run refers to missing blob ${hash}`);
  }

  problems.push(...(await culinaryProblems(db)));

  const files = await checkBlobFiles([...blobs.keys()], { deep: options.deep ?? false });
  for (const [hash, row] of blobs) {
    const file = files.get(hash);
    if (!file || file.size === null) report('blobs', hash, 'the file is missing');
    else if (file.size !== row.size) report('blobs', hash, 'stored size differs from the bytes');
    else if (file.intact === false) report('blobs', hash, 'bytes don’t match their hash');
  }
  return problems;
}

function recordProblems(record: RecordBase): string[] {
  const problems: string[] = [];
  if (!record.id) problems.push('no id');
  if (!record.aggregateId) problems.push('no aggregate');
  if (!record.createdAt || !record.updatedAt) problems.push('missing timestamps');
  if (!record.epoch) problems.push('no epoch');
  if (!record.dot?.deviceId || !(record.dot.counter > 0)) problems.push('no change dot');
  else if (record.vv?.[record.dot.deviceId] !== record.dot.counter) problems.push('version vector doesn’t include its own change');
  if (record.deletedAt && !record.deletedBy) problems.push('tombstone without the change that deleted it');
  if (!record.deletedAt && record.deletedBy) problems.push('deletedBy on a record that isn’t deleted');
  return problems;
}

/**
 * The culinary rules (GUS_ARCHITECTURE §4.6, §6.1): references resolve, ids
 * are unique within a revision, a line's product belongs to its ingredient,
 * the adopted revision belongs to its formulation, dish lines keep Mep's rules,
 * restrictions are valid, products' ingredients exist.
 */
async function culinaryProblems(db: GusDatabase): Promise<IntegrityProblem[]> {
  const problems: IntegrityProblem[] = [];
  const report = (table: string, id: string, problem: string) => problems.push({ table, id, problem });
  const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);
  const [preparations, formulations, revisions, drafts, ingredients, products, dishes, dishLines, choices, suggestions, kitchens, sources] = await Promise.all([
    db.preparations.toArray(),
    db.formulations.toArray(),
    db.formulationRevisions.toArray(),
    db.formulationDrafts.toArray(),
    db.ingredients.toArray(),
    db.products.toArray(),
    db.dishes.toArray(),
    db.dishLines.toArray(),
    db.formulationChoices.toArray(),
    db.formulationChoiceSuggestions.toArray(),
    db.kitchens.toArray(),
    db.sources.toArray(),
  ]);
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const preparationIds = ids(preparations);
  const formulationById = new Map(formulations.map((f) => [f.id, f]));
  const revisionById = new Map(revisions.map((r) => [r.id, r]));
  const ingredientIds = ids(ingredients);
  const productById = new Map(products.map((p) => [p.id, p]));
  const kitchenIds = ids(kitchens);
  const sourceIds = ids(sources);
  const refs: ContentReferences = { ingredientIds, productById, preparationIds, formulationById };

  for (const f of live(formulations)) {
    if (!preparationIds.has(f.preparationId)) report('formulations', f.id, `preparation ${f.preparationId} is missing`);
    if (!RESTRICTIONS.has(f.restriction)) report('formulations', f.id, `unknown restriction "${f.restriction}"`);
    if (f.kitchenId && !kitchenIds.has(f.kitchenId)) report('formulations', f.id, `kitchen ${f.kitchenId} is missing`);
    if (f.personalPractice !== true && f.personalPractice !== false && f.personalPractice !== null) report('formulations', f.id, 'personal practice must be yes, no or not recorded');
    if (f.adoptedRevisionId) {
      const adopted = revisionById.get(f.adoptedRevisionId);
      if (!adopted) report('formulations', f.id, `adopted revision ${f.adoptedRevisionId} is missing`);
      else if (adopted.formulationId !== f.id) report('formulations', f.id, 'adopted revision belongs to another formulation');
    }
    if (f.derivedFrom && !formulationById.has(f.derivedFrom.formulationId)) report('formulations', f.id, 'derived from a formulation that is missing');
    for (const ref of f.sourceRefs) if (!sourceIds.has(ref.sourceId)) report('formulations', f.id, `source ${ref.sourceId} is missing`);
  }

  for (const r of live(revisions)) {
    if (!formulationById.has(r.formulationId)) report('formulationRevisions', r.id, `formulation ${r.formulationId} is missing`);
    if (r.parentRevisionId && !revisionById.has(r.parentRevisionId)) report('formulationRevisions', r.id, 'parent revision is missing');
    const seen = new Set<string>();
    const unique = (id: string, what: string) => {
      if (seen.has(id)) report('formulationRevisions', r.id, `${what} id ${id} is used twice`);
      seen.add(id);
    };
    for (const g of r.content.groups) {
      unique(g.id, 'group');
      for (const l of g.lines) unique(l.id, 'line');
    }
    for (const problem of contentReferenceProblems(r.content, refs)) report('formulationRevisions', r.id, problem);
    for (const s of r.content.steps) unique(s.id, 'step');
    const y = r.yield?.quantity.value;
    if (y && y.kind === 'exact' && !(y.amount > 0)) report('formulationRevisions', r.id, 'yield must be more than zero');
  }

  // Drafts (S2): one per formulation, keyed by it; the base belongs to the same formulation.
  // References inside a draft are checked at adoption, not here: a draft may be mid-edit.
  for (const d of live(drafts)) {
    const f = formulationById.get(d.formulationId);
    if (d.id !== d.formulationId) report('formulationDrafts', d.id, 'a draft’s id must be its formulation’s');
    if (!f) report('formulationDrafts', d.id, `formulation ${d.formulationId} is missing`);
    if (d.baseRevisionId && revisionById.get(d.baseRevisionId)?.formulationId !== d.formulationId) report('formulationDrafts', d.id, 'base revision is missing or belongs to another formulation');
    for (const problem of contentProblems(d.content)) report('formulationDrafts', d.id, problem);
    for (const alt of d.alternatives ?? []) for (const problem of contentProblems(alt.content)) report('formulationDrafts', d.id, `alternative from ${alt.sessionId}: ${problem}`);
    if (new Set((d.alternatives ?? []).map((a) => a.sessionId)).size !== (d.alternatives ?? []).length) report('formulationDrafts', d.id, 'two alternatives from the same window');
  }

  for (const p of live(products)) if (!ingredientIds.has(p.ingredientId)) report('products', p.id, `ingredient ${p.ingredientId} is missing`);

  const dishIds = ids(live(dishes));
  for (const d of live(dishes)) if (!RESTRICTIONS.has(d.restriction)) report('dishes', d.id, `unknown restriction "${d.restriction}"`);
  for (const line of live(dishLines)) {
    if (!dishIds.has(line.dishId)) report('dishLines', line.id, `dish ${line.dishId} is missing`);
    const t = line.target;
    if (t.kind === 'ingredient') {
      if (!ingredientIds.has(t.ingredientId)) report('dishLines', line.id, 'ingredient is missing');
      if (t.productId && productById.get(t.productId)?.ingredientId !== t.ingredientId) report('dishLines', line.id, 'its product belongs to a different ingredient');
    } else {
      if (!preparationIds.has(t.preparationId)) report('dishLines', line.id, 'preparation is missing');
      if (line.inPrep !== null) report('dishLines', line.id, 'a preparation line has an in-prep choice');
    }
  }

  for (const c of live(choices)) {
    const f = formulationById.get(c.formulationId);
    if (!f || f.preparationId !== c.preparationId) report('formulationChoices', c.id, 'chosen formulation is missing or belongs to another preparation');
  }
  for (const s of live(suggestions)) {
    const f = formulationById.get(s.formulationId);
    if (!f || f.preparationId !== s.preparationId) report('formulationChoiceSuggestions', s.id, 'suggested formulation is missing or belongs to another preparation');
  }
  return problems;
}

/** What content's references are checked against. */
export interface ContentReferences {
  ingredientIds: ReadonlySet<string>;
  productById: ReadonlyMap<string, { ingredientId: string }>;
  preparationIds: ReadonlySet<string>;
  formulationById: ReadonlyMap<string, { preparationId: string }>;
}

/**
 * The reference rules for revision content (§4.6): targets exist or are
 * unresolved, a product belongs to its ingredient, a pinned formulation belongs
 * to its preparation. Shared by the checker and by adoption.
 */
export function contentReferenceProblems(content: { groups: { lines: { id: string; target: LineTarget }[] }[] }, refs: ContentReferences): string[] {
  const problems: string[] = [];
  for (const g of content.groups) {
    for (const l of g.lines) {
      const t = l.target;
      if (t.kind === 'ingredient') {
        if (!refs.ingredientIds.has(t.ingredientId)) problems.push(`line ${l.id}: ingredient ${t.ingredientId} is missing`);
        if (t.productId) {
          const p = refs.productById.get(t.productId);
          if (!p) problems.push(`line ${l.id}: product is missing`);
          else if (p.ingredientId !== t.ingredientId) problems.push(`line ${l.id}: product belongs to another ingredient`);
        }
      } else if (t.kind === 'preparation') {
        if (!refs.preparationIds.has(t.preparationId)) problems.push(`line ${l.id}: preparation ${t.preparationId} is missing`);
        if (t.formulationId && refs.formulationById.get(t.formulationId)?.preparationId !== t.preparationId) problems.push(`line ${l.id}: pinned formulation doesn't belong to its preparation`);
      }
    }
  }
  return problems;
}
