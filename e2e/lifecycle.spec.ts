import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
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

test.describe('renderer recovery (Windows)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'one window is enough');

  /** Ends the window's page process, as a crash would (found through the debugging connection). */
  async function killRenderers(browser: import('@playwright/test').Browser): Promise<number> {
    const cdp = await browser.newBrowserCDPSession();
    const { processInfo } = (await cdp.send('SystemInfo.getProcessInfo')) as { processInfo: { type: string; id: number }[] };
    const renderers = processInfo.filter((p) => p.type === 'renderer');
    for (const r of renderers) process.kill(r.id);
    await cdp.detach().catch(() => undefined);
    return renderers.length;
  }

  /** The window's page as a fresh connection sees it (after a crash, the old page object stays crashed). */
  async function freshPage(port: number) {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = browser.contexts()[0]!.pages()[0]!;
    return { page, close: () => browser.close() };
  }

  test('a page whose process dies reopens by itself with what was saved, three times a minute; then the window says so', async ({ page, app }) => {
    await openApp(page, '/settings');
    await invoke(page, 'store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key: 'e2e-before-crash', value: 'kept' } }] } } });

    let watched = page;
    let browser = app.browser;
    const opened: (() => Promise<void>)[] = [];
    for (let i = 1; i <= 3; i++) {
      const crashed = new Promise<void>((r) => watched.once('crash', () => r()));
      expect(await killRenderers(browser), `crash ${i}`).toBeGreaterThan(0);
      await crashed;
      const fresh = await freshPage(app.port);
      opened.push(fresh.close);
      await expect(fresh.page.getByRole('heading', { name: 'Settings', level: 1 }), `reopened after crash ${i}`).toBeVisible({ timeout: 15_000 });
      const kept = await invoke<{ json: { value: string } } | null>(fresh.page, 'store', { message: { op: 'get', name: 'gus', table: 'meta', key: 'e2e-before-crash' } });
      expect(kept?.json.value, `crash ${i}`).toBe('kept');
      watched = fresh.page;
      browser = fresh.page.context().browser()!;
    }

    // A fourth time within the minute: it stops reopening, and says so instead of looping or showing nothing.
    const crashed = new Promise<void>((r) => watched.once('crash', () => r()));
    await killRenderers(browser);
    await crashed;
    const last = await freshPage(app.port);
    opened.push(last.close);
    await expect(last.page.getByRole('heading', { name: 'Gus stopped working in this window' })).toBeVisible({ timeout: 15_000 });
    for (const close of opened) await close().catch(() => undefined);
  });
});

test.describe('background jobs (Windows)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'one window is enough');

  test('checking stored files runs in the background, finds a damaged file, and says so', async ({ page }) => {
    await openApp(page, '/dev/tools');
    await page.getByRole('button', { name: 'Add 25 × 1 MB' }).click();
    await expect(page.getByLabel('Results log')).toContainText('Add 25 × 1 MB: added', { timeout: 30_000 });

    await openApp(page, '/settings');
    await page.getByRole('button', { name: 'Check stored files' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'All 25 files checked: none is damaged.' })).toBeVisible({ timeout: 30_000 });

    // Damage one stored file on disk, as a failing drive might, and check again.
    const { dataFolder } = await invoke<{ dataFolder: string }>(page, 'about');
    const { readdirSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const sub = readdirSync(join(dataFolder, 'media')).find((d) => d !== 'tmp')!;
    const file = readdirSync(join(dataFolder, 'media', sub))[0]!;
    writeFileSync(join(dataFolder, 'media', sub, file), 'damaged');
    await page.getByRole('button', { name: 'Check stored files' }).click();
    await expect(page.getByRole('alert').filter({ hasText: '1 file can’t be trusted (1 damaged, 0 missing).' })).toBeVisible({ timeout: 30_000 });
  });
});
