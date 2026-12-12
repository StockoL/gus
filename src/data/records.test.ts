import { afterEach, describe, expect, it } from 'vitest';
import { checkIntegrity } from './integrity';
import { createRecord, ensureNotebook, getSetting, liveRecords, RecordError, setSetting, tombstone, updateRecord } from './records';
import { GusDatabase, type Setting } from './schema';
import { expectIntegrity, freshDatabase } from './testing';

let db: GusDatabase;
afterEach(async () => db?.delete());

describe('notebook and device identity', () => {
  it('is created once and kept', async () => {
    db = await freshDatabase();
    const first = await ensureNotebook(db);
    const second = await ensureNotebook(db);
    expect(second.notebook).toEqual(first.notebook);
    expect(second.device.deviceId).toBe(first.device.deviceId);
  });

  it('refuses to open a database that isn’t Gus’s', () => {
    expect(() => new GusDatabase('mep')).toThrow(/only opens its own/);
  });
});

describe('change metadata (§8.2)', () => {
  it('every change gets a new dot from this device and moves the version vector on', async () => {
    db = await freshDatabase();
    const { device, notebook } = await ensureNotebook(db);
    const id = await createRecord<Setting>(db, 'settings', { id: 'units', key: 'units', value: 'metric' });
    const created = (await db.settings.get(id))!;
    expect(created).toMatchObject({ aggregateId: id, epoch: notebook.epoch, deletedAt: null, dot: { deviceId: device.deviceId, counter: 1 }, vv: { [device.deviceId]: 1 } });

    await updateRecord<Setting>(db, 'settings', id, { value: 'imperial' });
    const updated = (await db.settings.get(id))!;
    expect(updated.dot.counter).toBe(2);
    expect(updated.vv[device.deviceId]).toBe(2);
    expect(updated.createdAt).toBe(created.createdAt);
    await expectIntegrity(db);
  });

  it('metadata can’t be overwritten through a change', async () => {
    db = await freshDatabase();
    const id = await createRecord<Setting>(db, 'settings', { id: 'a', key: 'a', value: 1 });
    await updateRecord(db, 'settings', id, { value: 2, epoch: 'forged', vv: {} } as never);
    const row = (await db.settings.get(id))!;
    expect(row.epoch).not.toBe('forged');
    expect(Object.keys(row.vv)).toHaveLength(1);
    await expectIntegrity(db);
  });

  it('deletion is a tombstone with the change that made it', async () => {
    db = await freshDatabase();
    const id = await createRecord<Setting>(db, 'settings', { id: 'a', key: 'a', value: 1 });
    await tombstone(db, 'settings', id);
    const row = (await db.settings.get(id))!;
    expect(row.deletedAt).not.toBeNull();
    expect(row.deletedBy).toEqual(row.dot);
    expect(await liveRecords(db, 'settings')).toEqual([]);
    await expect(updateRecord<Setting>(db, 'settings', id, { value: 2 })).rejects.toThrow(RecordError);
    await expectIntegrity(db);
  });

  it('a deleted setting set again continues its history instead of starting a new one', async () => {
    db = await freshDatabase();
    await setSetting(db, 'theme', 'dark');
    await tombstone(db, 'settings', 'theme');
    expect(await getSetting(db, 'theme', 'auto')).toBe('auto');
    await setSetting(db, 'theme', 'light');
    const row = (await db.settings.get('theme'))!;
    expect(row.deletedAt).toBeNull();
    expect(row.dot.counter).toBe(3);
    expect(await getSetting(db, 'theme', 'auto')).toBe('light');
    await expectIntegrity(db);
  });

  it('a failed operation leaves no partial change behind', async () => {
    db = await freshDatabase();
    await expect(
      db.transaction(async (db) => {
        await createRecord<Setting>(db, 'settings', { id: 'a', key: 'a', value: 1 });
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await db.settings.count()).toBe(0);
    expect((await ensureNotebook(db)).device.counter).toBe(0);
  });
});

describe('the integrity checker reports what’s wrong', () => {
  it('finds a record without a dot; the storage core refuses a tombstone without its change', async () => {
    db = await freshDatabase();
    const id = await createRecord<Setting>(db, 'settings', { id: 'a', key: 'a', value: 1 });
    const row = (await db.settings.get(id))!;
    await db.settings.put({ ...row, dot: { deviceId: '', counter: 0 } });
    await expect(db.settings.put({ ...row, id: 'b', key: 'b', deletedAt: new Date().toISOString(), deletedBy: null })).rejects.toThrow('deletion without the change');
    const problems = (await checkIntegrity(db)).map((p) => `${p.id}: ${p.problem}`);
    expect(problems).toEqual(['a: no change dot']);
  });

  it('checks every record’s change metadata in the core, by integrity’s rules, in key order', async () => {
    db = await freshDatabase();
    const ids = ['c', 'd', 'e', 'f'];
    for (const id of ids) await createRecord<Setting>(db, 'settings', { id, key: id, value: 1 });
    const row = async (id: string) => (await db.settings.get(id))!;
    await db.settings.put({ ...(await row('c')), aggregateId: '', epoch: '' });
    await db.settings.put({ ...(await row('d')), createdAt: '' });
    await db.settings.put({ ...(await row('e')), vv: { other: 3 } });
    const problems = (await checkIntegrity(db)).map((p) => `${p.id}: ${p.problem}`);
    expect(problems).toEqual(['c: no aggregate', 'c: no epoch', 'd: missing timestamps', 'e: version vector doesn’t include its own change']);
  });
});
