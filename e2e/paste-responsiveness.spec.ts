import { expect, openAnotherWindow, test, type Locator, type Page } from './app';
import { openApp } from './helpers';

/**
 * F1 manual acceptance, blocking defect: pasting several ingredient lines at
 * once (Windows clipboard text, CRLF line ends). Every pasted line must show in
 * its own row, in order, in the row that holds it (the ready row becomes the
 * last pasted line, so it must show that line, not the first), and the editor
 * must still respond afterwards: typing, Enter, saving, at the window's own
 * size (1100 × 860) as well as the desk width. Synthetic recipe only.
 *
 * The paste here is a script-made ClipboardEvent in an off-screen window; a
 * genuine clipboard paste in an activated window is a device check
 * (DEVICE_CHECKS §14).
 */
const SESSION = ['50ml white wine vinegar', '50ml dry white wine', '2 large shallots, finely chopped', '1 tbsp double cream', '200g salted butter, cubed and left to soften', 'salt and white pepper, to taste'];
const status = (page: Page) => page.locator('.editor-bar__status');
const rows = (page: Page) => page.locator('.editor-line:not([data-ready]) .editor-line__text');
const shown = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));

async function newPreparation(page: Page, name: string) {
  await openApp(page, '/library');
  await page.getByRole('button', { name: 'New preparation…' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New preparation' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/library\/edit\//);
}

async function paste(target: Locator, lines: string[]) {
  await target.focus();
  await target.evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, lines.join('\r\n') + '\r\n');
}

/** Watches the page from now: the worst event-loop delay, long tasks, and changes to the page. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const probe = { lag: 0, longTasks: 0, mutations: 0 };
    (window as unknown as { __probe: typeof probe }).__probe = probe;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      probe.lag = Math.max(probe.lag, now - last - 50);
      last = now;
      setTimeout(tick, 50);
    };
    setTimeout(tick, 50);
    new PerformanceObserver((list) => (probe.longTasks += list.getEntries().length)).observe({ type: 'longtask' });
    new MutationObserver((list) => (probe.mutations += list.length)).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}
const probe = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { __probe: { lag: number; longTasks: number; mutations: number } }).__probe }));

/** The page has settled: nothing changes in it for a second, and its event loop kept up. */
async function expectSettled(page: Page) {
  const before = await probe(page);
  await page.waitForTimeout(1000);
  const after = await probe(page);
  expect(after.mutations - before.mutations, 'the page keeps changing after the paste').toBe(0);
  expect(after.lag, 'the event loop was held up').toBeLessThan(250);
}

async function stillResponds(page: Page, lines: string[]) {
  // Typing lands at once in the ready row, Enter moves on, and it saves.
  await page.getByLabel('New ingredient').focus();
  await page.keyboard.type('lemon juice, a squeeze', { delay: 0 });
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(lines.length + 1);
  await expect(page.getByLabel('New ingredient')).toBeFocused();
  expect(await shown(page)).toEqual([...lines, 'lemon juice, a squeeze']);
  await expect(status(page)).toHaveText('Draft saved · not adopted yet');
}

for (const size of [null, { width: 1100, height: 860 }] as const) {
  test.describe(size ? `at ${size.width} × ${size.height}` : 'at the window’s own size', () => {
    if (!size) test.use({ viewport: null });
    test.beforeEach(async ({ page }, info) => {
      test.skip(info.project.name !== 'desk-1400', 'desk paste');
      if (size) await page.setViewportSize(size);
    });

    test('six lines pasted into the ready row: each in its own row, in order, and the editor still responds', async ({ page }) => {
      await newPreparation(page, 'Beurre blanc (paste)');
      await watch(page);
      await paste(page.getByLabel('New ingredient'), SESSION);
      await expect(rows(page)).toHaveCount(6);
      // The row that had the focus is now the last line, and shows it.
      expect(await shown(page)).toEqual(SESSION);
      await expect(rows(page).nth(5)).toBeFocused();
      await expect(status(page)).toHaveText('Draft saved · not adopted yet');
      await expectSettled(page);
      // Leaving the row keeps what it shows.
      await page.keyboard.press('Tab');
      expect(await shown(page)).toEqual(SESSION);
      await stillResponds(page, SESSION);
      await expectSettled(page);
      // Reopened: as written, in order.
      await page.reload();
      await expect(rows(page)).toHaveCount(7);
      expect(await shown(page)).toEqual([...SESSION, 'lemon juice, a squeeze']);
    });

    test('lines pasted into a written row: the row keeps the first, the rest follow it, and the editor still responds', async ({ page }) => {
      await newPreparation(page, 'Beurre blanc (paste into a row)');
      await page.getByLabel('New ingredient').focus();
      await page.keyboard.type('50ml white wine vinegar');
      await page.keyboard.press('Enter');
      await page.keyboard.type('1 tbsp double cream');
      await page.keyboard.press('Tab');
      await expect(status(page)).toHaveText('Draft saved · not adopted yet');
      // Select the first row's text and paste over it.
      const first = rows(page).first();
      await first.focus();
      await page.keyboard.press('Control+A');
      await watch(page);
      await paste(first, SESSION.slice(0, 3));
      expect(await shown(page)).toEqual([...SESSION.slice(0, 3), '1 tbsp double cream']);
      await expect(first).toBeFocused();
      await expect(status(page)).toHaveText('Draft saved · not adopted yet');
      await expectSettled(page);
      await stillResponds(page, [...SESSION.slice(0, 3), '1 tbsp double cream']);
    });
  });
}

test('pasting with a second window open on the same draft: both windows settle', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desk-1400', 'two windows');
  await newPreparation(page, 'Beurre blanc (two windows)');
  const url = page.url();
  const other = await openAnotherWindow(context);
  await other.goto(url);
  await expect(other.getByLabel('New ingredient')).toBeVisible();
  await watch(page);
  await watch(other);
  await paste(page.getByLabel('New ingredient'), SESSION);
  expect(await shown(page)).toEqual(SESSION);
  await expect(status(page)).toHaveText('Draft saved · not adopted yet');
  await expectSettled(page);
  await expectSettled(other);
  await stillResponds(page, SESSION);
});
