import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, invoke, openAnotherWindow, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp, restoreFixture } from './helpers';
import { RUN_DIR } from './runDir';

/**
 * W6 journeys: searching the notebook from the Library field, on the synthetic
 * library notebook. A record found by its name, with accents folded; by what
 * its method says, opening where it was found; an ambiguous word, best matches
 * first and the rest grouped; what uses an ingredient named exactly; archived
 * records left out until asked; an alias added in another window, found in
 * this one without reloading. Screenshots go to the run's own folder.
 *
 * The last test is a measurement, on request only: the time from a keystroke
 * to that keystroke's results being on screen, in a 5,000-preparation notebook
 * (GUS_W6_LARGE: a backup made by tests/fixtures/notebooks/scale.test.ts,
 * synthetic, kept outside the repository).
 */

/** A settled screenshot: after the rows' arrival fade (motion.css) and any other transition has finished. */
async function shot(page: Page, name: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: join(RUN_DIR, 'w6-shots', `${test.info().project.name}-${name}.png`) });
}
const field = (page: Page) => page.getByLabel('Search the Library');
const results = (page: Page) => page.getByRole('region', { name: 'Search results' });
const summary = (page: Page) => results(page).getByRole('status');

/** Types into the field and waits for the results of what was typed (not an earlier keystroke's). */
async function search(page: Page, text: string) {
  await field(page).fill(text);
  await expect(page.locator(`section.search-results[data-query="${text}"]:not([aria-busy])`)).toBeVisible();
}

test.describe('W6: search the notebook', () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!!process.env.GUS_W6_LARGE, 'measuring only');
    test.skip(info.project.name !== 'desk-1400' && info.project.name !== 'phone-390', 'desk and one phone');
  });
  test.beforeEach(async ({ page }) => {
    await restoreFixture(page, 'library');
    await openApp(page, '/library');
  });

  test('finds a record by its name, accents folded, and by what its method says', async ({ page }) => {
    // Both names hold the word, neither at its start: the name it fills more of
    // comes first, though the dish is this kitchen's (the kitchen only refines equal matches).
    await search(page, 'puree');
    const leading = results(page).getByRole('list', { name: 'Results' }).getByRole('link');
    await expect(leading.nth(0)).toContainText('Pommes purée');
    await expect(leading.nth(0).locator('mark')).toHaveText('purée');
    await expect(leading.nth(1)).toContainText('Tomato purée');
    await expect(leading.nth(2)).toContainText('Short rib, pommes purée');

    await search(page, 'chinois');
    await expect(summary(page)).toHaveText('1 result.');
    const row = results(page).getByRole('link', { name: /Brown chicken jus/ });
    await expect(row).toContainText('Method: Pass through a fine chinois without pressing');
    await expect(row.locator('mark')).toHaveText('chinois');
    await shot(page, 'content');
    await expectNoAxeViolations(page, 'search results');
    await expectNoHorizontalOverflow(page, 'search results');

    // The result opens where it was found; returning keeps the search.
    await row.click();
    await expect(page.getByRole('heading', { level: 2, name: 'Brown chicken jus' })).toBeVisible();
    await expect(page.getByText('Pass through a fine chinois without pressing', { exact: true })).toBeVisible();
    await page.goBack();
    await expect(field(page)).toHaveValue('chinois');
    await expect(summary(page)).toHaveText('1 result.');
  });

  test('an ambiguous word: the best matches first, the rest grouped, and what uses an ingredient', async ({ page }) => {
    // Few enough results that they aren't grouped: one list, the ingredient first.
    await search(page, 'butter');
    const best = results(page).getByRole('list', { name: 'Results' });
    await expect(best.getByRole('link').first()).toContainText('Butter');
    await expect(best.getByRole('link').first()).toContainText('Ingredient');
    // What uses it, from the recorded relationships, set apart from the text matches.
    const using = results(page).getByRole('list', { name: 'Using Butter' });
    await expect(using.getByRole('link', { name: /Hollandaise/ })).toBeVisible();
    await expect(using.getByRole('link', { name: /Pommes purée/ })).toBeVisible();
    await shot(page, 'related');

    // Salt is in many lines: the best matches lead, the rest grouped by kind.
    await search(page, 'salt');
    await expect(results(page).getByRole('list', { name: 'Best matches' }).getByRole('link').first()).toContainText('Ingredient');
    await expect(results(page).getByRole('list', { name: 'Formulations' })).toBeVisible();
    await shot(page, 'ambiguous');
    await expectNoAxeViolations(page, 'grouped results');

    // Escape clears the search and the Library's own lists return.
    await field(page).press('Escape');
    await expect(field(page)).toHaveValue('');
    await expect(results(page)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Show' })).toBeVisible();
  });

  test('archived records are left out until asked for', async ({ page }) => {
    await search(page, 'sorrel');
    await expect(summary(page)).toHaveText('Nothing found for “sorrel”. 1 archived record matches but isn’t shown.');
    await page.getByLabel('Include archived').check();
    await expect(page.locator('section.search-results[data-query="sorrel"]:not([aria-busy])')).toBeVisible();
    const row = results(page).getByRole('link', { name: /Sorrel/ });
    await expect(row).toContainText('Ingredient · archived');
    await expect(summary(page)).toHaveText('1 result.');
    await shot(page, 'archived');
  });

  test('a tag is searched, below the names, with the tag as the reason (W6 refinement)', async ({ page }) => {
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /^Hollandaise/ }).click();
    await page.getByRole('button', { name: 'Name, type and tags…' }).click();
    const dialog = page.getByRole('dialog', { name: 'About Hollandaise' });
    await dialog.getByLabel('New tag').fill('Brunch service');
    await dialog.getByRole('button', { name: 'Add tag' }).click();
    await expect(dialog.getByLabel('Brunch service')).toBeChecked();
    await dialog.getByRole('button', { name: 'Save details' }).click();
    await expect(dialog).toBeHidden();
    await openApp(page, '/library');

    await search(page, 'brunch');
    const row = results(page).getByRole('link', { name: /Hollandaise/ });
    await expect(row).toContainText('Tag: Brunch service');
    await expect(row.locator('.search-reason mark')).toHaveText('Brunch');
  });

  test('an alias added in another window is found here without reloading', async ({ page, context }) => {
    await search(page, 'beurre');
    await expect(summary(page)).toHaveText('Nothing found for “beurre”.');

    const other = await openAnotherWindow(context);
    await openApp(other, '/library');
    await search(other, 'butter');
    await results(other).getByRole('list', { name: 'Results' }).getByRole('link').first().click();
    await expect(other.getByRole('heading', { level: 2, name: 'Butter' })).toBeVisible();
    await other.getByRole('button', { name: 'Name, allergens and weights…' }).click();
    const dialog = other.getByRole('dialog', { name: 'Butter' });
    await dialog.getByLabel('Also called').fill('beurre doux');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(other.getByText('Also called beurre doux')).toBeVisible();

    // This window's search follows the change.
    const row = results(page).getByRole('link', { name: /^Butter/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText('Also called: beurre doux');
    await expect(row.locator('mark')).toHaveText('beurre');
    await shot(page, 'alias-from-another-window');
    await other.close();
  });
});

