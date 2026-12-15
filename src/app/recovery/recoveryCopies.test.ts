import { describe, expect, it } from 'vitest';
import { describeRecoveryCopy, type RecoveryCopy } from './recoveryCopies';

const copy = (over: Partial<RecoveryCopy>): RecoveryCopy => ({ file: 'gus.before-import-1765540000000.sqlite', reason: 'import', madeAtMs: 1765540000000, storageVersion: null, databaseBytes: 2_345_678, reclaimableFiles: 3, reclaimableBytes: 12_400_000, ...over });

describe('describing a recovery copy (F2 W3)', () => {
  it('says what it is, its size, and exactly what removing it would free', () => {
    const d = describeRecoveryCopy(copy({}), null);
    expect(d.title).toBe('Before an import from Mep');
    expect(d.size).toBe('Notebook copy: 2.3 MB.');
    expect(d.media).toBe('Removing it would let the next cleanup free 3 photos or files (12.4 MB) that only it uses.');
    expect(d.removing).toMatch(/can’t go back to the notebook as it was then .* This can’t be undone\.$/);
  });

  it('says when nothing would be freed, and when it can’t be worked out', () => {
    expect(describeRecoveryCopy(copy({ reason: 'pre-upgrade', reclaimableFiles: 0, reclaimableBytes: 0 }), null).media).toMatch(/^Removing it would free no photos/);
    const unknown = describeRecoveryCopy(copy({ reclaimableFiles: null, reclaimableBytes: null }), 'Media can’t be counted: gus-staging-x.sqlite couldn’t be read.');
    expect(unknown.media).toBe('How much media removing it would free can’t be worked out now (Media can’t be counted: gus-staging-x.sqlite couldn’t be read).');
  });

  it('says what putting back does, and never calls it undoing an update or going back to an earlier version', () => {
    const earlier = describeRecoveryCopy(copy({ reason: 'restore' }), null);
    expect(earlier.putBackLabel).toBe('Put back this notebook');
    expect(earlier.puttingBack).toMatch(/^Your notebook goes back to how it was on .*The notebook you have now is kept here as a recovery copy\./);
    const upgrade = describeRecoveryCopy(copy({ reason: 'pre-upgrade', storageVersion: 9 }), null);
    expect(upgrade.putBackLabel).toBe('Put back and update it');
    expect(upgrade.puttingBack).toMatch(/before the update on .*, then this version of Gus updates it again\. .*doesn’t bring back how the earlier version worked/);
    for (const reason of ['pre-upgrade', 'restore', 'import', 'put-back'] as const) {
      const d = describeRecoveryCopy(copy({ reason }), null);
      expect(`${d.putBackLabel} ${d.puttingBack}`).not.toMatch(/undo|earlier version of Gus|go back to the earlier version|downgrade/i);
    }
  });

  it('never suggests removing a copy', () => {
    for (const reason of ['pre-upgrade', 'restore', 'import', 'put-back'] as const) {
      const text = Object.values(describeRecoveryCopy(copy({ reason, madeAtMs: 0 }), null)).join(' ');
      expect(text).not.toMatch(/old|should|recommend|free up space|clean up/i);
    }
  });
});

