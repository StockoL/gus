/**
 * Menus from Mep (F2-Q1, W4.2; GUS_MIGRATION §4.3).
 *
 * The menu-rich backup here is NOT made by Mep: it is Mep's own v14 fixture
 * with menus added by this test (synthetic names), to cover what the
 * historical fixtures don't (several menus, every restriction, "No kitchen",
 * services, copies, and every kind of orphan). Mep's behaviour checked:
 * which components a section prepares for a menu (Mep menus.ts →
 * menuComponentsForSection read assignments by section, each naming the
 * component of its dish line).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../../data/backup/restoreBackup';
import { backupToBlob } from '../../data/backup/writeBackup';
import { readMepExport, type MepRow } from '../../data/mepImport/legacy/readMepExport';
import { mapMepV14 } from '../../data/mepImport/map';
import { verifyRestrictions } from '../../data/mepImport/restrictions';
import { GusDatabase } from '../../data/schema';
import { emptyDatabase, expectIntegrity, freshNotebook } from '../../data/testing';
import { mepFixture } from '../../../tests/setup/fixtures';
import { importMepBackup } from './importMepBackup';

const dir = mkdtempSync(join(tmpdir(), 'gus-mep-menus-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => (db.name === 'gus' ? db.close() : db.delete())));
});

const KITCHEN = '522815b6-6b30-4927-be88-18fc3b3d24cb';
const MENU = 'd1a8d758-0822-47ed-b95d-5dee357fb84c'; // the fixture's own menu (workplace)
const LEEKS = '80676a17-521e-468d-bde2-ab1c05fbf02f'; // workplace dish
const CRUDO = '6fe19e03-e5c3-41f9-b783-fd774cb1934d'; // the chef's own dish
const MENU_DISH = 'c7a3a8d0-c1a0-4d33-b73f-fb891c89c808';
const at = '2026-12-02T10:00:00.000Z';
const row = (id: string, fields: MepRow): MepRow => ({ ...fields, id, createdAt: at, updatedAt: at });

/** The v14 fixture with menus added: returns the zip's path and the rows added. */
function menuRichBackup(): string {
  const files = unzipSync(new Uint8Array(readFileSync(mepFixture('14'))));
  const data = JSON.parse(strFromU8(files['data.json']!)) as { tables: Record<string, MepRow[]> };
  const t = data.tables;
  const service = String(t.services![0]!.id);
  const section = String(t.sections![0]!.id);
  const leekLine = t.dishComponents!.find((l) => l.dishId === LEEKS && typeof l.componentId === 'string')!;
  // The chef's own dish has no lines in the fixture: give it one, on the chef's own component.
  const ownComponent = t.components!.find((c) => !c.workplace) ?? t.components![0]!;
  const crudoLine = row('line-crudo', { dishId: CRUDO, componentId: String(ownComponent.id), ingredientId: null, productId: null, quantityPerPortion: null, prepNote: '', inPrep: null, order: 0 });
  t.dishComponents!.push(crudoLine);
  t.menus!.push(
    row('menu-own', { kitchenId: 'none', workplace: false, name: 'Supper club', typeId: null, status: 'coming-up', starts: '2027-01-08', ends: null, copiedFromId: MENU, days: [], serviceIds: [service] }),
    row('menu-unknown', { kitchenId: KITCHEN, workplace: null, name: 'Set lunch', typeId: null, status: 'past', starts: null, ends: '2026-11-30', copiedFromId: null, days: [1, 2], serviceIds: [] }),
  );
  t.menuDishes!.push(
    row('md-own', { menuId: 'menu-own', dishId: CRUDO, courseId: null, order: 0, price: 900, targetGpPercent: 70 }),
    row('md-unknown', { menuId: 'menu-unknown', dishId: LEEKS, courseId: null, order: 0, price: null, targetGpPercent: null }),
    row('md-no-dish', { menuId: MENU, dishId: 'dish-gone', courseId: null, order: 1, price: 1200, targetGpPercent: null }),
    row('md-no-menu', { menuId: 'menu-gone', dishId: LEEKS, courseId: null, order: 0, price: null, targetGpPercent: null }),
  );
  t.menuSectionAssignments!.push(
    row('a-own', { menuDishId: 'md-own', dishLineId: String(crudoLine.id), componentId: crudoLine.componentId ?? null, ingredientId: crudoLine.ingredientId ?? null, sectionId: section }),
    row('a-unknown', { menuDishId: 'md-unknown', dishLineId: String(leekLine.id), componentId: leekLine.componentId, ingredientId: null, sectionId: section }),
    row('a-other-dish', { menuDishId: MENU_DISH, dishLineId: String(crudoLine.id), componentId: crudoLine.componentId ?? null, ingredientId: null, sectionId: section }),
    row('a-no-menu-dish', { menuDishId: 'md-gone', dishLineId: String(leekLine.id), componentId: leekLine.componentId, ingredientId: null, sectionId: section }),
  );
  files['data.json'] = strToU8(JSON.stringify(data));
  const path = join(dir, `menu-rich-${crypto.randomUUID()}.zip`);
  writeFileSync(path, zipSync(files));
  return path;
}

