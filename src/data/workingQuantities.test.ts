/**
 * Working quantities through the data layer (F2-S): `preparationView` applies
 * a kept intention only to the revision it was asked of, says why when it
 * can't, and never writes anything: every table of the notebook is the same
 * afterwards. On the scaling fixture (synthetic).
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackupFile } from './backup/fileBackup';
import { preparationView, type KeptScale } from './library';
import { GusDatabase } from './schema';
import type { ScaleIntent } from '../domain/scaling/intent';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});

async function scalingNotebook() {
  const db = new GusDatabase(`gus-staging-scaling-${crypto.randomUUID()}`);
  opened.push(db);
  await db.open();
  await restoreBackupFile(db, join(__dirname, '..', '..', 'tests', 'fixtures', 'notebooks', 'scaling.zip'), { newEpoch: true });
  const kitchenId = (await db.kitchens.toArray())[0]!.id;
  const prep = async (name: string) => {
    const p = (await db.preparations.toArray()).find((x) => x.name === name)!;
    const f = (await db.formulations.where('preparationId').equals(p.id).toArray())[0]!;
    const r = (await db.formulationRevisions.get(f.adoptedRevisionId!))!;
    const lines = r.content.groups.flatMap((g) => g.lines);
    return { preparationId: p.id, formulationId: f.id, revisionId: r.id, lineId: (n: number) => lines[n]!.id };
  };
  return { db, kitchenId, prep };
}

/** Every row of every table, for proving nothing was written. */
async function everything(db: GusDatabase): Promise<string> {
  const out: Record<string, unknown[]> = {};
  for (const t of db.tables.map((x) => x.name).sort()) out[t] = await db.table(t).toArray();
  return JSON.stringify(out);
}

const kept = (intent: ScaleIntent, revisionId: string) => (): KeptScale => ({ intent, revisionId });
const displays = (view: Awaited<ReturnType<typeof preparationView>>) => view!.walk!.lines.map((l) => l.working.display);

describe('working quantities on the reading page’s view', () => {
  it('the dill oil from 350 g dill: ×1.75, 700 g oil, the salt fixed; nothing in the notebook changes', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const dill = await prep('Dill oil');
    const before = await everything(db);
    const view = await preparationView(db, dill.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: dill.lineId(0), have: { amount: 350, unit: 'g' }, reference: null }, dill.revisionId) });
    expect(view!.scale).toEqual({ status: 'applied', intent: expect.objectContaining({ by: 'anchor' }), factor: 1.75, approximate: false });
    expect(displays(view)).toEqual(['350g', '700g', '2g']);
    expect(view!.walk!.lines[2]!.working.note).toBe('fixed');
    expect(await everything(db)).toBe(before);
  });

  it('a kept scale asked of another revision isn’t applied: shown as written, and said so', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const dill = await prep('Dill oil');
    const view = await preparationView(db, dill.preparationId, kitchenId, { scaleOf: kept({ by: 'factor', factor: 2 }, 'an-earlier-revision') });
    expect(view!.scale).toEqual({ status: 'other-revision', intent: { by: 'factor', factor: 2 }, revisionId: 'an-earlier-revision' });
    expect(displays(view)).toEqual(['200g', '400g', '2g']);
  });

  it('an anchor that can’t be worked out says why, and the recipe is shown as written', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const dill = await prep('Dill oil');
    const gone = await preparationView(db, dill.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: 'not-a-line', have: { amount: 1, unit: 'kg' }, reference: null }, dill.revisionId) });
    expect(gone!.scale).toMatchObject({ status: 'problem', problem: 'anchor-not-found' });
    expect(displays(gone)).toEqual(['200g', '400g', '2g']);
    const fixed = await preparationView(db, dill.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: dill.lineId(2), have: { amount: 4, unit: 'g' }, reference: null }, dill.revisionId) });
    expect(fixed!.scale).toMatchObject({ status: 'problem', problem: 'anchor-fixed' });
  });

  it('crosses volume to weight with the ingredient’s recorded density', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const dill = await prep('Dill oil');
    // 400 g of oil at 0.92 g/ml is about 435 ml: 870 ml of oil is ×2.
    const view = await preparationView(db, dill.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: dill.lineId(1), have: { amount: 869.565, unit: 'ml' }, reference: null }, dill.revisionId) });
    expect(view!.scale).toMatchObject({ status: 'applied' });
    expect(view!.scale!.status === 'applied' && view!.scale!.factor).toBeCloseTo(2, 3);
  });

  it('from the stock there is: 750 ml of the 1 l line scales the velouté and, through it, the stock it uses', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const v = await prep('Velouté');
    const view = await preparationView(db, v.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: v.lineId(0), have: { amount: 750, unit: 'ml' }, reference: null }, v.revisionId) });
    expect(view!.scale).toMatchObject({ status: 'applied', factor: 0.75 });
    expect(displays(view)).toEqual(['750ml', '45g', '45g', 'to taste']);
    // The nested stock: 750 ml of its 2 l yield.
    expect(view!.walk!.lines[0]!.nested!.factor).toBeCloseTo(0.375, 6);
  });

  it('an approximate anchor is marked approximate; a range anchors only from a chosen amount', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const c = await prep('Crème anglaise');
    const cream = await preparationView(db, c.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: c.lineId(0), have: { amount: 750, unit: 'ml' }, reference: null }, c.revisionId) });
    expect(cream!.scale).toMatchObject({ status: 'applied', factor: 1.5, approximate: true });
    // Adjusted and not-scalable lines are kept as their exceptions say.
    expect(cream!.walk!.lines.map((l) => l.working.note)).toEqual([null, null, null, 'not-scalable', 'adjust']);
    const noReference = await preparationView(db, c.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: c.lineId(2), have: { amount: 150, unit: 'g' }, reference: null }, c.revisionId) });
    expect(noReference!.scale).toMatchObject({ status: 'problem', problem: 'anchor-needs-reference' });
    const chosen = await preparationView(db, c.preparationId, kitchenId, { scaleOf: kept({ by: 'anchor', lineId: c.lineId(2), have: { amount: 150, unit: 'g' }, reference: 75 }, c.revisionId) });
    expect(chosen!.scale).toMatchObject({ status: 'applied', factor: 2 });
    // The range stays a range at working quantities.
    expect(displays(chosen)[2]).toBe('120–180g');
  });

  it('to make a yield: 1.2 l of a 600 ml recipe; a recipe with no yield says so', async () => {
    const { db, kitchenId, prep } = await scalingNotebook();
    const c = await prep('Crème anglaise');
    const view = await preparationView(db, c.preparationId, kitchenId, { scaleOf: kept({ by: 'yield', amount: 1.2, unit: 'l' }, c.revisionId) });
    expect(view!.scale).toMatchObject({ status: 'applied', factor: 2 });
    const s = await prep('Pickled shallots');
    const none = await preparationView(db, s.preparationId, kitchenId, { scaleOf: kept({ by: 'yield', amount: 1, unit: 'l' }, s.revisionId) });
    expect(none!.scale).toMatchObject({ status: 'problem', problem: 'yield-not-recorded' });
  });
});