/**
 * Keystroke to visible results, in the app, at 5,000 preparations (W6.5). For
 * each keystroke the time runs from the input event's own time stamp to the
 * next frame after the results for exactly the text typed are rendered (an
 * earlier keystroke's results stay on screen meanwhile, marked busy, and don't
 * count). Each key waits for its own results, so every keystroke is a full
 * search; typing at speed, as a chef would, skips superseded searches.
 */
test.describe('W6: search latency at 5,000 preparations (measurement)', () => {
  test('keystroke to rendered results', async ({ page }, info) => {
    const file = process.env.GUS_W6_LARGE;
    test.skip(!file, 'a measurement: set GUS_W6_LARGE to a large synthetic backup');
    test.skip(info.project.name !== 'desk-1400', 'the desk');
    test.setTimeout(40 * 60_000);
    await openApp(page, '/settings');
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await invoke(page, 'test_choose_next', { path: file });
    await Promise.all([page.waitForEvent('load', { timeout: 25 * 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
    await expect(page.getByRole('status').filter({ hasText: `Restored from ${basename(file!)}` })).toBeVisible({ timeout: 60_000 });
    await openApp(page, '/library');
    await page.getByLabel('Kitchen').selectOption({ label: 'Example Kitchen' });

    await page.evaluate(() => {
      const w = window as unknown as { __lat: { q: string; ms: number }[] };
      w.__lat = [];
      const input = document.querySelector<HTMLInputElement>('#library-filter')!;
      input.addEventListener(
        'input',
        (e) => {
          const q = input.value;
          const started = e.timeStamp;
          const done = () => {
            const s = document.querySelector<HTMLElement>('section.search-results');
            return !!s && s.dataset.query === q && !s.hasAttribute('aria-busy');
          };
          const record = () => requestAnimationFrame(() => setTimeout(() => w.__lat.push({ q, ms: performance.now() - started }), 0));
          if (done()) return record();
          const watch = new MutationObserver(() => {
            if (!done()) return;
            watch.disconnect();
            record();
          });
          watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-query', 'aria-busy'] });
        },
        { capture: true },
      );
    });

    const phrases = ['Preparation 02500', 'ingredient 123', 'combine then cook', 'Dish 00450', 'Menu 01', 'adjusted round'];
    for (const phrase of phrases) {
      await field(page).fill('');
      await expect(results(page)).toHaveCount(0);
      await field(page).focus();
      for (let k = 1; k <= phrase.length; k++) {
        const recorded = () => page.evaluate(() => (window as unknown as { __lat: unknown[] }).__lat.length);
        const before = await recorded();
        await page.keyboard.type(phrase[k - 1]!);
        await expect(page.locator('section.search-results:not([aria-busy])')).toHaveAttribute('data-query', phrase.slice(0, k), { timeout: 30_000 });
        await expect.poll(recorded).toBe(before + 1);
      }
      if (phrase === 'Preparation 02500') await shot(page, 'large-exact');
    }
    const lat = await page.evaluate(() => (window as unknown as { __lat: { q: string; ms: number }[] }).__lat);
    const sorted = lat.map((l) => l.ms).sort((a, b) => a - b);
    const at = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!);
    const report = { measured: 'input event to the frame after its own results render, in the app (WebView2, recorded test build)', notebook: basename(file!), keystrokes: sorted.length, p50Ms: at(50), p95Ms: at(95), maxMs: at(100), slowest: [...lat].sort((a, b) => b.ms - a.ms).slice(0, 5).map((l) => ({ q: l.q, ms: Math.round(l.ms) })) };
    writeFileSync(join(RUN_DIR, 'w6-latency.json'), JSON.stringify({ ...report, all: lat.map((l) => ({ q: l.q, ms: Math.round(l.ms * 10) / 10 })) }, null, 2));
    console.log(JSON.stringify(report));
    expect(report.p95Ms).toBeLessThan(150);
  });
});