describe('menus from Mep (F2-Q1)', () => {
  it('maps every menu, menu dish and assignment, keeping orphans as legacy and never loosening', async () => {
    const backup = await readMepExport(new Uint8Array(readFileSync(menuRichBackup())));
    const mapping = await mapMepV14(backup);
    const { menus, menuDishes, menuSectionAssignments, dishLines } = mapping.records;

    expect(Object.fromEntries(menus.map((m) => [m.id, m.restriction]))).toEqual({ [MENU]: 'workplace', 'menu-own': 'personal', 'menu-unknown': 'unknown' });
    expect(menus.find((m) => m.id === 'menu-own')).toMatchObject({ kitchenId: null, status: 'coming-up', starts: '2027-01-08', copiedFromId: MENU, days: [] });
    expect(menus.find((m) => m.id === MENU)).toMatchObject({ kitchenId: KITCHEN, status: 'on-now', days: [3, 4, 5, 6, 7] });
    expect(menuDishes.map((d) => d.id).sort()).toEqual([MENU_DISH, 'md-own', 'md-unknown'].sort());
    expect(menuDishes.find((d) => d.id === 'md-own')).toMatchObject({ menuId: 'menu-own', dishId: CRUDO, price: 900, targetGpPercent: 70 });

    // Orphans: kept whole, linked to what exists, in the import map; never guessed.
    const orphans = mapping.legacy.filter((l) => l.reason === 'orphan');
    expect(Object.fromEntries(orphans.map((l) => [l.sourceId, l.related]))).toEqual({
      'fixture-orphan-assignment': { kind: 'menuDish', id: MENU_DISH },
      'md-no-dish': { kind: 'menu', id: MENU },
      'md-no-menu': { kind: 'dish', id: LEEKS },
      'a-other-dish': { kind: 'menuDish', id: MENU_DISH },
      'a-no-menu-dish': null,
    });
    for (const o of orphans) {
      expect(o.temporary).toBe(false);
      expect(mapping.importMap.find((m) => m.mepTable === o.sourceTable && m.mepId === o.sourceId)).toMatchObject({ gusKind: 'legacyRecords', gusId: o.id });
    }
    expect(orphans.find((o) => o.sourceId === 'md-no-menu')!.restriction).toBe('unknown');
    expect(mapping.accounting.menuDishes).toEqual({ 'fully-mapped': 3, legacy: 2 });
    expect(mapping.accounting.menuSectionAssignments).toEqual({ 'fully-mapped': 3, legacy: 3 });

    // Mep's behaviour: per section, the components a menu dish's assignments name are those of its Gus dish lines.
    const mepAssignments = backup.tables.menuSectionAssignments!.filter((a) => menuSectionAssignments.some((g) => g.id === a.id));
    for (const a of mepAssignments) {
      const gus = menuSectionAssignments.find((g) => g.id === a.id)!;
      const line = dishLines.find((l) => l.id === gus.dishLineId)!;
      const menuDish = menuDishes.find((d) => d.id === gus.menuDishId)!;
      expect(line.dishId).toBe(menuDish.dishId);
      const component = line.target.kind === 'preparation' ? line.target.preparationId : null;
      expect(component).toBe(a.componentId ?? null);
      expect(gus.sectionId).toBe(a.sectionId);
    }

    const restrictions = verifyRestrictions(backup, mapping);
    expect(restrictions.looser).toEqual([]);
    expect(mapping.summary.restrictions.looser).toEqual([]);
  });

  it('imports end to end, passes integrity, and round-trips through a Gus backup without loss', async () => {
    const db = await freshNotebook();
    opened.push(db);
    const outcome = await importMepBackup(db, menuRichBackup());
    expect(outcome.kind).toBe('imported');
    await expectIntegrity(db);
    expect(await db.menus.count()).toBe(3);
    expect(await db.menuDishes.count()).toBe(3);
    expect(await db.menuSectionAssignments.count()).toBe(3);

    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, new Uint8Array(await (await backupToBlob(db, { appVersion: 'test' })).blob.arrayBuffer()));
    for (const table of ['menus', 'menuDishes', 'menuSectionAssignments', 'legacyRecords'] as const) {
      const ids = async (d: GusDatabase) => ((await d.table(table).toArray()) as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
      expect(await ids(target), table).toEqual(await ids(db));
    }
    await expectIntegrity(target);
  });
});
