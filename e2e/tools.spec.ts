import { expect, test } from './app';
import { openApp } from './helpers';

test.describe('testing tools (device checks)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 390, 'one width is enough for this journey');

  // Each wait names its step, so an intermittent failure says where it happened (one, unattributed, was
  // seen on 2 Dec 2026: "toBeVisible … element(s) not found"; S1 report, addendum 6).
  test('fills with synthetic media, backs up and checks it, removes it, and runs the continuity probe', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    });
    await openApp(page, '/dev/tools');
    await page.getByRole('button', { name: 'Add 25 × 1 MB' }).click();
    await expect(page.getByLabel('Results log')).toContainText('Add 25 × 1 MB: added', { timeout: 30_000 });
    await expect(page.getByText(/25 synthetic files, 25\.0 MB/), 'step 1: the 25 files are counted').toBeVisible();

    // Back up and check it, with timings shown.
    await openApp(page, '/settings');
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Back up now' }).click();
    const download = await downloading;
    await expect(page.getByRole('status').filter({ hasText: /Backup downloaded in \d+\.\d s: \d+ records and 25 media files/ }), 'step 2: the backup reports its download').toBeVisible();
    const saved = testInfo.outputPath('synthetic.zip');
    await download.saveAs(saved);
    await page.locator('section[aria-labelledby="backups"] input[type="file"]').setInputFiles(saved);
    await expect(page.getByRole('status').filter({ hasText: /complete and can be restored \(checked in \d+\.\d s\)/ }), 'step 3: the saved backup checks as complete').toBeVisible({ timeout: 30_000 });

    // Remove it all again.
    await openApp(page, '/dev/tools');
    await page.getByRole('button', { name: 'Remove all synthetic media' }).click();
    await expect(page.getByLabel('Results log')).toContainText('25 removed');
    await expect(page.getByText(/^0 synthetic files/), 'step 4: the files are gone').toBeVisible();

    // P1: the key survives a reload (the closest automation gets to closing the app; the device check closes it for real).
    await page.getByRole('button', { name: 'Time unlocking' }).click();
    await expect(page.getByLabel('Results log')).toContainText(/PBKDF2 600,000 iterations: \d+ ms/);
    await page.getByRole('button', { name: 'Make and store a key' }).click();
    await expect(page.getByLabel('Results log')).toContainText('Make and store a protected key: stored');
    await page.reload();
    await page.getByRole('button', { name: 'Check the stored key' }).click();
    await expect(page.getByLabel('Results log')).toContainText('PASS');
    await page.getByRole('button', { name: 'Remove the key' }).click();
    await expect(page.getByLabel('Results log')).toContainText('removed');
  });
  test('Settings shows which build is running (commit and build time)', async ({ page }) => {
    await openApp(page, '/settings');
    await expect(page.getByTestId('build-id')).toHaveText(/^\S+ \d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
  });
});
