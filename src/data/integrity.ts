/**
 * The integrity checker (GUS_ARCHITECTURE §8.1). One checker, run after every
 * operation in tests, on import and restore candidates before they're
 * committed, and on demand. It reports problems; it never repairs. Later
 * slices add their tables' rules (typed references, cycles, adoption).
 */

import type { LineTarget } from '../domain/culinary/types';
import { contentProblems } from '../domain/formulations/editing';
import { isAtLeastAsStrict, type Restriction } from '../domain/restriction/restriction';
import { isEvidential, refKey, type RecordKind } from '../domain/capture/types';
import { checkBlobFiles } from './mediaStore';
import { covers } from '../domain/versions/versionVector';
import { RECORD_TABLES, TERMINAL_RUN_STATES, type Association, type BranchRecord, type Capture, type Dish, type DishLine, type Formulation, type FormulationChoice, type FormulationDraft, type FormulationRevision, type GusDatabase, type MediaRecord, type Menu, type MenuDish, type MenuSectionAssignment, type NotebookMeta, type Product, type Uncertainty } from './schema';
import { engine } from './store/engine';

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
 *
 * Bounded (F2 W2): tables are read a batch at a time. A first pass keeps only
 * what references are checked against (ids, and a formulation's preparation,
 * a revision's formulation, a product's ingredient); a second checks each
 * record as its batch arrives. The problems and their order are as before.
 */
export async function checkIntegrity(db: GusDatabase, options: { deep?: boolean } = {}): Promise<IntegrityProblem[]> {
  const problems: IntegrityProblem[] = [];
  const report = (table: string, id: string, problem: string) => problems.push({ table, id, problem });
  const each = async <T>(table: string, fn: (row: T) => void | Promise<void>) => {
    for await (const rows of db.table<T>(table).batches(BATCH)) for (const row of rows) await fn(row);
  };

  const notebook = (await db.meta.get('notebook'))?.value as NotebookMeta | undefined;
  if (!notebook) report('meta', 'notebook', 'missing notebook identity');

  // Every record's change metadata (D121), checked by the core where the rows are stored: only
  // problems come back, so a large notebook's rows don't travel (F2-6).
  for (const name of RECORD_TABLES) for (const p of await engine().checkRecords(db.name, name)) report(name, p.id, p.problem);

  const blobs = new Map<string, number>();
  await each<{ hash: string; size: number }>('blobs', (b) => void blobs.set(b.hash, b.size));
  await each<MediaRecord>('mediaRecords', (media) => {
    const size = blobs.get(media.blobHash);
    if (size === undefined) report('mediaRecords', media.id, `blob ${media.blobHash} is missing`);
    else if (size !== media.size) report('mediaRecords', media.id, `size ${media.size} doesn't match its blob (${size})`);
    if (!RESTRICTIONS.has(media.restriction)) report('mediaRecords', media.id, `unknown restriction "${media.restriction}"`);
    if (media.inherentlyWorkplace && media.restriction !== 'workplace') report('mediaRecords', media.id, 'label or sheet photo is not workplace');
  });

  // F9 checkpoint 3 (D178 U-1): versions kept from another branch. Each is a whole record of a
  // record table, exactly as it arrived; the row's own vector has seen it; a kept photo has its bytes.
  await each<BranchRecord>('branchRecords', (b) => {
    if (!(RECORD_TABLES as readonly string[]).includes(b.table) || b.table === 'branchRecords') report('branchRecords', b.id, `unknown table "${String(b.table)}"`);
    if (!b.version || typeof b.version !== 'object' || b.version.id !== b.recordId) report('branchRecords', b.id, 'the kept version is not the record it names');
    else {
      if (!b.version.vv || !b.version.dot) report('branchRecords', b.id, 'the kept version has lost its change history');
      else if (!covers(b.vv, b.version.vv)) report('branchRecords', b.id, 'its vector doesn’t include the version it keeps');
      if (b.table === 'mediaRecords' && !blobs.has(String(b.version.blobHash))) report('branchRecords', b.id, `blob ${String(b.version.blobHash)} is missing`);
      const own = (b.version as { restriction?: Restriction }).restriction ?? 'unknown';
      if (!RESTRICTIONS.has(b.restriction) || !isAtLeastAsStrict(b.restriction, own)) report('branchRecords', b.id, 'less restricted than the version it keeps');
    }
    if (b.recordKey !== `${b.table}:${b.recordId}`) report('branchRecords', b.id, "its index key doesn't match the record it keeps");
    if (!BRANCH_STATES.has(b.state)) report('branchRecords', b.id, `unknown state "${String(b.state)}"`);
    if ((b.state === 'outstanding') !== (b.settled === null)) report('branchRecords', b.id, 'settled exactly when it is no longer outstanding');
  });

  for (const run of await db.runs.toArray()) {
    if (TERMINAL_RUN_STATES.includes(run.state)) continue;
    for (const hash of run.blobHashes) if (!blobs.has(hash)) report('runs', run.id, `unfinished run refers to missing blob ${hash}`);
  }

  problems.push(...(await culinaryProblems(db)));

  const hashes = [...blobs.keys()];
  for (let i = 0; i < hashes.length; i += BATCH) {
    const part = hashes.slice(i, i + BATCH);
    const files = await checkBlobFiles(part, { deep: options.deep ?? false });
    for (const hash of part) {
      const file = files.get(hash);
      if (!file || file.size === null) report('blobs', hash, 'the file is missing');
      else if (file.size !== blobs.get(hash)) report('blobs', hash, 'stored size differs from the bytes');
      else if (file.intact === false) report('blobs', hash, 'bytes don’t match their hash');
    }
  }
  return problems;
}

