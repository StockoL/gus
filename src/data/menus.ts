/**
 * Menus (W5.6; F2-Q1): name, type, days and services, restriction, and the
 * dishes on it: which, in which course, in what order. A menu, its dishes and
 * their section assignments are one aggregate (`aggregateId` = the menu; F9
 * C1); nothing moves between menus. Section assignments are kept by
 * `dishLineId` and are read-only until F5. Prices and GP targets are kept on
 * the menu's dishes and never shown (D152).
 *
 * Services: Gus has no service records before FPU, so a menu's recorded
 * services are kept as they are; the chef can set the menu back to "every
 * service", and nothing else.
 *
 * A dish newly put on a menu can't be archived; an archived dish already on a
 * menu stays, marked (W5.7). Taking a dish off a menu takes its section
 * assignments with it, in the same change, and undo brings both back.
 *
 * Tap counts: new menu 3 (New menu…, name, Create); add a dish 3 (Add a dish,
 * pick, Add); take one off 1 (and Undo); move 1; change course 2.
 */

import { loosen, type LooseningAssertion, type Restriction } from '../domain/restriction/restriction';
import type { Deleted } from './deletion';
import { assertionNow, type DishClassification } from './dishes';
import { checkListValues, LISTS } from './lists';
import { createRecord, tombstone, updateRecord } from './records';
import type { GusDatabase, Menu, MenuDish } from './schema';

export class MenuError extends Error {}

export async function createMenu(db: GusDatabase, input: { name: string; classification: DishClassification; kitchenId: string | null }): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new MenuError('A menu needs a name.');
  return db.transaction(async (db) => {
    const kitchenId = input.classification === 'workplace' ? input.kitchenId : null;
    if (kitchenId && !(await db.kitchens.get(kitchenId))) throw new MenuError('That kitchen no longer exists.');
    const assertion = input.classification === 'personal' ? await assertionNow(db) : null;
    return createRecord<Menu>(db, 'menus', { name, kitchenId, restriction: input.classification, typeId: null, status: 'coming-up', starts: null, ends: null, copiedFromId: null, days: [], serviceIds: [], archivedAt: null, restrictionAssertion: assertion });
  });
}

export type MenuFields = Pick<Menu, 'name' | 'kitchenId' | 'typeId' | 'days'> & { everyService: true };

async function liveMenu(db: GusDatabase, menuId: string): Promise<Menu> {
  const menu = await db.menus.get(menuId);
  if (!menu || menu.deletedAt) throw new MenuError('That menu no longer exists.');
  return menu;
}

export async function updateMenu(db: GusDatabase, menuId: string, fields: Partial<MenuFields>): Promise<void> {
  const { everyService, ...rest } = fields;
  const next: Partial<Menu> = { ...rest, ...(everyService ? { serviceIds: [] } : {}) };
  if (fields.name !== undefined) {
    next.name = fields.name.trim();
    if (!next.name) throw new MenuError('A menu needs a name.');
  }
  if (fields.days) {
    if (!fields.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) throw new MenuError('Days are Monday to Sunday.');
    next.days = [...new Set(fields.days)].sort();
  }
  await db.transaction(async (db) => {
    const menu = await liveMenu(db, menuId);
    if (next.kitchenId && !(await db.kitchens.get(next.kitchenId))) throw new MenuError('That kitchen no longer exists.');
    if (next.typeId) await checkListValues(db, LISTS.menuTypes, [next.typeId]);
    const changed = Object.entries(next).some(([key, value]) => JSON.stringify(menu[key as keyof Menu]) !== JSON.stringify(value));
    if (changed) await updateRecord<Menu>(db, 'menus', menuId, next);
  });
}

export async function setMenuRestriction(db: GusDatabase, menuId: string, requested: Restriction, assertion: LooseningAssertion | null): Promise<void> {
  await db.transaction(async (db) => {
    const menu = await liveMenu(db, menuId);
    if (menu.restriction === requested) return;
    const result = loosen(menu.restriction, requested, assertion);
    await updateRecord<Menu>(db, 'menus', menuId, { restriction: result.restriction, restrictionAssertion: result.assertion });
  });
}

