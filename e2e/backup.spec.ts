import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from './app';
import { openApp } from './helpers';

test.describe('backing up and checking the backup', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 390, 'one width is enough for this journey');

  test('backs up, then proves the saved file can be restored; a damaged copy is refused', async ({ page }, testInfo) => {
    // Use the download path (as on iOS), not the desk's save-file picker.
    await page.addInitScript(() => {
      delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    });
    await openApp(page, '/settings');

    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Back up now' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^gus-backup-\d{4}-\d{2}-\d{2}\.zip$/);
    await expect(page.getByRole('status').filter({ hasText: 'Backup downloaded' })).toBeVisible();
    const saved = testInfo.outputPath('backup.zip');
    await download.saveAs(saved);

    await page.locator('section[aria-labelledby="backups"] input[type="file"]').setInputFiles(saved);
    await expect(page.getByRole('status').filter({ hasText: 'is complete and can be restored' })).toBeVisible();

    // Change the records without updating the manifest, as damage or tampering would, and check again.
    const files = unzipSync(readFileSync(saved));
    files['data.json'] = strToU8(strFromU8(files['data.json']!).replace('"tables"', '"tables" '));
    const damagedPath = testInfo.outputPath('damaged.zip');
    writeFileSync(damagedPath, zipSync({ 'manifest.json': files['manifest.json']!, 'data.json': files['data.json']! }));
    await page.locator('section[aria-labelledby="backups"] input[type="file"]').setInputFiles(damagedPath);
    await expect(page.getByRole('alert').filter({ hasText: 'can’t be trusted' })).toBeVisible();
  });
});
