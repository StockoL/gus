import { readFileSync, writeFileSync } from 'node:fs';
import { expect, invoke, test, type Page } from './app';
import { openApp, restoreFixture } from './helpers';

/**
 * F9 checkpoint 2: checked transfer between two real installations, each with
 * its own data folder and storage core (the chef's tablet and desk). The test
 * build answers the file dialogs from a queue (test_choose_next); everything
 * after the answer is what the release build runs. Synthetic data only.
 */

const transfer = (page: Page) => page.locator('section[aria-labelledby="transfer"]');
const captureButton = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Capture' });

async function capture(page: Page, text: string): Promise<void> {
  await openApp(page, '/');
  await captureButton(page).click();
  await dialog(page).getByRole('textbox', { name: 'What do you want to keep?' }).fill(text);
  await dialog(page).getByRole('button', { name: 'Keep' }).click();
}

/** Receives a package that moves authority here: Gus starts again on the received notebook. */
async function receiveAndRestart(page: Page, path: string): Promise<void> {
  await openApp(page, '/settings');
  await invoke(page, 'test_choose_next', { path });
  await Promise.all([page.waitForEvent('load', { timeout: 60_000 }), transfer(page).getByRole('button', { name: 'Receive a package' }).click()]);
  await expect(transfer(page).getByRole('status').filter({ hasText: /Received on .*: editing is on this device now\. Type this code on the other device to confirm: [A-Z2-9]{6}\./ })).toBeVisible({ timeout: 30_000 });
}

