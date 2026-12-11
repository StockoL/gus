import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './app';
import { openApp } from './helpers';

/**
 * Library continuity on every return path (D104, D124): browser history back
 * (as iOS swipe-back does in an installed web app), the in-app "Back to library",
 * and forward then back again. The Library comes back where it was: scroll
 * position, search, list and kitchen, with no visible jump to the top first.
 * Uses the longest list in the showcase notebook (45 ingredients).
 */
const SHOWCASE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mepImport', 'fixtures', 'mep-v14-showcase-synthetic.zip');

async function importShowcase(page: Page) {
  await openApp(page, '/settings');
  await page.locator('section[aria-labelledby="mep-import"] input[type="file"]').setInputFiles(SHOWCASE);
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 30_000 });
}

/** The element the Library scrolls in: the main area, or the list's own region beside a record. */
const listScroller = (page: Page) =>
  page.evaluateHandle(() => {
    const region = document.querySelector<HTMLElement>('.regions[data-wide="true"] > .regions__region[data-region="collection"]');
    return region ?? document.getElementById('main')!;
  });

async function scrollList(page: Page, top: number): Promise<number> {
  const scroller = await listScroller(page);
  return scroller.evaluate((el: HTMLElement, y: number) => {
    el.scrollTo({ top: y, behavior: 'instant' });
    return el.scrollTop;
  }, top);
}

async function listScrollTop(page: Page): Promise<number> {
  const scroller = await listScroller(page);
  return scroller.evaluate((el: HTMLElement) => el.scrollTop);
}

/** Records every scroll position the list's scroller passes through, to catch a jump to the top. */
async function watchScroll(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __tops: number[] };
    w.__tops = [];
    const record = () => {
      const region = document.querySelector<HTMLElement>('.regions[data-wide="true"] > .regions__region[data-region="collection"]');
      const el = region ?? document.getElementById('main');
      // Only while the list itself is on screen: the record page before it is legitimately at its top.
      const list = document.querySelector<HTMLElement>('[aria-label="Ingredients"]');
      if (el && list && list.offsetParent !== null) w.__tops.push(el.scrollTop);
    };
    const loop = () => {
      record();
      if (w.__tops.length < 600) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

test.describe('Library continuity on every return path', () => {
  for (const how of ['history back', 'in-app Back to library', 'forward, then back again'] as const) {
    test(`returns to the same place: ${how}`, async ({ page, viewport }) => {
      test.skip(how === 'in-app Back to library' && (viewport?.width ?? 0) >= 900, 'the list stays beside the record on the desk');
      await importShowcase(page);
      await openApp(page, '/library');
      await page.getByRole('button', { name: /Ingredients/ }).click();
      await page.getByRole('searchbox', { name: 'Find in ingredients' }).fill('e');
      const list = page.getByRole('list', { name: 'Ingredients' });
      const shown = await list.getByRole('link').count();
      expect(shown).toBeGreaterThan(15);
      expect(await scrollList(page, 600)).toBeGreaterThan(200);

      // Open a record from the middle of the list; where the list is when it's left is what must come back.
      const row = list.getByRole('link').nth(Math.floor(shown * 0.6));
      await row.scrollIntoViewIfNeeded();
      await page.waitForTimeout(100);
      const scrolled = await listScrollTop(page);
      expect(scrolled).toBeGreaterThan(200);
      const name = (await row.locator('.record-row__name').textContent())!.trim();
      await row.click();
      await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

      await watchScroll(page);
      if (how === 'in-app Back to library') await page.getByRole('button', { name: 'Back to library' }).click();
      else if (how === 'history back') await page.goBack();
      else {
        await page.goBack();
        await expect(list).toBeVisible();
        await page.goForward();
        await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
        await page.waitForTimeout(150);
        await watchScroll(page);
        await page.goBack();
      }

      await expect(list).toBeVisible();
      await expect.poll(() => listScrollTop(page), { message: 'scroll position restored' }).toBe(scrolled);
      await page.waitForTimeout(300);
      expect(await listScrollTop(page), 'and it stays there').toBe(scrolled);
      await expect(page.getByRole('searchbox', { name: 'Find in ingredients' })).toHaveValue('e');
      await expect(page.getByRole('button', { name: /Ingredients/ })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#kitchen-choice')).toHaveValue(/.+/);
      // No visible jump to the top on the way back (beside the record on the desk, the list never moved).
      const tops = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
      expect(tops.length, 'the list was watched as it came back').toBeGreaterThan(0);
      expect(tops.filter((t) => t < scrolled / 2), `positions shown while returning: ${tops.slice(0, 12).join(', ')}`).toEqual([]);
    });
  }
});
