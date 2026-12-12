import { afterEach, describe, expect, it } from 'vitest';
import { createRecord, ensureNotebook } from './records';
import type { DeviceMeta, GusDatabase, Setting } from './schema';
import { engine } from './store/engine';
import { freshDatabase } from './testing';

/**
 * Device identity (F1-8, CONTINUITY.md §4): it belongs to this installation,
 * whose identity the storage core keeps outside every database. A notebook
 * that arrives from another installation gets a device of this one's own.
 */
let db: GusDatabase;
afterEach(async () => db?.delete());

const device = async (db: GusDatabase) => (await db.meta.get('device'))?.value as DeviceMeta;

describe('device identity', () => {
  it('is created once, names this installation, and stays the same', async () => {
    db = await freshDatabase();
    const { installationId } = await engine().installation();
    const first = await ensureNotebook(db);
    expect(first.device.installationId).toBe(installationId);
    await createRecord<Setting>(db, 'settings', { id: 'a', key: 'a', value: 1 });
    db.close();
    await db.open();
    const again = await ensureNotebook(db);
    expect(again.device.deviceId).toBe(first.device.deviceId);
    expect(again.device.counter).toBe(1);
  });

  it('a notebook from another installation gets a new device here, never the other one’s', async () => {
    db = await freshDatabase();
    await db.meta.put({ key: 'device', value: { deviceId: 'theirs', counter: 57, installationId: 'another-installation' } });
    const { device: mine } = await ensureNotebook(db);
    expect(mine.deviceId).not.toBe('theirs');
    expect(mine.counter).toBe(0);
    const id = await createRecord<Setting>(db, 'settings', { id: 'b', key: 'b', value: 1 });
    expect((await db.settings.get(id))?.dot).toEqual({ deviceId: mine.deviceId, counter: 1 });
  });

  it('a device record from before F1 (no installation) is claimed by the first installation to open it', async () => {
    db = await freshDatabase();
    await db.meta.put({ key: 'device', value: { deviceId: 'mine-before-f1', counter: 3 } });
    const { device: claimed } = await ensureNotebook(db);
    expect(claimed).toEqual({ deviceId: 'mine-before-f1', counter: 3, installationId: (await engine().installation()).installationId });
    expect(await device(db)).toEqual(claimed);
  });
});