const BATCH = 500;

/**
 * The culinary rules (GUS_ARCHITECTURE §4.6, §6.1): references resolve, ids
 * are unique within a revision, a line's product belongs to its ingredient,
 * the adopted revision belongs to its formulation, dish lines keep Mep's rules,
 * restrictions are valid, products' ingredients exist.
 */
async function culinaryProblems(db: GusDatabase): Promise<IntegrityProblem[]> {
  const problems: IntegrityProblem[] = [];
  const report = (table: string, id: string, problem: string) => problems.push({ table, id, problem });
  const each = async <T extends { deletedAt?: string | null }>(table: string, fn: (row: T) => void, liveOnly = true) => {
    for await (const rows of db.table<T>(table).batches(BATCH)) for (const row of rows) if (!liveOnly || !row.deletedAt) fn(row);
  };
  type Row = { id: string; deletedAt: string | null };
  /** The first pass reads only the fields it keeps, cut down in the core (F2-6): never whole rows. */
  const picks = async <T extends { deletedAt?: string | null }>(table: string, fields: readonly string[], fn: (row: T) => void, liveOnly = true) => {
    const wanted = liveOnly ? [...fields, 'deletedAt'] : fields;
    let after: string | null = null;
    for (;;) {
      const { rows } = await engine().pageFields(db.name, table, wanted, after, BATCH);
      for (const r of rows) if (!liveOnly || !(r.json as T).deletedAt) fn(r.json as T);
      if (rows.length < BATCH) return;
      after = rows[rows.length - 1]!.key;
    }
  };

  // First pass: what references are checked against (every row, live or not, as before).
  const preparationIds = new Set<string>();
  const formulationById = new Map<string, { preparationId: string }>();
  const revisionById = new Map<string, { formulationId: string }>();
  const ingredientIds = new Set<string>();
  const productById = new Map<string, { ingredientId: string }>();
  const kitchenIds = new Set<string>();
  const sourceIds = new Set<string>();
  const dishIds = new Set<string>();
  await picks<Row>('preparations', ['id'], (p) => void preparationIds.add(p.id), false);
  await picks<Row & { preparationId: string }>('formulations', ['id', 'preparationId'], (f) => void formulationById.set(f.id, { preparationId: f.preparationId }), false);
  await picks<Row & { formulationId: string }>('formulationRevisions', ['id', 'formulationId'], (r) => void revisionById.set(r.id, { formulationId: r.formulationId }), false);
  await picks<Row>('ingredients', ['id'], (i) => void ingredientIds.add(i.id), false);
  await picks<Row & { ingredientId: string }>('products', ['id', 'ingredientId'], (p) => void productById.set(p.id, { ingredientId: p.ingredientId }), false);
  await picks<Row>('kitchens', ['id'], (k) => void kitchenIds.add(k.id), false);
  await picks<Row>('sources', ['id'], (s) => void sourceIds.add(s.id), false);
  await picks<Row>('dishes', ['id'], (d) => void dishIds.add(d.id));
  // Menus keep archived and historical dishes (W5.7): checked against every dish, live or not.
  const everyDishId = new Set<string>();
  const dishLineDish = new Map<string, string>();
  const menuIds = new Set<string>();
  const menuDishDish = new Map<string, string>();
  await picks<Row>('dishes', ['id'], (d) => void everyDishId.add(d.id), false);
  await picks<Row & { dishId: string }>('dishLines', ['id', 'dishId'], (l) => void dishLineDish.set(l.id, l.dishId), false);
  await picks<Row>('menus', ['id'], (m) => void menuIds.add(m.id), false);
  await picks<Row & { dishId: string }>('menuDishes', ['id', 'dishId'], (md) => void menuDishDish.set(md.id, md.dishId), false);
  // Photos a dish or product names (F2 W4: plating and label photo links).
  const mediaById = new Map<string, { restriction: Restriction; inherentlyWorkplace: boolean }>();
  await picks<MediaRecord>('mediaRecords', ['id', 'restriction', 'inherentlyWorkplace'], (m) => void mediaById.set(m.id, { restriction: m.restriction, inherentlyWorkplace: m.inherentlyWorkplace }), false);
  const refs: ContentReferences = { ingredientIds, productById, preparationIds, formulationById };

  await each<Formulation>('formulations', (f) => {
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
    // Schema v7 (D169) turned the retired legacy field into sources; none is left behind.
    if ('legacy' in f) report('formulations', f.id, 'still carries the retired legacy field');
  });

  await each<FormulationRevision>('formulationRevisions', (r) => {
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
  });

  await each<FormulationDraft>('formulationDrafts', (d) => {
    const f = formulationById.get(d.formulationId);
    if (d.id !== d.formulationId) report('formulationDrafts', d.id, 'a draft’s id must be its formulation’s');
    if (!f) report('formulationDrafts', d.id, `formulation ${d.formulationId} is missing`);
    if (d.baseRevisionId && revisionById.get(d.baseRevisionId)?.formulationId !== d.formulationId) report('formulationDrafts', d.id, 'base revision is missing or belongs to another formulation');
    for (const problem of contentProblems(d.content)) report('formulationDrafts', d.id, problem);
    for (const alt of d.alternatives ?? []) for (const problem of contentProblems(alt.content)) report('formulationDrafts', d.id, `alternative from ${alt.sessionId}: ${problem}`);
    if (new Set((d.alternatives ?? []).map((a) => a.sessionId)).size !== (d.alternatives ?? []).length) report('formulationDrafts', d.id, 'two alternatives from the same window');
  });

  await each<Product>('products', (p) => {
    if (!ingredientIds.has(p.ingredientId)) report('products', p.id, `ingredient ${p.ingredientId} is missing`);
    if (p.labelPhotoId) {
      const photo = mediaById.get(p.labelPhotoId);
      if (!photo) report('products', p.id, `label photo ${p.labelPhotoId} is missing`);
      else if (!photo.inherentlyWorkplace || photo.restriction !== 'workplace') report('products', p.id, 'its label photo is not marked workplace');
    }
  });

  await each<Dish>('dishes', (d) => {
    if (!RESTRICTIONS.has(d.restriction)) report('dishes', d.id, `unknown restriction "${d.restriction}"`);
    if (d.platingPhotoId) {
      const photo = mediaById.get(d.platingPhotoId);
      if (!photo) report('dishes', d.id, `plating photo ${d.platingPhotoId} is missing`);
      else if (!isAtLeastAsStrict(photo.restriction, d.restriction)) report('dishes', d.id, 'its plating photo is less restricted than the dish');
    }
  });
  await each<DishLine>('dishLines', (line) => {
    if (!dishIds.has(line.dishId)) report('dishLines', line.id, `dish ${line.dishId} is missing`);
    const t = line.target;
    if (t.kind === 'ingredient') {
      if (!ingredientIds.has(t.ingredientId)) report('dishLines', line.id, 'ingredient is missing');
      if (t.productId && productById.get(t.productId)?.ingredientId !== t.ingredientId) report('dishLines', line.id, 'its product belongs to a different ingredient');
    } else {
      if (!preparationIds.has(t.preparationId)) report('dishLines', line.id, 'preparation is missing');
      if (line.inPrep !== null) report('dishLines', line.id, 'a preparation line has an in-prep choice');
    }
  });

  await each<Menu>('menus', (m) => {
    if (!RESTRICTIONS.has(m.restriction)) report('menus', m.id, `unknown restriction "${m.restriction}"`);
    if (m.kitchenId && !kitchenIds.has(m.kitchenId)) report('menus', m.id, `kitchen ${m.kitchenId} is missing`);
    if (!m.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) report('menus', m.id, 'days must be 1 to 7');
  });
  await each<MenuDish>('menuDishes', (md) => {
    if (!menuIds.has(md.menuId)) report('menuDishes', md.id, `menu ${md.menuId} is missing`);
    if (!everyDishId.has(md.dishId)) report('menuDishes', md.id, `dish ${md.dishId} is missing`);
  });
  await each<MenuSectionAssignment>('menuSectionAssignments', (a) => {
    const dishId = menuDishDish.get(a.menuDishId);
    if (!dishId) report('menuSectionAssignments', a.id, `menu dish ${a.menuDishId} is missing`);
    else if (dishLineDish.get(a.dishLineId) !== dishId) report('menuSectionAssignments', a.id, 'its dish line is missing or belongs to another dish');
  });

  await each<FormulationChoice>('formulationChoices', (c) => {
    const f = formulationById.get(c.formulationId);
    if (!f || f.preparationId !== c.preparationId) report('formulationChoices', c.id, 'chosen formulation is missing or belongs to another preparation');
    if (c.madeBy !== 'chef' && c.madeBy !== 'upgrade') report('formulationChoices', c.id, `unknown maker "${String(c.madeBy)}"`);
  });

  // F3: captures and the links between records (GUS_ARCHITECTURE §7). Ends are checked
  // against every record, live or deleted: a link to a deleted record is kept with it.
  const supplierIds = new Set<string>();
  const captureIds = new Set<string>();
  await picks<Row>('suppliers', ['id'], (s) => void supplierIds.add(s.id), false);
  await picks<Row>('captures', ['id'], (c) => void captureIds.add(c.id), false);
  const ends: Record<RecordKind, { has(id: string): boolean }> = {
    capture: captureIds,
    preparation: preparationIds,
    formulation: formulationById,
    dish: everyDishId,
    ingredient: ingredientIds,
    menu: menuIds,
    product: productById,
    supplier: supplierIds,
  };
  await each<Capture>('captures', (c) => {
    if (!RESTRICTIONS.has(c.restriction)) report('captures', c.id, `unknown restriction "${c.restriction}"`);
    if (!CAPTURE_STATUSES.has(c.status)) report('captures', c.id, `unknown status "${c.status}"`);
    if (c.kitchenId && !kitchenIds.has(c.kitchenId)) report('captures', c.id, `kitchen ${c.kitchenId} is missing`);
    if (new Set(c.mediaRecordIds).size !== c.mediaRecordIds.length) report('captures', c.id, 'holds the same media record twice');
    for (const id of c.mediaRecordIds) {
      const media = mediaById.get(id);
      if (!media) report('captures', c.id, `media record ${id} is missing`);
      else if (!isAtLeastAsStrict(media.restriction, c.restriction)) report('captures', c.id, `media record ${id} is less restricted than the capture`);
    }
  });
  await each<Association>('associations', (a) => {
    for (const [end, ref, key] of [['from', a.from, a.fromKey], ['to', a.to, a.toKey]] as const) {
      const known = ends[ref.kind];
      if (!known) report('associations', a.id, `${end}: unknown kind "${String(ref.kind)}"`);
      else if (!known.has(ref.id)) report('associations', a.id, `${end}: ${ref.kind} ${ref.id} is missing`);
      if (key !== refKey(ref)) report('associations', a.id, `${end}: its index key doesn't match the record it points at`);
      if (isEvidential(ref) && revisionById.get(ref.revisionId)?.formulationId !== ref.id) report('associations', a.id, `${end}: evidence points at a revision that is missing or belongs to another formulation`);
    }
    if (!ROLES.has(a.role)) report('associations', a.id, `unknown role "${a.role}"`);
    if (a.role === 'evidence') {
      if (!isEvidential(a.to)) report('associations', a.id, 'evidence must point at an exact revision');
      if (!a.outcome || !OUTCOMES.has(a.outcome)) report('associations', a.id, 'evidence has no outcome');
    } else if (a.outcome !== null) report('associations', a.id, 'only evidence has an outcome');
  });

  // F3-C (D176): uncertainties and disagreements. Evidence is checked against every link,
  // live or deleted: a disagreement keeps a piece whose capture was deleted since.
  const evidenceFor = new Map<string, string>();
  await picks<Row & { role: string; to: { kind: string; id: string; revisionId?: string } }>(
    'associations',
    ['id', 'role', 'to'],
    (a) => void (a.role === 'evidence' && a.to.revisionId && evidenceFor.set(a.id, a.to.id)),
    false,
  );
  await each<Uncertainty>('uncertainties', (u) => {
    if (!UNCERTAINTY_KINDS.has(u.kind)) report('uncertainties', u.id, `unknown kind "${u.kind}"`);
    if (!RESTRICTIONS.has(u.restriction)) report('uncertainties', u.id, `unknown restriction "${u.restriction}"`);
    if (u.status !== 'open' && u.status !== 'resolved') report('uncertainties', u.id, `unknown status "${String(u.status)}"`);
    if ((u.status === 'resolved') !== Boolean(u.resolution)) report('uncertainties', u.id, 'a resolution is kept exactly when it is resolved');
    for (const r of [...(u.resolution ? [u.resolution] : []), ...u.earlierResolutions]) {
      if (!RESOLUTIONS.has(r.kind)) report('uncertainties', u.id, `unknown resolution "${r.kind}"`);
      else if (r.kind === 'context' && !r.note.trim()) report('uncertainties', u.id, 'a resolution by context says nothing of the contexts');
    }
    if (u.about.kind !== 'capture' && u.about.kind !== 'formulation') report('uncertainties', u.id, `about: unknown kind "${String(u.about.kind)}"`);
    else if (!ends[u.about.kind].has(u.about.id)) report('uncertainties', u.id, `about: ${u.about.kind} ${u.about.id} is missing`);
    if (u.aboutKey !== refKey(u.about)) report('uncertainties', u.id, "about: its index key doesn't match the record it points at");
    if (isEvidential(u.about) && revisionById.get(u.about.revisionId)?.formulationId !== u.about.id) report('uncertainties', u.id, 'about: a version that is missing or belongs to another recipe');
    if (u.kind === 'conflicting-evidence') {
      if (u.about.kind !== 'formulation' || isEvidential(u.about)) report('uncertainties', u.id, 'a disagreement is about a recipe');
      if (new Set(u.evidenceIds).size < 2 || new Set(u.evidenceIds).size !== u.evidenceIds.length) report('uncertainties', u.id, 'a disagreement needs two or more different pieces of evidence');
      for (const id of u.evidenceIds) if (evidenceFor.get(id) !== u.about.id) report('uncertainties', u.id, `evidence ${id} is missing or for another recipe`);
    } else if (u.evidenceIds.length) report('uncertainties', u.id, 'only a disagreement joins evidence');
  });
  return problems;
}

const BRANCH_STATES = new Set<string>(['outstanding', 'used', 'not-used', 'equivalent', 'superseded']);
const CAPTURE_STATUSES = new Set<string>(['open', 'organised', 'set-aside']);
const ROLES = new Set<string>(['about', 'evidence', 'related', 'mentions']);
const OUTCOMES = new Set<string>(['pending', 'worked-in', 'kept-separate', 'set-aside']);
const UNCERTAINTY_KINDS = new Set<string>(['missing-quantity', 'ambiguous-unit', 'unclear-handwriting', 'inferred-ingredient', 'unconfirmed-instruction', 'unknown-yield', 'unknown-storage', 'conflicting-evidence', 'other']);
const RESOLUTIONS = new Set<string>(['corrected', 'separate', 'context', 'confirmed', 'other']);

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
