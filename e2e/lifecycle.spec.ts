import { execFileSync } from 'node:child_process';
import { expect, invoke, test } from './app';
import { holdStores, keysArrive, openApp } from './helpers';

type Moment = { wall: number; up: number; boot: string };

/**
 * Clocks on Windows (W7.1, W7.2). This checks the app's two clocks against
 * each other and against Windows' own start count. Real sleep, reboots and
 * clock changes need the machine itself and are recorded as outstanding.
 */
test.describe('clocks', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'one window is enough');

  test('time since start agrees with the wall clock within a second, and names this start of Windows', async ({ page }) => {
    await openApp(page, '/settings');
    const a = await invoke<Moment>(page, 'moment');
    await page.waitForTimeout(1500);
    const b = await invoke<Moment>(page, 'moment');
    expect(b.boot).toBe(a.boot);
    expect(b.up - a.up).toBeGreaterThanOrEqual(1400);
    expect(Math.abs(b.wall - a.wall - (b.up - a.up))).toBeLessThan(1000);
    // The start's name is Windows' own count, the same for every process, so it survives the app being killed.
    const out = execFileSync('reg', ['query', String.raw`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management\PrefetchParameters`, '/v', 'BootId'], { encoding: 'utf8', windowsHide: true });
    const bootId = Number.parseInt(/BootId\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(out)![1]!, 16);
    expect(a.boot).toBe(`w${bootId}`);
    // Time since start is time since Windows started, not since the app did.
    expect(a.up).toBeGreaterThan(60_000);
  });
});

test.describe('closing', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'one window is enough');

  test('closing the window waits for typing still being saved; it is there when Gus opens again', async ({ page, context, app }) => {
    await openApp(page, '/library');
    await page.getByRole('button', { name: 'New preparation…' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New preparation' });
    await dialog.getByLabel('Name').fill('Closing test (synthetic)');
    await dialog.getByRole('button', { name: 'Create and edit' }).click();
    await expect(page).toHaveURL(/\/library\/edit\//);
    const address = new URL(page.url()).pathname;
    await page.getByLabel('New ingredient').focus();
    await keysArrive(page);

    // The save can't finish yet (as if the disk were slow): the typing is unsaved when the window is closed.
    const release = await holdStores(context, ['formulationDrafts', 'formulations']);
    await page.keyboard.type('300ml cream');
    await page.keyboard.press('Tab');
    await expect(page.locator('.editor-bar__status')).toHaveText('Saving…');
    void invoke(page, 'test_close_window', { label: 'main' }).catch(() => undefined);
    // The window stays while its save is waiting...
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => document.visibilityState).catch(() => 'gone')).not.toBe('gone');
    // ...and goes as soon as it's done (the page says so), not after the 5 s limit kept for a page that
    // never answers; the app then quits by itself, having closed the notebook.
    await release();
    await expect.poll(() => app.child.exitCode, { timeout: 2500, intervals: [100] }).not.toBeNull();

    const again = await app.relaunch();
    await again.goto(address);
    await expect(again.locator('.editor-line:not([data-ready]) .editor-line__text').first()).toHaveValue('300ml cream');
  });
});
