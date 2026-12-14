/**
 * A large native notebook, made efficiently (H, §2). The fixture builder
 * (build.ts) makes every preparation through the app's operations, one at a
 * time, so building N preparations costs N creations, saves and adoptions in
 * an ever larger notebook. That measures the operations (profile.test.ts does,
 * on purpose); it isn't a sensible way to make 5,000 preparations.
 *
 * Here the first preparation goes through the real operations (create, save
 * the draft, adopt, record it as established) and serves as the template; the
 * rest are the same records with their own ids, names and content (made by
 * the same pure readers as build.ts), stamped with this device's change
 * metadata and written a batch at a time. The derived indexes are rebuilt in
 * batches. Nothing is bypassed when the result is checked: `bulkNotebook`
 * runs the deep integrity check and compares every generated record's fields
 * with the template the real operations wrote.
 */
import { adoptDraft } from '../../../src/app/formulations/adopt';
import { createPreparation } from '../../../src/app/formulations/create';
import { updateFormulationAbout } from '../../../src/data/culinary';
import { saveDraft } from '../../../src/data/drafts';
import { rebuildIndexesInBatches } from '../../../src/data/indexes';
import { checkIntegrity } from '../../../src/data/integrity';
import { createRecord, stampNew } from '../../../src/data/records';
import type { GusDatabase, Ingredient, Kitchen, RecordBase } from '../../../src/data/schema';
import type { Known } from '../../../src/domain/formulations/reading';
import { content, yieldOf, type NotebookSpec, type RevisionSpec } from './build';
import { KITCHEN } from './library';

/** N preparations of 8 lines and 5 steps over a pool of 300 ingredients; every tenth uses an earlier one. */
export function largeSpec(n: number): NotebookSpec {
  const ingredients = Array.from({ length: 300 }, (_, i) => ({ name: `Ingredient ${String(i + 1).padStart(3, '0')}`, allergens: i % 7 === 0 ? null : [] }));
  const preparations = Array.from({ length: n }, (_, i) => {
    const lines = Array.from({ length: 8 }, (_, j) => `${50 + ((i + j) % 20) * 10}g ingredient ${String(((i * 8 + j) % 300) + 1).padStart(3, '0')}`);
    if (i % 10 === 9) lines.push(`100ml preparation ${String(i - 8).padStart(5, '0')}`);
    const steps = Array.from({ length: 5 }, (_, j) => `Step ${j + 1}: combine, then cook at ${140 + j * 10}°C for ${5 + j} min`);
    return { name: `Preparation ${String(i + 1).padStart(5, '0')}`, formulations: [{ classification: 'workplace' as const, development: 'established' as const, revisions: [{ yield: '1 l', lines, steps }] }] };
  });
  return { kitchen: KITCHEN, ingredients, preparations };
}

type Row = RecordBase & Record<string, unknown>;
const BASE: readonly string[] = ['id', 'aggregateId', 'createdAt', 'updatedAt', 'deletedAt', 'deletedBy', 'epoch', 'vv', 'dot'];
const fieldsOf = (row: Row) => Object.fromEntries(Object.entries(row).filter(([k]) => !BASE.includes(k)));

