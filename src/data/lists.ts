/**
 * Editable lists (DECISION 16): preparation types, tags, courses, menu types.
 * Never hard-coded: the values are `listValues` records the chef adds to by
 * typing a new one. Read by the `list` index, so only the list wanted is read.
 */

import { namesMatch } from '../domain/ingredients/names';
import { createRecord } from './records';
import type { GusDatabase, ListValue } from './schema';

export const LISTS = {
  preparationTypes: 'preparation-types',
  tags: 'tags',
  courses: 'courses',
  menuTypes: 'menu-types',
} as const;

export type ListName = (typeof LISTS)[keyof typeof LISTS];

export class ListError extends Error {}

/** A list's values in order, hidden ones left out. Read-only. */
export async function listValues(db: GusDatabase, list: ListName): Promise<ListValue[]> {
  const rows = await db.listValues.where('list').equals(list).toArray();
  return rows.filter((v) => !v.deletedAt && !v.hidden).sort((a, b) => a.order - b.order || a.value.localeCompare(b.value, 'en-GB'));
}

/** The value with this name in the list (matched as a chef means it), or a new one. Returns its id. */
export async function findOrAddListValue(db: GusDatabase, list: ListName, value: string): Promise<string> {
  const clean = value.trim();
  if (!clean) throw new ListError('Give it a name.');
  return db.transaction(async (db) => {
    const rows = (await db.listValues.where('list').equals(list).toArray()).filter((v) => !v.deletedAt);
    const existing = rows.find((v) => namesMatch(v.value, clean));
    if (existing) return existing.id;
    const order = rows.reduce((max, v) => Math.max(max, v.order), 0) + 1;
    return createRecord<ListValue>(db, 'listValues', { list, kitchenId: null, value: clean, order, hidden: false });
  });
}

/** Refuses ids that aren't values of `list` (a value deleted in another window, say). */
export async function checkListValues(db: GusDatabase, list: ListName, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const rows = await db.listValues.bulkGet([...ids]);
  if (rows.some((v) => !v || v.deletedAt || v.list !== list)) throw new ListError('One of those values is no longer in the list.');
}
