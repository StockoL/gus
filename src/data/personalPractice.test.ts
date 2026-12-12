/**
 * Personal practice (D123, schema v3): three states kept apart from disclosure
 * restriction, through fresh databases, the v2 → v3 upgrade, restoring a
 * schema 2 backup, backup round trips, repeated migration and editing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { canDisclose, type DisclosurePurpose } from '../domain/restriction/restriction';
import { restoreBackup } from './backup/restoreBackup';
import { backupToBlob } from './backup/writeBackup';
import { DATA_FILE, MANIFEST_FILE } from './backup/format';
import { setPersonalPractice } from './culinary';
import { readMepExport } from './mepImport/legacy/readMepExport';
import { mapMepV14 } from './mepImport/map';
import { sha256Hex } from './mediaStore';
import { fixFormulationV3, upgradeRows } from './rowFixes';
import { GusDatabase, SCHEMA_VERSION, type Formulation } from './schema';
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
const mepLegacy = (sourceCategory: string) => ({ sourceCategory, readiness: null, attributionText: null });

/** A formulation row as schema 2 stored it: no personalPractice. */
function v2Row(id: string, restriction: string, legacy: unknown): Record<string, unknown> {
  return { id, aggregateId: id, preparationId: 'p1', name: '', restriction, kitchenId: null, sourceRefs: [], derivedFrom: null, development: null, labelIds: [], note: '', batchLimit: null, adoptedRevisionId: null, archivedAt: null, legacy, createdAt: 'x', updatedAt: 'x', deletedAt: null, deletedBy: null, epoch: 'e1', vv: { d1: 1 }, dot: { deviceId: 'd1', counter: 1 } };
}

describe('the v3 row fix', () => {
  it('establishes personal practice only from Mep’s “Mine”, never from restriction or derivation', () => {
    expect(fixFormulationV3(v2Row('a', 'personal', mepLegacy('mine'))).personalPractice).toBe(true);
    expect(fixFormulationV3(v2Row('b', 'personal', null)).personalPractice).toBeNull(); // restriction alone establishes nothing
    expect(fixFormulationV3(v2Row('c', 'workplace', mepLegacy('house'))).personalPractice).toBeNull();
    expect(fixFormulationV3(v2Row('d', 'personal', mepLegacy('idea'))).personalPractice).toBeNull();
    expect(fixFormulationV3({ ...v2Row('e', 'unknown', null), derivedFrom: { formulationId: 'a', revisionId: null, relation: 'copy', note: '' } }).personalPractice).toBeNull();
  });

  it('is idempotent: repeating it changes nothing, and an existing value (including “no”) is kept', () => {
    const rows = [v2Row('a', 'personal', mepLegacy('mine')), { ...v2Row('b', 'personal', mepLegacy('mine')), personalPractice: false }];
    const once = upgradeRows('formulations', rows, 2);
    expect(upgradeRows('formulations', once, 2)).toEqual(once);
    expect(once.map((r) => (r as Formulation).personalPractice)).toEqual([true, false]);
    expect(rows[0]).not.toHaveProperty('personalPractice'); // input left alone
    expect(upgradeRows('formulations', rows, 3)).toEqual(rows); // nothing to do from the current schema
  });

  it('leaves restriction and change metadata exactly as they were', () => {
    const before = v2Row('a', 'workplace', mepLegacy('mine'));
    const after = upgradeRows('formulations', [before], 2)[0] as Record<string, unknown>;
    const { personalPractice, ...rest } = after;
    expect(personalPractice).toBe(true);
    expect(rest).toEqual(before);
  });
});