/** Makes `spec`'s single-formulation preparations in `db` (an empty notebook). Returns the time each part took, in ms. */
export async function bulkNotebook(db: GusDatabase, spec: NotebookSpec, options: { batch?: number } = {}): Promise<{ kitchenId: string; timings: Record<string, number> }> {
  const timings: Record<string, number> = {};
  const timed = async <T>(name: string, work: () => Promise<T>) => {
    const t = performance.now();
    const out = await work();
    timings[name] = Math.round(performance.now() - t);
    return out;
  };
  const batch = options.batch ?? 250;
  const kitchenId = await createRecord<Kitchen>(db, 'kitchens', { name: spec.kitchen, archived: false });
  const ingredients = await timed('ingredients', async () => {
    const rows = await stampNew<Ingredient>(db, spec.ingredients.map((i) => ({ id: crypto.randomUUID(), name: i.name, aliases: [], kind: 'basic' as const, allergens: i.allergens, density: null, unitWeights: i.unitWeights ?? {}, yieldLossPercent: null, archivedAt: null })));
    await db.ingredients.bulkAdd(rows);
    return rows;
  });
  const named = ingredients.map((i) => ({ id: i.id, name: i.name, aliases: [] as string[] }));
  const preparationIds: string[] = [];
  const knownFor = (r: RevisionSpec): Known => {
    // Only the preparation a line names: the reader matches by name, and names are unique (scanning
    // every earlier preparation for every line would make generation itself quadratic).
    const named2 = r.lines.map((l) => /preparation (\d{5})$/.exec(l)?.[1]).filter((x): x is string => Boolean(x)).map((num) => ({ id: preparationIds[Number(num) - 1]!, name: `Preparation ${num}`, aliases: [] as string[] }));
    return { ingredients: named, preparations: named2 };
  };

  // The template: the first preparation, through the real operations.
  const [first, ...rest] = spec.preparations;
  const template = await timed('template', async () => {
    const f = first!.formulations[0]!;
    const r = f.revisions[0]!;
    const created = await createPreparation(db, { name: first!.name, classification: f.classification, kitchenId });
    preparationIds.push(created.preparationId);
    await saveDraft(db, created.formulationId, { content: content(r, knownFor(r), created.preparationId), yield: yieldOf(r) });
    await adoptDraft(db, created.formulationId, { kind: 'revision', note: '' });
    if (f.development !== undefined) await updateFormulationAbout(db, created.formulationId, { development: f.development });
    const formulation = (await db.formulations.get(created.formulationId))! as unknown as Row;
    return {
      preparation: (await db.preparations.get(created.preparationId))! as unknown as Row,
      formulation,
      revision: (await db.formulationRevisions.get(formulation.adoptedRevisionId as string))! as unknown as Row,
      draft: (await db.formulationDrafts.get(created.formulationId))! as unknown as Row,
    };
  });

  await timed('records', async () => {
    for (let start = 0; start < rest.length; start += batch) {
      const slice = rest.slice(start, start + batch);
      const made = slice.map((p) => {
        const preparationId = crypto.randomUUID();
        const formulationId = crypto.randomUUID();
        const revisionId = crypto.randomUUID();
        preparationIds.push(preparationId);
        const r = p.formulations[0]!.revisions[0]!;
        const c = content(r, knownFor(r), preparationId);
        const at = new Date().toISOString();
        return {
          preparation: { ...fieldsOf(template.preparation), id: preparationId, name: p.name },
          formulation: { ...fieldsOf(template.formulation), id: formulationId, preparationId, adoptedRevisionId: revisionId },
          revision: { ...fieldsOf(template.revision), id: revisionId, formulationId, content: c, yield: yieldOf(r), adoptedAt: at },
          draft: { ...fieldsOf(template.draft), id: formulationId, formulationId, baseRevisionId: null, content: c, yield: yieldOf(r), startedAt: at },
        };
      });
      await db.transaction(async (db) => {
        await db.preparations.bulkAdd(await stampNew(db, made.map((m) => m.preparation) as never));
        await db.formulations.bulkAdd(await stampNew(db, made.map((m) => m.formulation) as never));
        await db.formulationRevisions.bulkAdd(await stampNew(db, made.map((m) => m.revision) as never));
        // Adoption leaves the draft deleted (a tombstone): so do these, by their own change.
        const drafts = (await stampNew(db, made.map((m) => ({ ...m.draft, aggregateId: m.draft.formulationId })) as never)) as unknown as Row[];
        await db.formulationDrafts.bulkAdd(drafts.map((d) => ({ ...d, deletedAt: d.createdAt, deletedBy: d.dot })) as never);
      });
    }
  });
  await timed('indexes', () => rebuildIndexesInBatches(db));

  // Checked, not assumed: the deep integrity check, and every record shaped as the real operations shape it.
  await timed('check', async () => {
    const problems = await checkIntegrity(db, { deep: true });
    if (problems.length) throw new Error(`The generated notebook failed its integrity check: ${problems.slice(0, 3).map((p) => `${p.table} ${p.id}: ${p.problem}`).join('; ')}`);
    const shape = (row: Row) => Object.keys(row).sort().join(',');
    for (const [table, model] of [['preparations', template.preparation], ['formulations', template.formulation], ['formulationRevisions', template.revision], ['formulationDrafts', template.draft]] as const) {
      const odd = ((await db.table(table).toArray()) as Row[]).find((row) => shape(row) !== shape(model));
      if (odd) throw new Error(`A generated ${table} record isn't shaped as the real operations shape it: ${shape(odd)} ≠ ${shape(model)}`);
    }
  });
  return { kitchenId, timings };
}