test.describe('checked transfer between two devices (F9)', () => {
  test('hands over, captures while read-only, confirms by code, sends captures, refuses a damaged package, and hands back', async ({ page, devices }, testInfo) => {
    test.setTimeout(6 * 60_000);
    let tablet = page;
    await restoreFixture(tablet, 'scaling');

    // Before the first handover on this device, the notice about private transfer; nothing is handed over without it.
    await openApp(tablet, '/settings');
    await expect(transfer(tablet).getByRole('button', { name: 'Hand over editing' })).toBeDisabled();
    await expect(transfer(tablet)).toContainText('It isn’t encrypted, and Gus can’t check whose device receives it');
    await transfer(tablet).getByRole('button', { name: 'I understand: packages are for my own devices' }).click();

    // Hand over: read-only from now.
    const evening = testInfo.outputPath('evening.gus-transfer');
    await invoke(tablet, 'test_choose_next', { path: evening });
    await transfer(tablet).getByRole('button', { name: 'Hand over editing' }).click();
    await expect(tablet.getByRole('status').filter({ hasText: 'This device is read-only now' })).toBeVisible();
    await openApp(tablet, '/library');
    await expect(tablet.getByRole('status').filter({ hasText: 'Read-only on this device' })).toBeVisible();

    // Read-only still consults, searches and works out quantities (device-local), as of the handover (U-3).
    await tablet.locator('#library-filter').fill('dill');
    await expect(tablet.locator('section.search-results')).toContainText('Dill oil');
    await openApp(tablet, '/library');
    await tablet.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /^Dill oil/ }).click();
    await expect(tablet.getByRole('heading', { level: 2, name: 'Dill oil' })).toBeVisible();
    await tablet.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
    await expect(tablet.getByRole('list', { name: 'Ingredients' })).toContainText('800g');
    // An edit that couldn't be saved is refused before anything is typed.
    await tablet.getByRole('link', { name: 'Edit', exact: true }).first().click();
    await expect(tablet.getByRole('status').filter({ hasText: 'Nothing here can be saved until editing returns' })).toBeVisible();

    // At work the tablet still captures: kept on the device, for later.
    await capture(tablet, 'Plating idea from service');
    await expect(tablet.getByRole('status').filter({ hasText: 'Kept on this device: “Plating idea from service”' })).toBeVisible();
    // It can be reread and corrected before it joins the notebook (U-3).
    await openApp(tablet, '/inbox');
    await tablet.getByRole('list', { name: 'Kept on this device' }).getByRole('link', { name: /Plating idea from service/ }).click();
    await expect(tablet.locator('.capture-page__words')).toHaveText('Plating idea from service');
    await tablet.getByRole('button', { name: 'Edit…' }).click();
    await tablet.getByRole('dialog', { name: 'Edit capture' }).getByLabel('What was kept').fill('Plating idea from service: smaller plate');
    await tablet.getByRole('dialog', { name: 'Edit capture' }).getByRole('button', { name: 'Save' }).click();
    await expect(tablet.locator('.capture-page__words')).toHaveText('Plating idea from service: smaller plate');
    const captures = testInfo.outputPath('captures.gus-transfer');
    await openApp(tablet, '/settings');
    await expect(transfer(tablet)).toContainText('1 capture is waiting on this device');
    await invoke(tablet, 'test_choose_next', { path: captures });
    await transfer(tablet).getByRole('button', { name: 'Send captures' }).click();
    await expect(tablet.getByRole('status').filter({ hasText: 'Saved the waiting captures' })).toBeVisible();

    // The desk: a package damaged on the way is refused, and the desk is unchanged.
    let desk = await devices.switchTo('other');
    const damaged = testInfo.outputPath('damaged.gus-transfer');
    const bytes = Buffer.from(readFileSync(evening));
    bytes[Math.floor(bytes.length / 2)]! ^= 0xff;
    writeFileSync(damaged, bytes);
    await openApp(desk, '/settings');
    await invoke(desk, 'test_choose_next', { path: damaged });
    await transfer(desk).getByRole('button', { name: 'Receive a package' }).click();
    await expect(transfer(desk).getByRole('alert')).toBeVisible({ timeout: 30_000 });
    await expect(transfer(desk).getByRole('status').first()).toContainText('This device edits the notebook.');

    // The desk receives the real one and shows the code; then the captures, without moving authority.
    await receiveAndRestart(desk, evening);
    const code = (await transfer(desk).getByTestId('transfer-code').textContent())!;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    await invoke(desk, 'test_choose_next', { path: captures });
    await transfer(desk).getByRole('button', { name: 'Receive a package' }).click();
    await expect(desk.getByRole('status').filter({ hasText: 'Added 1 capture from captures.gus-transfer to the Inbox' })).toBeVisible({ timeout: 30_000 });
    await openApp(desk, '/inbox');
    await expect(desk.getByText('Plating idea from service: smaller plate').first()).toBeVisible();

    // The tablet confirms with the desk's code.
    tablet = await devices.switchTo('main');
    await openApp(tablet, '/settings');
    await transfer(tablet).getByLabel('Code shown on the other device').fill(code.toLowerCase());
    await transfer(tablet).getByRole('button', { name: 'Confirm' }).click();
    await expect(tablet.getByRole('status').filter({ hasText: 'Confirmed: the other device has the notebook' })).toBeVisible();

    // The desk hands back.
    desk = await devices.switchTo('other');
    await openApp(desk, '/settings');
    await transfer(desk).getByRole('button', { name: 'I understand: packages are for my own devices' }).click();
    const morning = testInfo.outputPath('morning.gus-transfer');
    await invoke(desk, 'test_choose_next', { path: morning });
    await transfer(desk).getByRole('button', { name: 'Hand over editing' }).click();
    await expect(desk.getByRole('status').filter({ hasText: 'This device is read-only now' })).toBeVisible();

    // The tablet edits again; its capture is in the notebook once, and no longer waiting.
    tablet = await devices.switchTo('main');
    await receiveAndRestart(tablet, morning);
    await expect(transfer(tablet).getByRole('status').first()).toContainText('This device edits the notebook.');
    await expect(transfer(tablet)).not.toContainText('waiting on this device');
    await openApp(tablet, '/inbox');
    await expect(tablet.getByRole('listitem').filter({ hasText: 'Plating idea from service' })).toHaveCount(1);
    await expect(tablet.getByRole('status').filter({ hasText: 'Read-only on this device' })).toHaveCount(0);
  });

  test('restoring an earlier backup and starting again never gives a device that handed over its authority back (U-2)', async ({ page, app }, testInfo) => {
    test.setTimeout(4 * 60_000);
    await restoreFixture(page, 'scaling');
    await openApp(page, '/settings');
    const backup = testInfo.outputPath('earlier.zip');
    await invoke(page, 'test_choose_next', { path: backup });
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Backup saved as earlier.zip' })).toBeVisible();

    await transfer(page).getByRole('button', { name: 'I understand: packages are for my own devices' }).click();
    await invoke(page, 'test_choose_next', { path: testInfo.outputPath('away.gus-transfer') });
    await transfer(page).getByRole('button', { name: 'Hand over editing' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'This device is read-only now' })).toBeVisible();

    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await invoke(page, 'test_choose_next', { path: backup });
    await Promise.all([page.waitForEvent('load', { timeout: 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
    await expect(page.getByRole('status').filter({ hasText: 'Restoring never brings editing with it' })).toBeVisible({ timeout: 30_000 });
    const size = page.viewportSize();
    const again = await app.relaunch();
    if (size) await again.setViewportSize(size);
    await openApp(again, '/settings');
    await expect(transfer(again).getByRole('status').first()).toContainText('Read-only: editing was handed over');
    await openApp(again, '/library');
    await expect(again.getByRole('status').filter({ hasText: 'Read-only on this device' })).toBeVisible();
  });
});
