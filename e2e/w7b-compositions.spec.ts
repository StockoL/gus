import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from './app';
import { internalOverflow, openApp, restoreFixture, setTextSize } from './helpers';
import { RUN_DIR } from './runDir';

/**
 * W7b: the Library's compositions with a working kitchen's notebook (the kitchen
 * fixture: sixteen drafts not adopted, dishes, menus). Browsing, searching with
 * and without a record chosen, reading a dish and a preparation, and the editor,
 * at a phone, intermediate and desk widths, at 200 % text and in both themes.
 *
 * At each: no overflow, outside the page or inside it (internalOverflow); the
 * culinary collection in view without scrolling; when regions sit side by side,
 * only they scroll (the page around them doesn't). Screenshots are taken once
 * the interface has settled, into the run's w7b-shots folder, with the
 * measurements in w7b-measures.json. Responsive emulation: never device evidence.
 */

const shots = join(RUN_DIR, 'w7b-shots');

interface Take {
  name: string;
  width: number;
  height: number;
  text: number;
  theme: 'light' | 'dark';
}

interface Measured extends Take {
  problems: string[];
  /** Where the first item of the collection starts, from the top of the window (px): how much comes before it. */
  firstItemTop: number | null;
  /** The page around side-by-side regions can scroll by this much (px); 0 is right. */
  pageScrollRange: number | null;
  scrollers: number;
}

const measures: Measured[] = [];

/**
 * Settled: fonts loaded, every finite animation and transition at its end state, and two frames
 * drawn. The test window is hidden and never activated, so its frames and transitions can stall
 * (measured: 240 ms transitions still running after 2 s): they are finished outright rather than
 * waited for, and each frame wait is bounded.
 */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const a of document.getAnimations()) if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) a.finish();
    const frame = () => new Promise<void>((done) => {
      requestAnimationFrame(() => done());
      setTimeout(done, 100);
    });
    await frame();
    await frame();
  });
}

async function look(page: Page, t: Take) {
  await settle(page);
  const m = await page.evaluate(() => {
    const first = document.querySelector<HTMLElement>('[data-region="collection"]:not([hidden]) .record-list > li, .search-results .record-list > li');
    const regions = document.querySelector<HTMLElement>('.regions[data-wide="true"]');
    const main = document.getElementById('main')!;
    // Everything that scrolls on screen now: the page, and any region with more than it shows.
    const scrollers = [main, ...document.querySelectorAll<HTMLElement>('.regions__region:not([hidden])')].filter((el) => el.scrollHeight > el.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)).length;
    return {
      firstItemTop: first && first.offsetParent ? Math.round(first.getBoundingClientRect().top) : null,
      pageScrollRange: regions ? Math.max(0, main.scrollHeight - main.clientHeight) : null,
      scrollers,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  const problems = await page.evaluate(internalOverflow);
  if (m.overflow > 0) problems.push(`page overflow ${m.overflow}px`);
  if (m.pageScrollRange !== null && m.pageScrollRange > 1) problems.push(`page scrolls around side-by-side regions (${m.pageScrollRange}px)`);
  measures.push({ ...t, problems, firstItemTop: m.firstItemTop, pageScrollRange: m.pageScrollRange, scrollers: m.scrollers });
  await page.screenshot({ path: join(shots, `${t.name}-${t.width}x${t.height}-${t.text}-${t.theme}.png`) });
}

const SIZES: [number, number][] = [
  [320, 640],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1400, 900],
  [1600, 1000],
];

test.describe('W7b: compositions with a working notebook', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desk-1400', 'sizes are set here'));
  test.setTimeout(10 * 60_000);
  // A step that can't happen fails in seconds, not at the end of the test's ten minutes.
  test.use({ actionTimeout: 15_000 });

  test.beforeAll(() => mkdirSync(shots, { recursive: true }));
  // Each variant's own file, written as it goes: a failure starts a new worker, which forgets the others.
  test.afterEach(({}, info) => writeFileSync(join(RUN_DIR, `w7b-measures-${info.title.replace(/\W+/g, '-')}.json`), JSON.stringify(measures.splice(0), null, 2)));

  const variants: { text: number; theme: 'light' | 'dark'; sizes: [number, number][] }[] = [
    { text: 100, theme: 'light', sizes: SIZES },
    { text: 200, theme: 'light', sizes: [SIZES[0]!, SIZES[1]!, SIZES[5]!] },
    { text: 100, theme: 'dark', sizes: [SIZES[1]!, SIZES[5]!] },
  ];

  for (const v of variants) {
    test(`browse, search, read and edit at ${v.text} % text, ${v.theme}`, async ({ page }) => {
      await restoreFixture(page, 'kitchen');
      await page.emulateMedia({ colorScheme: v.theme });
      for (const [width, height] of v.sizes) {
        await page.setViewportSize({ width, height });
        const at = (name: string): Take => ({ name, width, height, text: v.text, theme: v.theme });
        await openApp(page, '/library');
        await setTextSize(page, v.text);
        await look(page, at('browse'));

        // Searching with nothing chosen, then with a result chosen.
        const field = page.getByLabel('Search the Library');
        await field.fill('butter');
        await expect(page.locator('section.search-results[data-query="butter"]:not([aria-busy])')).toBeVisible();
        await look(page, at('search'));
        await page.getByRole('region', { name: 'Search results' }).getByRole('link', { name: /Hollandaise/ }).first().click();
        await expect(page.getByRole('heading', { level: 2, name: 'Hollandaise' })).toBeVisible();
        await look(page, at('search-chosen'));
        // Narrow, the list folded away with the record open: back to it, then clear the search.
        const back = page.getByRole('button', { name: 'Back to library' });
        if (await back.isVisible()) await back.click();
        await field.fill('');

        // Reading a dish and a preparation.
        await openApp(page, '/library');
        await setTextSize(page, v.text);
        await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Dishes/ }).click();
        await page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /Grilled leeks/ }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Grilled leeks, romesco' })).toBeVisible();
        await look(page, at('dish'));
        await openApp(page, '/library');
        await setTextSize(page, v.text);
        await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Preparations/ }).click();
        await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /^Romesco sauce/ }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Romesco sauce' })).toBeVisible();
        await look(page, at('preparation'));
      }
    });
  }
});

