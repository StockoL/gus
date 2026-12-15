import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, invoke, openAnotherWindow, test } from './app';
import { openApp } from './helpers';

/**
 * Backups through the native dialogs. The test build answers the dialog from
 * a queue (test_choose_next) so no dialog appears; everything after the
 * answer is what the release build runs, including the rule that the core
 * may only use a path the chef chose, once (src-tauri/src/files.rs).
 */
test.describe('backing up and checking the backup', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 390, 'one width is enough for this journey');

  test('backs up, then proves the saved file can be restored; a damaged copy is refused', async ({ page }, testInfo) => {
    await openApp(page, '/settings');
    const saved = testInfo.outputPath('backup.zip');

    await invoke(page, 'test_choose_next', { path: saved });
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Backup saved as backup\.zip in \d+\.\d s/ })).toBeVisible();
    expect(existsSync(saved)).toBe(true);

    await invoke(page, 'test_choose_next', { path: saved });
    await page.getByRole('button', { name: 'Check a saved backup' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'backup.zip is complete and can be restored' })).toBeVisible();

    // Change the records without updating the manifest, as damage or tampering would, and check again.
    const files = unzipSync(readFileSync(saved));
    files['data.json'] = strToU8(strFromU8(files['data.json']!).replace('"tables"', '"tables" '));
    const damagedPath = testInfo.outputPath('damaged.zip');
    writeFileSync(damagedPath, zipSync({ 'manifest.json': files['manifest.json']!, 'data.json': files['data.json']! }));
    await invoke(page, 'test_choose_next', { path: damagedPath });
    await page.getByRole('button', { name: 'Check a saved backup' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'damaged.zip can’t be trusted' })).toBeVisible();
  });

  test('cancelling the dialog does nothing and says nothing', async ({ page }) => {
    await openApp(page, '/settings');
    await invoke(page, 'test_choose_next', { path: null });
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByRole('button', { name: 'Back up now' })).toBeEnabled();
    await expect(page.locator('section[aria-labelledby="backups"] [role="status"], section[aria-labelledby="backups"] [role="alert"]')).toHaveCount(0);
  });

  test('the page can only write or read a file the chef chose, and each choice works once', async ({ page }, testInfo) => {
    await openApp(page, '/settings');
    const unchosen = testInfo.outputPath('unchosen.zip');
    const chosen = testInfo.outputPath('chosen.zip');
    const attempt = (op: 'writeBackup' | 'readBackup', path: string) =>
      page.evaluate(
        async ([op, path]) => {
          const request =
            op === 'writeBackup'
              ? { name: 'gus', out: path, tables: [], mediaTable: 'mediaRecords', mediaField: 'blobHash', blobsTable: 'blobs', metaTable: 'meta', appVersion: 't', schemaVersion: 1, createdAt: '2026-01-01T00:00:00Z' }
              : { path, maxSchema: 99, tables: [] };
          try {
            await (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke('store', { message: { op, request } });
            return 'ok';
          } catch (error) {
            return (error as { code?: string }).code ?? String(error);
          }
        },
        [op, path] as const,
      );

    expect(await attempt('writeBackup', unchosen)).toBe('not-chosen');
    expect(existsSync(unchosen)).toBe(false);
    expect(await attempt('readBackup', unchosen)).toBe('not-chosen');

    await invoke(page, 'test_choose_next', { path: chosen });
    expect(await invoke(page, 'choose_file', { purpose: 'saveBackup', suggestedName: 'x.zip' })).toBe(chosen);
    // The choice is used by the first message only (whatever it does with it), never again.
    expect(await attempt('writeBackup', chosen)).not.toBe('not-chosen');
    expect(await attempt('writeBackup', chosen)).toBe('not-chosen');
  });

  test('restores a backup over the notebook: it starts again on the backup, with a new epoch, and keeps the old one', async ({ page }, testInfo) => {
    await openApp(page, '/settings');
    const notebookMeta = () => invoke<{ json: { value: { notebookId: string; epoch: string } } } | null>(page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'notebook' } });
    const saved = testInfo.outputPath('restore.zip');
    await invoke(page, 'test_choose_next', { path: saved });
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup saved as restore.zip' })).toBeVisible();
    const before = (await notebookMeta())!.json.value;

    // With another window open, the restore is refused and nothing changes.
    const other = await openAnotherWindow(page.context());
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await invoke(page, 'test_choose_next', { path: saved });
    await page.getByRole('button', { name: 'Choose backup and restore' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Nothing was changed. Close Gus’s other windows first' })).toBeVisible();
    expect((await notebookMeta())!.json.value).toEqual(before);
    const label = await other.evaluate(() => (window as unknown as { __TAURI_INTERNALS__: { metadata: { currentWindow: { label: string } } } }).__TAURI_INTERNALS__.metadata.currentWindow.label);
    await invoke(page, 'test_close_window', { label });
    await expect.poll(() => invoke<string[]>(page, 'plugin:window|get_all_windows')).toEqual(['main']);

    // On its own, it restores; the app starts again and says what happened.
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await invoke(page, 'test_choose_next', { path: saved });
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
    await expect(page.getByRole('status').filter({ hasText: /Restored from restore\.zip: \d+ records and 0 media files\. The notebook as it was before is kept on this computer as gus\.before-restore-\d+\.sqlite\./ })).toBeVisible();
    const after = (await notebookMeta())!.json.value;
    expect(after.notebookId).toBe(before.notebookId);
    expect(after.epoch).not.toBe(before.epoch);
    const about = await invoke<{ dataFolder: string }>(page, 'about');
    
    expect(readdirSync(about.dataFolder).filter((n) => /^gus\.before-restore-\d+\.sqlite$/.test(n))).toHaveLength(1);
    expect(readdirSync(about.dataFolder)).not.toContain('switch.json');
  });

  test('puts back a recovery copy after confirming: cancel changes nothing, another window refuses it, and the notebook it replaces is kept', async ({ page }, testInfo) => {
    await openApp(page, '/settings');
    const notebookMeta = async () => (await invoke<{ json: { value: { notebookId: string; epoch: string } } } | null>(page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'notebook' } }))!.json.value;
    const about = await invoke<{ dataFolder: string }>(page, 'about');
    const files = (pattern: RegExp) => readdirSync(about.dataFolder).filter((n) => pattern.test(n));
    // A recovery copy to put back: the notebook as it was before a restore.
    const saved = testInfo.outputPath('put-back.zip');
    await invoke(page, 'test_choose_next', { path: saved });
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup saved as put-back.zip' })).toBeVisible();
    const original = await notebookMeta();
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await invoke(page, 'test_choose_next', { path: saved });
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
    await expect(page.getByRole('status').filter({ hasText: /^Restored from put-back\.zip/ })).toBeVisible();
    const [copyFile] = files(/^gus\.before-restore-\d+\.sqlite$/);
    expect(copyFile).toBeTruthy();
    const restored = await notebookMeta();

    const copy = page.locator('#recovery-copies').locator('..').getByRole('listitem').filter({ hasText: 'Before a restore' });
    // Cancelling changes nothing.
    await copy.getByRole('button', { name: 'Put back…' }).click();
    await expect(copy.getByRole('status')).toContainText('Your notebook goes back to how it was on');
    await copy.getByRole('button', { name: 'Keep my notebook as it is' }).click();
    await expect(copy.getByRole('button', { name: 'Put back…' })).toBeFocused();
    expect(await notebookMeta()).toEqual(restored);

    // With another window open, it is refused and nothing changes.
    const other = await openAnotherWindow(page.context());
    await copy.getByRole('button', { name: 'Put back…' }).click();
    await copy.getByRole('button', { name: 'Put back this notebook' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Nothing was changed. Close Gus’s other windows first' })).toBeVisible();
    expect(await notebookMeta()).toEqual(restored);
    expect(files(/^gus\.before-restore-\d+\.sqlite$/)).toEqual([copyFile]);
    const label = await other.evaluate(() => (window as unknown as { __TAURI_INTERNALS__: { metadata: { currentWindow: { label: string } } } }).__TAURI_INTERNALS__.metadata.currentWindow.label);
    await invoke(page, 'test_close_window', { label });
    await expect.poll(() => invoke<string[]>(page, 'plugin:window|get_all_windows')).toEqual(['main']);

    // On its own, it is put back; Gus starts again on it and says so.
    await copy.getByRole('button', { name: 'Put back…' }).click();
    await Promise.all([page.waitForEvent('load'), copy.getByRole('button', { name: 'Put back this notebook' }).click()]);
    await expect(page.getByRole('status').filter({ hasText: /^Your notebook is back as it was on .*kept on this computer as a recovery copy\./ })).toBeVisible();
    const after = await notebookMeta();
    expect(after.notebookId).toBe(original.notebookId);
    expect([original.epoch, restored.epoch]).not.toContain(after.epoch);
    expect(files(/^gus\.before-restore-\d+\.sqlite$/)).toEqual([]);
    expect(files(/^gus\.before-put-back-\d+\.sqlite$/)).toHaveLength(1);
    expect(readdirSync(about.dataFolder)).not.toContain('switch.json');
    await expect(page.locator('#recovery-copies').locator('..').getByRole('listitem').filter({ hasText: 'Before a recovery copy was put back' })).toBeVisible();
  });
});