describe('databases and backups', () => {
  it('a fresh database is at the current schema (3 or later), and imported formulations carry all three states correctly', async () => {
    const db = await freshDatabase();
    opened.push(db);
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(3);
    const mapping = await mapMepV14(await readMepExport(new Uint8Array(readFileSync(join(__dirname, 'mepImport', 'fixtures', 'mep-v14-synthetic.zip')))));
    for (const f of mapping.records.formulations) expect(f.personalPractice).toBe(f.legacy?.sourceCategory === 'mine' ? true : null);
  });

  it('a schema 2 notebook upgrades through 3 (and the additive 4): the field added, restrictions and metadata unchanged', async () => {
    const name = `gus-unit-upgrade-${crypto.randomUUID()}`;
    const v2 = new GusDatabase(name, { maxVersion: 2 });
    await v2.open();
    expect(v2.verno).toBe(2);
    const rows = [v2Row('mine', 'workplace', mepLegacy('mine')), v2Row('personal-mark', 'personal', null), v2Row('house', 'unknown', mepLegacy('house'))];
    await v2.table('formulations').bulkPut(rows);
    await v2.close();

    const v3 = new GusDatabase(name);
    opened.push(v3);
    await v3.open();
    expect(v3.verno).toBe(SCHEMA_VERSION);
    const after = await v3.formulations.orderBy('id').toArray();
    expect(after.map((f) => [f.id, f.personalPractice, f.restriction])).toEqual([
      ['house', null, 'unknown'],
      ['mine', true, 'workplace'],
      ['personal-mark', null, 'personal'],
    ]);
    for (const f of after) expect(f.vv).toEqual({ d1: 1 });
  });

  it('keeps all three states through a backup and restore', async () => {
    const source = await seeded();
    await setPersonalPractice(source, 'f-romesco-own', true);
    await setPersonalPractice(source, 'f-romesco-bistro', false);
    const { blob } = await backupToBlob(source, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, blob);
    const states = Object.fromEntries((await target.formulations.toArray()).map((f) => [f.id, f.personalPractice]));
    expect([states['f-romesco-own'], states['f-romesco-bistro'], states['f-romesco-kitchen']]).toEqual([true, false, null]);
    await expectIntegrity(target);
  });

  it('restores a schema 2 backup through the same row fix', async () => {
    const source = await seeded();
    await source.formulations.update('f-peppers', { legacy: mepLegacy('mine') as Formulation['legacy'] });
    const files = unzipSync(new Uint8Array(await (await backupToBlob(source, { appVersion: 'test' })).blob.arrayBuffer()));
    // Make it what a schema 2 Gus wrote: no personalPractice, schemaVersion 2.
    const data = JSON.parse(strFromU8(files[DATA_FILE]!)) as { tables: { formulations: Record<string, unknown>[] } };
    for (const f of data.tables.formulations) delete f.personalPractice;
    const dataBytes = strToU8(JSON.stringify(data));
    const manifest = JSON.parse(strFromU8(files[MANIFEST_FILE]!));
    Object.assign(manifest, { schemaVersion: 2, data: { ...manifest.data, sha256: await sha256Hex(dataBytes), size: dataBytes.length } });
    const old = zipSync({ [MANIFEST_FILE]: strToU8(JSON.stringify(manifest)), [DATA_FILE]: dataBytes });

    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, old);
    const restored = await target.formulations.toArray();
    expect(restored.find((f) => f.id === 'f-peppers')?.personalPractice).toBe(true); // Mep's "Mine"
    expect(restored.filter((f) => f.id !== 'f-peppers').every((f) => f.personalPractice === null)).toBe(true); // never inferred from restriction
    expect(restored.map((f) => f.restriction).sort()).toEqual((await source.formulations.toArray()).map((f) => f.restriction).sort());
    await expectIntegrity(target);
  });

  it('the integrity checker refuses a formulation without a personal practice state', async () => {
    const db = await seeded();
    await db.formulations.update('f-peppers', { personalPractice: undefined as unknown as null });
    await expect(expectIntegrity(db)).rejects.toThrow('personal practice must be yes, no or not recorded');
  });
});

describe('editing personal practice', () => {
  it('changes no revision and no adoption, and moves the record’s version vector', async () => {
    const db = await seeded();
    const revisions = await db.formulationRevisions.count();
    const before = (await db.formulations.get('f-romesco-kitchen'))!;
    await setPersonalPractice(db, 'f-romesco-kitchen', true);
    const after = (await db.formulations.get('f-romesco-kitchen'))!;
    expect(after.personalPractice).toBe(true);
    expect(after.adoptedRevisionId).toBe(before.adoptedRevisionId);
    expect(await db.formulationRevisions.count()).toBe(revisions);
    expect(after.dot.counter).toBeGreaterThan(before.dot.counter);
    expect(Object.values(after.vv).reduce((a, b) => a + b, 0)).toBeGreaterThan(Object.values(before.vv).reduce((a, b) => a + b, 0));
    // Kitchen association and restriction are untouched: a formulation can be both kitchen and personal practice.
    expect([after.kitchenId, after.restriction]).toEqual([before.kitchenId, before.restriction]);
    await expectIntegrity(db);
  });

  it('setting the same value again writes nothing', async () => {
    const db = await seeded();
    await setPersonalPractice(db, 'f-romesco-own', true);
    const before = (await db.formulations.get('f-romesco-own'))!;
    await setPersonalPractice(db, 'f-romesco-own', true);
    expect((await db.formulations.get('f-romesco-own'))!.vv).toEqual(before.vv);
  });

  it('leaves every disclosure decision unchanged, for every purpose', async () => {
    const db = await seeded();
    const purposes: DisclosurePurpose[] = ['encrypted-continuity', 'share', 'publish', 'external-ai', 'external-ocr', 'external-transcription', 'diagnostics'];
    const decide = async () => {
      const payload = await db.formulations.toArray();
      return purposes.map((p) => canDisclose(payload, p, { continuityEnabled: true }));
    };
    const before = await decide();
    for (const value of [true, false, null]) {
      for (const f of await db.formulations.toArray()) await setPersonalPractice(db, f.id, value);
      expect(await decide()).toEqual(before);
    }
  });

  it('the disclosure rules never read personal practice', () => {
    const source = readFileSync(join(__dirname, '..', 'domain', 'restriction', 'restriction.ts'), 'utf8');
    expect(source).not.toMatch(/personalPractice/);
  });
});