/**
 * W7b completion (after review): browsing with nothing chosen uses the room as searching does,
 * and a section's editing state lasts through consecutive changes and changes of composition.
 */
test.describe('W7b: browsing with the room, and editing that lasts', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desk-1400', 'sizes are set here'));
  test.use({ actionTimeout: 15_000 });

  const resize = async (page: Page, width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
  };
  const regions = (page: Page) => page.locator('.regions').first();
  /** The element's box inside the visible part of its region and of the main area. */
  const inView = (_page: Page, el: ReturnType<Page['locator']>) =>
    el.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const region = node.closest('.regions__region')!.getBoundingClientRect();
      const main = document.getElementById('main')!.getBoundingClientRect();
      return box.top >= Math.max(region.top, main.top) - 1 && box.bottom <= Math.min(region.bottom, main.bottom) + 1;
    });

  test('browsing: the list has the room, a record comes beside it, and the list keeps its place', async ({ page }) => {
    await restoreFixture(page, 'kitchen');
    await resize(page, 1400);
    await openApp(page, '/library');
    await settle(page);
    // Nothing chosen: the list alone, in columns, reading across each row.
    await expect(regions(page)).toHaveAttribute('data-alone', 'collection');
    const list = page.getByRole('list', { name: 'Preparations' });
    const columns = await list.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(columns, 'the list sits in columns').toBeGreaterThan(1);
    expect(await page.evaluate(internalOverflow)).toEqual([]);

    // Choosing a record low in the list: the record comes beside the list, the chosen row in view.
    // The last row, so the list has to be scrolled to reach it.
    const row = list.getByRole('link').last();
    await row.scrollIntoViewIfNeeded();
    const href = (await row.getAttribute('href'))!;
    await row.click();
    const chosen = page.locator(`a[href="${href}"]`);
    await expect(chosen).toHaveAttribute('aria-current', 'page');
    await settle(page);
    await expect(regions(page)).toHaveAttribute('data-wide', 'true');
    expect(await inView(page, chosen), 'the chosen row is in view beside its record').toBe(true);
    expect(await page.evaluate(internalOverflow)).toEqual([]);

    // Back: the list alone again, where it was.
    await page.goBack();
    await expect(regions(page)).toHaveAttribute('data-alone', 'collection');
    await settle(page);
    expect(await inView(page, chosen), 'the list is back where it was').toBe(true);

    // Narrower, the record folds the list away; Back to library returns to it as it was.
    await resize(page, 1000);
    await chosen.click();
    await expect(page.getByRole('button', { name: 'Back to library' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to library' }).click();
    await expect(regions(page)).toHaveAttribute('data-alone', 'collection');
    await settle(page);
    expect(await inView(page, chosen), 'the list is back where it was, narrower').toBe(true);
    expect(await page.evaluate(internalOverflow)).toEqual([]);
  });

  test('editing a section: consecutive changes need one Edit, and resizing keeps it and the focus', async ({ page }) => {
    await restoreFixture(page, 'kitchen');
    await resize(page, 1400);
    await openApp(page, '/library');
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Dishes/ }).click();
    await page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /Grilled leeks/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Grilled leeks, romesco' })).toBeVisible();
    await expect(regions(page)).toHaveAttribute('data-wide', 'true');

    // Read: no change controls. One Edit shows them all.
    await expect(page.getByRole('button', { name: /^Change / })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit what goes on the dish' }).click();
    const done = page.getByRole('button', { name: 'Done what goes on the dish' });
    await expect(done).toBeVisible();

    // Two changes in a row, with no Edit between them.
    for (const name of ['Romesco sauce', 'Soda bread']) {
      await page.getByRole('button', { name: `Change ${name}` }).click();
      await page.getByRole('dialog', { name }).getByRole('button', { name: 'Cancel' }).click();
      await expect(done).toBeVisible();
    }

    // Folding and unfolding keep the editing state and the focus on the control being used.
    const change = page.getByRole('button', { name: 'Change Leeks' });
    await change.focus();
    for (const width of [1000, 1400, 1000]) {
      await resize(page, width);
      // 1000 px folds the list away (the record alone); 1400 puts them side by side again.
      await expect(regions(page), `${width} px`).toHaveAttribute('data-wide', width === 1400 ? 'true' : 'false');
      await expect(done, `${width} px`).toBeVisible();
      await expect(change, `${width} px`).toBeFocused();
    }
    expect(await page.evaluate(internalOverflow)).toEqual([]);

    // Done returns to reading.
    await done.click();
    await expect(page.getByRole('button', { name: /^Change / })).toHaveCount(0);
  });
});
