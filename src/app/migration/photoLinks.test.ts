/**
 * Plating and label photos after a Mep import (F2 W4): each link names a media
 * record, a plating photo is never less restricted than its dish, and a label
 * photo is always workplace. The integrity check catches a broken link.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { checkIntegrity } from '../../data/integrity';
import type { GusDatabase } from '../../data/schema';
import { expectIntegrity, freshNotebook } from '../../data/testing';
import { mepFixture } from '../../../tests/setup/fixtures';
import { importMepBackup } from './importMepBackup';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.close()));
});

describe('photo links after a Mep import', () => {
  it('plating and label photos resolve with the right restriction, and a broken link is reported', async () => {
    const db = await freshNotebook();
    opened.push(db);
    expect((await importMepBackup(db, mepFixture('14'))).kind).toBe('imported');
    await expectIntegrity(db);

    const plated = (await db.dishes.toArray()).filter((d) => d.platingPhotoId);
    expect(plated.length).toBeGreaterThan(0);
    for (const dish of plated) {
      const photo = await db.mediaRecords.get(dish.platingPhotoId!);
      expect(photo, dish.id).toBeDefined();
      if (dish.restriction === 'workplace') expect(photo!.restriction).toBe('workplace');
    }
    const labelled = (await db.products.toArray()).filter((p) => p.labelPhotoId);
    for (const product of labelled) {
      const photo = await db.mediaRecords.get(product.labelPhotoId!);
      expect(photo).toMatchObject({ restriction: 'workplace', inherentlyWorkplace: true });
    }

    // Broken links are reported, never silently accepted.
    const dish = plated[0]!;
    await db.dishes.update(dish.id, { platingPhotoId: 'photo-gone' });
    const product = (await db.products.toArray())[0]!;
    await db.products.update(product.id, { labelPhotoId: dish.platingPhotoId });
    const own = (await db.mediaRecords.toArray()).find((m) => !m.inherentlyWorkplace)!;
    await db.mediaRecords.update(own.id, { restriction: 'personal' });
    const other = (await db.dishes.toArray()).find((d) => d.id !== dish.id)!;
    await db.dishes.update(other.id, { restriction: 'workplace', platingPhotoId: own.id });
    const problems = (await checkIntegrity(db)).map((p) => `${p.table} ${p.problem}`);
    expect(problems).toContain('dishes plating photo photo-gone is missing');
    expect(problems).toContain('dishes its plating photo is less restricted than the dish');
    expect(problems.some((p) => p.startsWith('products '))).toBe(true);
  });
});