describe('recovery copies through the core', () => {
  it('a restore’s copy is listed with what only it uses, kept through cleanup, and removed only by name', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { addMedia } = await import('../../data/mediaStore');
    const { setSetting } = await import('../../data/records');
    const { freshDatabase, freshNotebook, seedDifficultCases, syntheticImage } = await import('../../data/testing');
    const { backUpNotebook, restoreNotebook } = await import('../backup/backup');
    const { engine } = await import('../../data/store/engine');
    const { listRecoveryCopies, removeRecoveryCopy } = await import('./recoveryCopies');

    // The backup restored over the notebook: another notebook, without its media.
    const dir = mkdtempSync(join(tmpdir(), 'gus-recovery-copies-'));
    const other = await freshDatabase();
    await setSetting(other, 'units', 'metric');
    const path = join(dir, 'other.zip');
    await backUpNotebook(other, 'test', async () => path);
    await other.delete();

    const db = await freshNotebook();
    await seedDifficultCases(db);
    await addMedia(db, syntheticImage(42, 50_000), { restriction: 'personal' });
    db.close();
    const outcome = await restoreNotebook(path);
    if (!outcome.ok) throw new Error(outcome.problem);
    rmSync(dir, { recursive: true, force: true });

    const copy = (await listRecoveryCopies()).copies.find((c) => c.file === outcome.recovery)!;
    expect(copy).toMatchObject({ reason: 'restore', reclaimableFiles: 1 });
    expect(copy.reclaimableBytes).toBeGreaterThanOrEqual(50_000);
    await engine().sweep(0);
    expect((await listRecoveryCopies()).copies.map((c) => c.file)).toContain(outcome.recovery);

    await expect(removeRecoveryCopy('gus.sqlite')).rejects.toMatchObject({ code: 'bad-name' });
    await removeRecoveryCopy(outcome.recovery);
    expect((await listRecoveryCopies()).copies.map((c) => c.file)).not.toContain(outcome.recovery);
    db.close();
  });

  it('puts a copy back after saving what is being typed: same notebook, new epoch and device, every record as it was, and the notebook it replaces kept', async () => {
    const { freshNotebook } = await import('../../data/testing');
    const { setSetting, readNotebookIdentity } = await import('../../data/records');
    const { backUpNotebook, restoreNotebook } = await import('../backup/backup');
    const { saveBeforeLeaving } = await import('../leaving');
    const { GusDatabase } = await import('../../data/schema');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { listRecoveryCopies, putBackRecoveryCopy } = await import('./recoveryCopies');

    const db = await freshNotebook();
    await setSetting(db, 'units', 'metric');
    const dir = mkdtempSync(join(tmpdir(), 'gus-put-back-'));
    const path = join(dir, 'b.zip');
    await backUpNotebook(db, 'test', async () => path);
    await setSetting(db, 'units', 'imperial'); // the notebook as it was before the restore says imperial
    const before = (await readNotebookIdentity(db))!;
    db.close();
    const restored = await restoreNotebook(path);
    if (!restored.ok) throw new Error(restored.problem);
    rmSync(dir, { recursive: true, force: true });

    // Typing not yet saved goes into the notebook being replaced, so the copy made now keeps it.
    const now = new GusDatabase(db.name);
    await now.open();
    const unsaved = saveBeforeLeaving(() => setSetting(now, 'typed', 'kept'));
    await expect(putBackRecoveryCopy('gus.before-restore-1.sqlite')).resolves.toEqual({ ok: false, message: expect.stringMatching(/no recovery copy/) });
    const outcome = await putBackRecoveryCopy(restored.recovery);
    unsaved();
    now.close();
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.recovery).toMatch(/^gus\.before-put-back-\d+\.sqlite$/);

    const back = new GusDatabase(db.name);
    await back.open();
    expect((await back.table('settings').get('units'))?.value).toBe('imperial');
    expect(await back.table('settings').get('typed')).toBeUndefined();
    const after = (await readNotebookIdentity(back))!;
    expect(after.notebookId).toBe(before.notebookId);
    expect(after.epoch).not.toBe(before.epoch);
    back.close();
    // The copy put back is now the notebook; the one it replaced (with the saved typing) is kept.
    const files = (await listRecoveryCopies()).copies.map((c) => c.file);
    expect(files).not.toContain(restored.recovery);
    expect(files).toContain(outcome.recovery);
    expect((await putBackRecoveryCopy(outcome.recovery)).ok).toBe(true);
    const again = new GusDatabase(db.name);
    await again.open();
    expect((await again.table('settings').get('typed'))?.value).toBe('kept');
    again.close();
  });
});
