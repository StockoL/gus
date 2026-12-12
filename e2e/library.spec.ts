import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './app';
import { chooseMepExport, expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mepImport', 'fixtures', 'mep-v14-synthetic.zip');

/** Imports the v14 fixture (made by Mep at the baseline) through Settings, as the chef would. */
async function importFixture(page: Page) {
  await openApp(page, '/settings');
  await chooseMepExport(page, FIXTURE);
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 20_000 });
}

test.describe('Library reading after a Mep import (S1)', () => {
  test('imports, then reads a preparation: formulations, working quantities, nested preparations, allergens, history', async ({ page }) => {
    await importFixture(page);
    await openApp(page, '/library');
    const list = page.getByRole('list', { name: 'Preparations' });
    await expect(list.getByRole('link')).toHaveCount(4);
    await list.getByRole('link', { name: /Romesco sauce/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Romesco sauce' })).toBeVisible();

    // The kitchen came from Mep's "place"; the kitchen's formulation is in force there.
    // On a phone the list (and its kitchen picker) is hidden while a record is open; its value still holds.
    await expect(page.locator('#kitchen-choice')).toHaveValue(/.+/);
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen');
    await expect(page.getByText(/recorded in Mep as a house recipe/i).first()).toBeVisible();

    // Working quantities.
    const ingredients = page.getByRole('list', { name: 'Ingredients' });
    await expect(ingredients).toContainText('100g');
    await page.getByRole('link', { name: '×2' }).click();
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('200g');
    await expect(page.getByText('times and temperatures aren’t scaled', { exact: false })).toBeVisible();

    // A nested preparation, scaled by the share of its yield.
    await page.getByText('What goes in').first().click();
    await expect(page.getByRole('list', { name: 'Ingredients' }).getByRole('link', { name: 'Chicken bones' })).toBeVisible();

    // Allergens are never complete while anything isn't recorded.
    await expect(page.getByText('Not complete.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Revisions' })).toBeVisible();
  });

  test('reads a dish and an ingredient, and what came from Mep', async ({ page }) => {
    await importFixture(page);
    await openApp(page, '/library');
    await page.getByRole('button', { name: /Dishes/ }).click();
    await page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /Grilled leeks/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Grilled leeks/ })).toBeVisible();
    await expect(page.getByText('Per portion')).toBeVisible();
    await page.getByRole('link', { name: 'Butter' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Butter' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Allergens' }).getByText('Milk')).toBeVisible();

    await openApp(page, '/settings/from-mep');
    await expect(page.getByRole('heading', { level: 2, name: 'Import report' })).toBeVisible();
    await expect(page.getByText(/notes \(\d+\): Gus has nothing like this yet, kept until Gus has this feature \(planned: F3\)/)).toBeVisible();
  });

  test('asks before replacing a notebook that has records', async ({ page }) => {
    await importFixture(page);
    await chooseMepExport(page, FIXTURE);
    await expect(page.getByText('was already imported on')).toBeVisible();
    await page.getByRole('button', { name: 'Import it again' }).click();
    // Then, as the notebook has records, whether to replace them (asked part-way since F2 W2).
    await page.getByRole('button', { name: 'Replace with the Mep backup' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 20_000 });
  });

  test('every Library page passes axe and reflows, light and dark, and at 200 % text', async ({ page }) => {
    await importFixture(page);
    await openApp(page, '/library');
    const prepHref = await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).getAttribute('href');
    await page.getByRole('button', { name: /Dishes/ }).click();
    const dishHref = await page.getByRole('list', { name: 'Dishes' }).getByRole('link').first().getAttribute('href');
    await page.getByRole('button', { name: /Ingredients/ }).click();
    const ingredientHref = await page.getByRole('list', { name: 'Ingredients' }).getByRole('link').first().getAttribute('href');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/library', prepHref!, `${prepHref!}?x=2`, dishHref!, ingredientHref!, '/settings/from-mep']) {
        await openApp(page, path);
        await expectNoAxeViolations(page, `${path} ${scheme}`);
        await expectNoHorizontalOverflow(page, `${path} ${scheme}`);
      }
    }
    await openApp(page, prepHref!);
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, `${prepHref} at 200%`);
  });

  test('every control on a recipe page is at least 48 px tall', async ({ page }) => {
    await importFixture(page);
    {
      await openApp(page, '/library');
      await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Romesco sauce' })).toBeVisible();
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a.button, button, select, input, summary, .record-row, .formulation-card')]
          // Links inside a line of text are exempt (WCAG 2.5.8, inline); every control is not.
          .filter((el) => el.offsetParent !== null && !el.classList.contains('skip-link'))
          .map((el) => ({ name: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30), box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.height < 47.99)
          .map(({ name, box }) => `${name}: ${box.height.toFixed(2)} px`),
      );
      expect(small).toEqual([]);
    }
  });
});

