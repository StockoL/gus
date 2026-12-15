/**
 * The native notebook fixtures (H3): synthetic Gus backups, made by Gus's own
 * data layer (build.ts) and restored by the end-to-end journeys through
 * Settings → Restore from a backup, as the chef restores one.
 *
 * Writing them (after a change to the content or to the backup format):
 *   $env:GUS_WRITE_FIXTURES = '1'; npx vitest run tests/fixtures/notebooks
 * Every run checks the committed files: each is a complete Gus backup at the
 * current schema that restores, passes the deep integrity check and holds
 * what its manifest says.
 *
 * `v6/` keeps the same fixtures as written at schema 6, before v7 (D169): older
 * Gus backups, restored through the upgrade path. Never rewritten.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { restoreBackupFile, writeBackupFile } from '../../../src/data/backup/fileBackup';
import { checkIntegrity } from '../../../src/data/integrity';
import { loadCulinaryData } from '../../../src/data/culinary';
import { GusDatabase, SCHEMA_VERSION } from '../../../src/data/schema';
import { freshNotebook } from '../../../src/data/testing';
import { resolveInForce } from '../../../src/domain/formulations/inForce';
import { buildNotebook, type NotebookSpec } from './build';
import { COMPOSITION } from './composition';
import { KITCHEN_NOTEBOOK } from './kitchen';
import { LIBRARY } from './library';
import { STATES } from './states';
import { SCALING } from './scaling';

export const FIXTURES: Record<string, { spec: NotebookSpec; purpose: string }> = {
  library: { spec: LIBRARY, purpose: 'Library reading, editing and design journeys: varied preparations, formulations in force, nested preparations, dishes, a product and a menu' },
  composition: { spec: COMPOSITION, purpose: 'Composition sweep and resize continuity: long culinary names, substantial methods, a Library list that scrolls' },
  kitchen: { spec: KITCHEN_NOTEBOOK, purpose: 'Composition refinement (W7b): the library notebook with sixteen drafts not adopted, so the collection is judged with drafts in realistic numbers' },
  scaling: { spec: SCALING, purpose: 'Working quantities (F2-S): an exact, approximate and range anchor, fixed, adjust and not-scalable lines, a nested preparation line, a recipe without a yield, and a dish with amounts per portion' },
  states: { spec: STATES, purpose: 'Formulation-in-force states of a notebook kept in Gus: nothing recorded, a draft, a choice needed, experimental, chosen, personal practice' },
};

const dir = __dirname;
const WRITE = process.env.GUS_WRITE_FIXTURES === '1';

interface Manifest {
  fixture: string;
  purpose: string;
  madeBy: string;
  synthetic: true;
  schemaVersion: number;
  counts: Record<string, number>;
}

describe.runIf(WRITE)('writing the native fixtures', () => {
  for (const [name, { spec, purpose }] of Object.entries(FIXTURES)) {
    it(`writes ${name}.zip`, async () => {
      const db = await freshNotebook();
      const built = await buildNotebook(db, spec);
      await writeBackupFile(db, join(dir, `${name}.zip`), { appVersion: 'fixture' });
      db.close();
      const manifest: Manifest = { fixture: `${name}.zip`, purpose, madeBy: 'tests/fixtures/notebooks/notebooks.test.ts (GUS_WRITE_FIXTURES=1)', synthetic: true, schemaVersion: SCHEMA_VERSION, counts: built.counts };
      writeFileSync(join(dir, `${name}.manifest.json`), `${JSON.stringify(manifest, null, 2)}\n`);
    }, 120_000);
  }
});

describe('the committed native fixtures', () => {
  for (const name of Object.keys(FIXTURES)) {
    it(`${name}.zip restores, passes the deep integrity check and holds what its manifest says`, async () => {
      const manifest = JSON.parse(readFileSync(join(dir, `${name}.manifest.json`), 'utf8')) as Manifest;
      expect(manifest.synthetic).toBe(true);
      expect(manifest.schemaVersion).toBe(SCHEMA_VERSION);
      const staging = new GusDatabase(`gus-staging-fixture-${name}-${crypto.randomUUID()}`);
      await staging.open();
      try {
        await restoreBackupFile(staging, join(dir, `${name}.zip`), { newEpoch: true });
        expect(await checkIntegrity(staging, { deep: true })).toEqual([]);
        for (const [table, count] of Object.entries(manifest.counts)) {
          const live = (await staging.table(table).toArray()).filter((r: { deletedAt?: string | null }) => !r.deletedAt);
          expect(live.length, table).toBe(count);
        }
        // Only Gus's own kinds of change: nothing in a native fixture came from an import.
        expect((await staging.formulationRevisions.toArray()).every((r) => r.changeKind !== 'import')).toBe(true);
        expect((await staging.formulationChoices.toArray()).every((c) => c.madeBy === 'chef')).toBe(true);
      } finally {
        staging.close();
        await GusDatabase.delete(staging.name);
      }
    }, 60_000);
  }

  it('states.zip holds each formulation-in-force state it is meant to', async () => {
    const staging = new GusDatabase(`gus-staging-fixture-states-${crypto.randomUUID()}`);
    await staging.open();
    try {
      await restoreBackupFile(staging, join(dir, 'states.zip'));
      const data = await loadCulinaryData(staging);
      const kitchenId = (await staging.kitchens.toArray())[0]!.id;
      const preparations = await staging.preparations.toArray();
      const status = (name: string) => {
        const preparation = preparations.find((p) => p.name === name)!;
        return resolveInForce(preparation.id, [kitchenId], data);
      };
      // Created, never adopted: no formulation can be used yet.
      expect(status('Nothing recorded yet')).toMatchObject({ status: 'unresolved', reason: 'none-eligible', candidates: [] });
      // A draft never displaces the adopted revision.
      expect(status('Draft not adopted')).toMatchObject({ status: 'resolved', via: 'single-candidate' });
      expect(status('Two house dressings')).toMatchObject({ status: 'unresolved', reason: 'several' });
      expect((status('Two house dressings') as { candidates: unknown[] }).candidates).toHaveLength(2);
      // Adopted but experimental: offered, never used automatically.
      expect(status('Experimental dressing')).toMatchObject({ status: 'unresolved', reason: 'none-eligible' });
      expect(status('Chosen dressing')).toMatchObject({ status: 'resolved', via: 'choice' });
      expect(status('My own dressing')).toMatchObject({ status: 'resolved', via: 'single-candidate' });
    } finally {
      staging.close();
      await GusDatabase.delete(staging.name);
    }
  });
});

describe('older Gus backups (schema 6) restore through the v7 upgrade (D169)', () => {
  // The fixtures that existed at schema 6 (later ones, such as kitchen, have no v6 copy).
  for (const name of ['library', 'composition', 'states']) {
    it(`v6/${name}.zip restores at the current schema, unchanged in content, with nothing made by the upgrade`, async () => {
      const manifest = JSON.parse(readFileSync(join(dir, 'v6', `${name}.manifest.json`), 'utf8')) as Manifest;
      expect(manifest.schemaVersion).toBe(6);
      const staging = new GusDatabase(`gus-staging-fixture-v6-${name}-${crypto.randomUUID()}`);
      await staging.open();
      try {
        await restoreBackupFile(staging, join(dir, 'v6', `${name}.zip`), { newEpoch: true });
        expect(await checkIntegrity(staging, { deep: true })).toEqual([]);
        for (const [table, count] of Object.entries(manifest.counts)) {
          const live = (await staging.table(table).toArray()).filter((r: { deletedAt?: string | null }) => !r.deletedAt);
          expect(live.length, table).toBe(count);
        }
        // A notebook kept in Gus had nothing for the retired rule to decide: the upgrade makes no records.
        expect((await staging.formulationChoices.toArray()).every((c) => c.madeBy === 'chef')).toBe(true);
        expect((await staging.sources.toArray()).some((s) => s.id.startsWith('v7-'))).toBe(false);
        expect((await staging.formulations.toArray()).some((f) => 'legacy' in f)).toBe(false);
      } finally {
        staging.close();
        await GusDatabase.delete(staging.name);
      }
    }, 60_000);
  }
});
