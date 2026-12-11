import { afterEach, describe, expect, it } from 'vitest';
import { formulationCost } from '../domain/costing/recipeCost';
import { resolveInForce } from '../domain/formulations/inForce';
import { KITCHEN } from '../domain/culinary/difficultCases';
import { restoreBackup } from './backup/restoreBackup';
import { backupToBlob } from './backup/writeBackup';
import { chooseFormulation, ChoiceError, clearFormulationChoice, loadCulinaryData } from './culinary';
import { rebuildIndexes, updateIndexesForFormulation } from './indexes';
import { checkIntegrity } from './integrity';
import { preparationView } from './library';
import { updateRecord } from './records';
import { DERIVED_TABLES, RECORD_TABLES, SCHEMA_VERSION, type Formulation, type FormulationRevision, type GusDatabase } from './schema';
import { emptyDatabase, expectIntegrity, freshDatabase, seedDifficultCases } from './testing';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
async function seeded() {
  const db = await freshDatabase();
  opened.push(db);
  await seedDifficultCases(db);
  return db;
}
const sorted = async (db: GusDatabase, table: string) => ((await db.table(table).toArray()) as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));

describe('the culinary core in the database', () => {
  it('stores the difficult cases soundly, every record with its change metadata', async () => {
    await expectIntegrity(await seeded());
  });

  it('calculates from stored records exactly as from the domain fixtures', async () => {
    const data = await loadCulinaryData(await seeded());
    expect(formulationCost('f-romesco-kitchen', KITCHEN, data).batch).toBe(154);
    expect(resolveInForce('prep-hollandaise', [KITCHEN], data).status).toBe('unresolved');
  });

  it('choosing a formulation in force is deliberate, replaces a previous choice, and can be cleared', async () => {
    const db = await seeded();
    await chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-classic');
    await chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-lemon');
    expect(resolveInForce('prep-hollandaise', [KITCHEN], await loadCulinaryData(db))).toMatchObject({ status: 'resolved', formulationId: 'f-hollandaise-lemon', via: 'choice' });
    const choices = (await db.formulationChoices.toArray()).filter((c) => !c.deletedAt);
    expect(choices).toHaveLength(1);
    expect(choices[0]!.dot.counter).toBeGreaterThan(choices[0]!.vv[choices[0]!.dot.deviceId]! - 1);
    await clearFormulationChoice(db, KITCHEN, 'prep-hollandaise');
    expect(resolveInForce('prep-hollandaise', [KITCHEN], await loadCulinaryData(db)).status).toBe('unresolved');
    await expectIntegrity(db);
  });

  it('refuses to choose a formulation of another preparation', async () => {
    const db = await seeded();
    await expect(chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-stock')).rejects.toThrow(ChoiceError);
  });

  it('chooses an adopted experimental formulation deliberately, but refuses unadopted or archived ones (D100, D-2)', async () => {
    const db = await seeded();
    await chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-brown');
    expect(resolveInForce('prep-hollandaise', [KITCHEN], await loadCulinaryData(db))).toMatchObject({ status: 'resolved', formulationId: 'f-hollandaise-brown', via: 'choice' });
    await updateRecord<Formulation>(db, 'formulations', 'f-hollandaise-lemon', { adoptedRevisionId: null });
    await expect(chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-lemon')).rejects.toThrow(/no adopted revision/);
    await updateRecord<Formulation>(db, 'formulations', 'f-hollandaise-classic', { archivedAt: '2026-12-01T00:00:00.000Z' });
    await expect(chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-classic')).rejects.toThrow(/archived/);
    // The earlier, valid choice stands.
    expect(resolveInForce('prep-hollandaise', [KITCHEN], await loadCulinaryData(db))).toMatchObject({ formulationId: 'f-hollandaise-brown' });
  });
});

describe('reading a formulation with no adopted revision (D100, D-2)', () => {
  it('reads its latest revision, marked as not adopted, and it is not in force', async () => {
    const db = await seeded();
    await updateRecord<Formulation>(db, 'formulations', 'f-pickle', { adoptedRevisionId: null });
    const view = (await preparationView(db, 'prep-pickle', KITCHEN))!;
    expect(view.inForce).toMatchObject({ status: 'unresolved', candidates: [] });
    expect(view.reading?.formulation.id).toBe('f-pickle');
    expect(view.revision?.id).toBe('f-pickle-r1');
    expect(view.isAdoptedRevision).toBe(false);
    expect(view.walk?.status).toBe('resolved');
    await expectIntegrity(db);
  });

  it('a formulation with no revision at all is still listed and readable, with nothing to walk', async () => {
    const db = await seeded();
    await updateRecord<Formulation>(db, 'formulations', 'f-pickle', { adoptedRevisionId: null });
    await db.formulationRevisions.where('formulationId').equals('f-pickle').delete();
    const view = (await preparationView(db, 'prep-pickle', KITCHEN))!;
    expect(view.formulations.map((s) => s.formulation.id)).toEqual(['f-pickle']);
    expect(view.revision).toBeNull();
    expect(view.walk).toBeNull();
    await expectIntegrity(db);
  });
});

describe('derived indexes (§8.4)', () => {
  it('know where an ingredient and a preparation are used', async () => {
    const db = await seeded();
    const stock = (await db.preparationUses.where('preparationId').equals('prep-stock').toArray()).map((u) => u.ownerId).sort();
    expect(stock).toEqual(['f-dressing', 'f-romesco-kitchen']);
    const almonds = (await db.ingredientUses.where('ingredientId').equals('ing-almond').toArray()).map((u) => u.ownerId).sort();
    expect(almonds).toEqual(['f-romesco-bistro', 'f-romesco-kitchen', 'f-romesco-own']);
    const mayo = await db.ingredientUses.where('ingredientId').equals('ing-mayo').toArray();
    expect(mayo.map((u) => [u.ownerKind, u.ownerId])).toEqual([['dish', 'dish-leeks']]);
  });

  it('incremental updates give exactly what a rebuild gives', async () => {
    const db = await seeded();
    // Adopt the kitchen romesco's earlier revision again, and archive the bistro's.
    await updateRecord<Formulation>(db, 'formulations', 'f-romesco-kitchen', { adoptedRevisionId: 'f-romesco-kitchen-r1' });
    await updateIndexesForFormulation(db, 'f-romesco-kitchen');
    await db.formulations.update('f-romesco-bistro', { adoptedRevisionId: null });
    await updateIndexesForFormulation(db, 'f-romesco-bistro');
    const incremental = { i: await sorted(db, 'ingredientUses'), p: await sorted(db, 'preparationUses') };
    await rebuildIndexes(db);
    expect({ i: await sorted(db, 'ingredientUses'), p: await sorted(db, 'preparationUses') }).toEqual(incremental);
  });
});

describe('backup round trip covers the culinary tables (criterion 6)', () => {
  it('restores every culinary record exactly, and rebuilds the indexes', async () => {
    const source = await seeded();
    const { blob, manifest } = await backupToBlob(source, { appVersion: 'test' });
    expect(manifest.counts).toMatchObject({ preparations: 8, formulations: 12, formulationRevisions: 13, dishes: 2, dishLines: 4 });
    for (const derived of DERIVED_TABLES) expect(manifest.counts).not.toHaveProperty(derived);
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, blob);
    for (const table of RECORD_TABLES) expect(await sorted(target, table), table).toEqual(await sorted(source, table));
    for (const table of DERIVED_TABLES) expect(await sorted(target, table), table).toEqual(await sorted(source, table));
    await expectIntegrity(target);
  });
});

describe('the integrity checker knows the culinary rules', () => {
  it('finds a line pointing at a missing preparation, a product of another ingredient and a foreign adopted revision', async () => {
    const db = await seeded();
    const revision = (await db.formulationRevisions.get('f-peppers-r1'))!;
    const content = structuredClone(revision.content);
    content.groups[0]!.lines[0]!.target = { kind: 'preparation', preparationId: 'prep-gone', formulationId: null };
    content.groups[0]!.lines[1]!.target = { kind: 'ingredient', ingredientId: 'ing-oil', productId: 'prod-mayo' };
    await db.formulationRevisions.put({ ...revision, content } as FormulationRevision);
    await db.formulations.update('f-stock', { adoptedRevisionId: 'f-peppers-r1' });
    const problems = (await checkIntegrity(db)).map((p) => p.problem);
    expect(problems).toContain('line l-pep: preparation prep-gone is missing');
    expect(problems).toContain('line l-pep-oil: product belongs to another ingredient');
    expect(problems).toContain('adopted revision belongs to another formulation');
  });
});

describe('schema upgrade (v1 → current)', () => {
  it('an S0 notebook opens under the current schema with everything kept, and the new tables empty', async () => {
    const { GusDatabase } = await import('./schema');
    const name = `gus-unit-upgrade-${crypto.randomUUID()}`;
    // An S0 notebook: only version 1 declared.
    const v1 = new GusDatabase(name, { maxVersion: 1 });
    await v1.open();
    expect(v1.verno).toBe(1);
    const dot = { deviceId: 'd1', counter: 1 };
    await v1.table('meta').put({ key: 'notebook', value: { notebookId: 'n1', epoch: 'e1', createdAt: '2026-12-01T00:00:00.000Z' } });
    await v1.table('settings').put({ id: 'units', key: 'units', value: 'metric', aggregateId: 'units', createdAt: 'x', updatedAt: 'x', deletedAt: null, deletedBy: null, epoch: 'e1', vv: { d1: 1 }, dot });
    await v1.close();

    const v2 = new GusDatabase(name);
    opened.push(v2);
    await v2.open();
    expect(v2.verno).toBe(SCHEMA_VERSION);
    expect((await v2.settings.get('units'))?.value).toBe('metric');
    expect(await v2.preparations.count()).toBe(0);
    await expectIntegrity(v2);
  });
});
