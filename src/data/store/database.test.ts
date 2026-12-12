import { describe, expect, it } from 'vitest';
import { freshDatabase } from '../testing';
import { assertJson, ConflictError, Database } from './database';

/**
 * F1-17: a transaction's decision rests on what it read. When another writer
 * changes any of that before the commit, the storage core refuses the commit,
 * and the transaction is decided again from fresh reads: the first attempt's
 * writes are never replayed. The other writer here is the outer database,
 * whose writes commit at once, between the transaction's reads and its commit.
 */
describe('interleaved writers: decisions are made again from fresh reads (F1-17)', () => {
  type Meta = { key: string; value: unknown };

  it('a record read and then changed by another writer: decided again, the first attempt’s writes dropped', async () => {
    const db = await freshDatabase();
    const meta = db.table<Meta>('meta');
    await meta.put({ key: 'count', value: 1 });
    let runs = 0;
    await db.transaction(async (tx) => {
      runs++;
      const row = await tx.table<Meta>('meta').get('count');
      if (runs === 1) await meta.put({ key: 'count', value: 10 });
      await tx.table<Meta>('meta').put({ key: 'count', value: (row!.value as number) + 1 });
      if (runs === 1) await tx.table<Meta>('meta').put({ key: 'first-attempt-only', value: true });
    });
    expect(runs).toBe(2);
    expect((await meta.get('count'))!.value).toBe(11);
    expect(await meta.get('first-attempt-only')).toBeUndefined();
    await db.close();
  });

  it('a record read as absent and then created by another writer: decided again', async () => {
    const db = await freshDatabase();
    const meta = db.table<Meta>('meta');
    let runs = 0;
    await db.transaction(async (tx) => {
      runs++;
      const existing = await tx.table<Meta>('meta').get('claim');
      if (runs === 1) await meta.put({ key: 'claim', value: 'other window' });
      if (!existing) await tx.table<Meta>('meta').put({ key: 'claim', value: 'this window' });
    });
    expect(runs).toBe(2);
    expect((await meta.get('claim'))!.value).toBe('other window');
    await db.close();
  });

  it('a query’s membership: a row added to the table after the read makes the decision stale', async () => {
    const db = await freshDatabase();
    const meta = db.table<Meta>('meta');
    await meta.put({ key: 'n-a', value: 1 });
    let runs = 0;
    await db.transaction(async (tx) => {
      runs++;
      const all = await tx.table<Meta>('meta').filter((r) => r.key.startsWith('n-')).toArray();
      if (runs === 1) await meta.put({ key: 'n-b', value: 2 });
      await tx.table<Meta>('meta').put({ key: 'total', value: all.reduce((sum, r) => sum + (r.value as number), 0) });
    });
    expect(runs).toBe(2);
    expect((await meta.get('total'))!.value).toBe(3);
    await db.close();
  });

  it('a notebook that keeps changing: refused with nothing written, never a stale decision', async () => {
    const db = await freshDatabase();
    const meta = db.table<Meta>('meta');
    await meta.put({ key: 'count', value: 0 });
    let runs = 0;
    const attempt = db.transaction(async (tx) => {
      runs++;
      const row = await tx.table<Meta>('meta').get('count');
      await meta.put({ key: 'count', value: runs * 100 });
      await tx.table<Meta>('meta').put({ key: 'count', value: (row!.value as number) + 1 });
      await tx.table<Meta>('meta').put({ key: 'stale', value: true });
    });
    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    expect((await meta.get('count'))!.value).toBe(runs * 100);
    expect(await meta.get('stale')).toBeUndefined();
    await db.close();
  });
});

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