async function dishesOn(db: GusDatabase, menuId: string): Promise<MenuDish[]> {
  return (await db.menuDishes.where('menuId').equals(menuId).toArray()).filter((m) => !m.deletedAt).sort((a, b) => a.order - b.order);
}

/** Puts a dish on the menu, last in its course. A dish already on it is refused (it would be two places). */
export async function addMenuDish(db: GusDatabase, menuId: string, dishId: string, courseId: string | null): Promise<string> {
  return db.transaction(async (db) => {
    await liveMenu(db, menuId);
    const dish = await db.dishes.get(dishId);
    if (!dish || dish.deletedAt) throw new MenuError('That dish no longer exists.');
    if (dish.archivedAt) throw new MenuError(`“${dish.name}” is archived.`);
    if (courseId) await checkListValues(db, LISTS.courses, [courseId]);
    const on = await dishesOn(db, menuId);
    if (on.some((m) => m.dishId === dishId)) throw new MenuError(`“${dish.name}” is already on this menu.`);
    const order = on.reduce((max, m) => Math.max(max, m.order), -1) + 1;
    return createRecord<MenuDish>(db, 'menuDishes', { menuId, dishId, courseId, order, price: null, targetGpPercent: null, aggregateId: menuId });
  });
}

export async function setMenuDishCourse(db: GusDatabase, menuDishId: string, courseId: string | null): Promise<void> {
  await db.transaction(async (db) => {
    const md = await db.menuDishes.get(menuDishId);
    if (!md || md.deletedAt) throw new MenuError('That dish is no longer on the menu.');
    if (courseId) await checkListValues(db, LISTS.courses, [courseId]);
    if (md.courseId !== courseId) await updateRecord<MenuDish>(db, 'menuDishes', menuDishId, { courseId });
  });
}

/** Moves a dish up (-1) or down (+1) among the menu's dishes in the same course. */
export async function moveMenuDish(db: GusDatabase, menuDishId: string, by: -1 | 1): Promise<void> {
  await db.transaction(async (db) => {
    const md = await db.menuDishes.get(menuDishId);
    if (!md || md.deletedAt) throw new MenuError('That dish is no longer on the menu.');
    const all = await dishesOn(db, md.menuId);
    const course = all.filter((m) => m.courseId === md.courseId);
    const at = course.findIndex((m) => m.id === menuDishId);
    const other = course[at + by];
    if (!other) return;
    // Whole-menu order rewritten as 0…n-1 with the two swapped, so equal orders never stick.
    const ids = all.map((m) => m.id);
    const a = ids.indexOf(md.id);
    const b = ids.indexOf(other.id);
    [ids[a], ids[b]] = [ids[b]!, ids[a]!];
    for (const [i, id] of ids.entries()) if (all.find((m) => m.id === id)!.order !== i) await updateRecord<MenuDish>(db, 'menuDishes', id, { order: i });
  });
}

/** Takes a dish off the menu, with its section assignments (one change). For undo, `undoDelete`. */
export async function removeMenuDish(db: GusDatabase, menuDishId: string): Promise<Deleted & { assignments: number }> {
  return db.transaction(async (db) => {
    const md = await db.menuDishes.get(menuDishId);
    if (!md || md.deletedAt) throw new MenuError('That dish is no longer on the menu.');
    const rows: Deleted['rows'] = [];
    const assignments = (await db.menuSectionAssignments.where('menuDishId').equals(menuDishId).toArray()).filter((a) => !a.deletedAt);
    for (const a of assignments) {
      await tombstone(db, 'menuSectionAssignments', a.id);
      rows.push({ table: 'menuSectionAssignments', id: a.id });
    }
    await tombstone(db, 'menuDishes', menuDishId);
    rows.push({ table: 'menuDishes', id: menuDishId });
    return { rows, assignments: assignments.length };
  });
}
