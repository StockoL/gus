import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, invoke, test } from './app';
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
});
