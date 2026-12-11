import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from './app';
import { openApp } from './helpers';
import { BEURRE_BLANC, LONG_RECIPE } from './recipes';

/**
 * S2.1 measurements of the ingredient editor (opt-in, like design-shots):
 *   $env:SHOTS='C:\…\out'; $env:SHOTS_TAG='before'; npx playwright test e2e/editor-density.spec.ts --project=desk-1400
 * Synthetic recipes only: a beurre blanc typed line by line from the keyboard,
 * and a 24-line recipe pasted at once. Writes screenshots and measurements.json.
 */
const OUT = process.env.SHOTS;
const TAG = process.env.SHOTS_TAG ?? 'run';

async function newPreparation(page: Page, name: string) {
  await openApp(page, '/library');
  await page.getByRole('button', { name: 'New preparation…' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New preparation' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/library\/edit\//);
}

/** Rows wholly visible in the scrolling area, with the ingredients heading at the top. */
async function measure(page: Page) {
  await page.locator('#ingredients').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    const main = document.getElementById('main')!.getBoundingClientRect();
    const bar = document.querySelector('.editor-bar')?.getBoundingClientRect();
    const bottom = Math.min(main.bottom, bar ? bar.top : main.bottom);
    const rows = [...document.querySelectorAll<HTMLElement>('.editor-line:not([data-ready])')].map((el) => el.getBoundingClientRect());
    const heights = rows.map((r) => r.height);
    return {
      rows: rows.length,
      visible: rows.filter((r) => r.top >= main.top && r.bottom <= bottom).length,
      rowHeight: { min: Math.min(...heights), max: Math.max(...heights), mean: heights.reduce((a, b) => a + b, 0) / heights.length },
      ingredientsSectionHeight: document.getElementById('ingredients')!.getBoundingClientRect().height,
      unresolvedOffers: document.querySelectorAll('.editor-line__add').length,
      unlinkedMarkers: document.querySelectorAll('.editor-line__unlinked').length,
      populatedEntries: [...document.querySelectorAll<HTMLInputElement>('.editor-line:not([data-ready]) .editor-line__text')].filter((i) => i.value.trim()).length,
    };
  });
}

test.describe('editor density (S2.1 measurement)', () => {
  test.skip(!OUT, 'set SHOTS to a folder to measure');
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'desk measurement');

  test('beurre blanc by keyboard, and a 24-line paste', async ({ page }) => {
    test.setTimeout(180_000);
    mkdirSync(OUT!, { recursive: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const results: Record<string, unknown> = { tag: TAG, viewport: '1400×900', textSize: 'default' };

    // Keyboard-only: count keystrokes that aren't the text itself.
    await newPreparation(page, 'Beurre blanc');
    let extraKeys = 0;
    // Before S2.1: a button to press first. After: the always-ready row, so nothing to press.
    const addButton = page.getByRole('button', { name: /^Add a line/ });
    if (await addButton.count()) {
      await addButton.first().focus();
      await page.keyboard.press('Enter');
      extraKeys += 1;
    } else {
      await page.getByLabel('New ingredient').first().focus();
    }
    for (const [i, line] of BEURRE_BLANC.entries()) {
      await page.keyboard.type(line);
      if (i < BEURRE_BLANC.length - 1) {
        await page.keyboard.press('Enter');
        extraKeys += 1;
      }
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('.editor-bar__status')).toHaveText(/saved/i);
    results.beurreBlanc = { ...(await measure(page)), extraKeys, lines: await page.locator('.editor-line:not([data-ready]) .editor-line__text').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)) };
    await page.screenshot({ path: join(OUT!, `${TAG}-beurre-blanc.png`) });

    await newPreparation(page, 'Cassoulet (synthetic)');
    await page.getByText(/^Paste (several lines|a list)$/).click();
    await page.getByLabel(/One ingredient per line/).fill(LONG_RECIPE.join('\n'));
    await page.getByRole('button', { name: /^Add these/ }).click();
    await expect(page.locator('.editor-bar__status')).toHaveText(/saved/i);
    results.long = await measure(page);
    await page.screenshot({ path: join(OUT!, `${TAG}-long.png`) });
    writeFileSync(join(OUT!, `${TAG}-measurements.json`), JSON.stringify(results, null, 2));
  });
});
