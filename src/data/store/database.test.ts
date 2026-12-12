import { describe, expect, it } from 'vitest';
import { freshDatabase } from '../testing';
import { assertJson, Database } from './database';

describe('values the storage core can keep exactly (F1)', () => {
  it('accepts text, numbers, true/false, null, lists and plain objects; drops undefined properties', async () => {
    expect(() => assertJson({ a: 'x', b: 1.5, c: [true, null, { d: [] }], e: undefined }, 'row')).not.toThrow();
    const db = await freshDatabase();
    await db.table('meta').put({ key: 'probe', value: { kept: 1, gone: undefined } });
    expect(await db.table('meta').get('probe')).toEqual({ key: 'probe', value: { kept: 1 } });
    await db.close();
  });

  it('refuses what JSON would change, naming where it is: dates, bytes, keys, maps, NaN, undefined in a list', async () => {
    const cases: [unknown, RegExp][] = [
      [{ at: new Date(0) }, /row\.at is a Date/],
      [{ iv: new Uint8Array(4) }, /row\.iv is a Uint8Array/],
      [{ m: new Map() }, /row\.m is a Map/],
      [{ n: Number.NaN }, /row\.n is NaN/],
      [{ list: [1, undefined] }, /row\.list\[1\] is undefined/],
      [{ f: () => 1 }, /row\.f is a function/],
    ];
    for (const [value, message] of cases) expect(() => assertJson(value, 'row')).toThrow(message);
    const db = await freshDatabase();
    await expect(db.table('meta').put({ key: 'probe', value: { iv: new Uint8Array(2) } })).rejects.toThrow('meta probe.value.iv is a Uint8Array');
    expect(await db.table('meta').get('probe')).toBeUndefined();
    await db.close();
  });
});

describe('upgrades (F1-7, F1-21)', () => {
  /** A small two-version database: version 2 adds a field to every row. */
  function twoVersions(name: string, maxVersion?: number) {
    const db = new Database(name, maxVersion === undefined ? {} : { maxVersion });
    db.version(1).stores({ items: 'id' });
    db.version(2)
      .stores({ items: 'id, size' })
      .upgrade(async (tx) => {
        for (const row of await tx.table<{ id: string; size?: string }>('items').toArray()) await tx.table('items').put({ ...row, size: 'large' });
      });
    return db;
  }
  const name = () => `gus-unit-upgrade-${crypto.randomUUID()}`;

  it('an older notebook gets a checked copy, then is upgraded in one step, and keeps its rows', async () => {
    const n = name();
    const older = twoVersions(n, 1);
    await older.table('items').put({ id: 'a' });
    await older.close();

    const newer = twoVersions(n);
    expect(await newer.table('items').toArray()).toEqual([{ id: 'a', size: 'large' }]);
    await Database.delete(n);
  });

  it('an older app refuses a newer notebook before reading anything in it', async () => {
    const n = name();
    const newer = twoVersions(n);
    await newer.table('items').put({ id: 'a', size: 'small' });
    await newer.close();

    const older = twoVersions(n, 1);
    await expect(older.table('items').toArray()).rejects.toMatchObject({ code: 'newer' });
    await Database.delete(n);
  });
});
