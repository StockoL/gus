import { expect, test, type Page } from './app';
import { restoreFixture, expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

/** Restores the native library fixture through Settings, as the chef would. */
async function restoreLibrary(page: Page) {
  await restoreFixture(page, 'library');
}

test.describe('Library reading (S1)', () => {
  test('reads a preparation: formulations, working quantities, nested preparations, allergens, history', async ({ page }) => {
    await restoreLibrary(page);
    await openApp(page, '/library');
    const list = page.getByRole('list', { name: 'Preparations' });
    await expect(list.getByRole('link')).toHaveCount(13);
    await list.getByRole('link', { name: /Romesco sauce/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Romesco sauce' })).toBeVisible();

    // The kitchen's formulation is in force there.
    // On a phone the list (and its kitchen picker) is hidden while a record is open; its value still holds.
    await expect(page.locator('#kitchen-choice')).toHaveValue(/.+/);
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen');
    // What the formulation is, folded under About this formulation.
    await page.getByText('About this formulation').click();
    await expect(page.locator('.formulation-about').getByText('Workplace material')).toBeVisible();

    // Working quantities.
    const ingredients = page.getByRole('list', { name: 'Ingredients' });
    await expect(ingredients).toContainText('100g');
    // F2-S: shortcuts are buttons, and the scale is kept until changed.
    await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('200g');
    await expect(page.getByText('times and temperatures aren’t scaled', { exact: false })).toBeVisible();

    // A nested preparation, scaled by the share of its yield.
    await page.getByText('What goes in').first().click();
    await expect(page.getByRole('list', { name: 'Ingredients' }).getByRole('link', { name: 'Chicken bones' })).toBeVisible();

    // Allergens are never complete while anything isn't recorded.
    await expect(page.getByText('Not complete.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Revisions' })).toBeVisible();
  });

  test('reads a dish and an ingredient', async ({ page }) => {
    await restoreLibrary(page);
    await openApp(page, '/library');
    await page.getByRole('button', { name: /Dishes/ }).click();
    await page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /Grilled leeks/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Grilled leeks/ })).toBeVisible();
    await expect(page.getByText('Per portion')).toBeVisible();
    await page.getByRole('link', { name: 'Butter' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Butter' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Allergens' }).getByText('Milk')).toBeVisible();
  });

  test('every Library page passes axe and reflows, light and dark, and at 200 % text', async ({ page }) => {
    await restoreLibrary(page);
    await openApp(page, '/library');
    const prepHref = await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).getAttribute('href');
    await page.getByRole('button', { name: /Dishes/ }).click();
    const dishHref = await page.getByRole('list', { name: 'Dishes' }).getByRole('link').first().getAttribute('href');
    await page.getByRole('button', { name: /Ingredients/ }).click();
    const ingredientHref = await page.getByRole('list', { name: 'Ingredients' }).getByRole('link').first().getAttribute('href');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/library', prepHref!, 'scaled', dishHref!, ingredientHref!, '/settings']) {
        // "scaled": the preparation at ×2 (F2-S keeps it until reset, so it's reset after).
        await openApp(page, path === 'scaled' ? prepHref! : path);
        if (path === 'scaled') await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
        await expectNoAxeViolations(page, `${path} ${scheme}`);
        await expectNoHorizontalOverflow(page, `${path} ${scheme}`);
        if (path === 'scaled') await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' }).click();
      }
    }
    await openApp(page, prepHref!);
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, `${prepHref} at 200%`);
  });

  test('every control on a recipe page is at least 48 px tall', async ({ page }) => {
    await restoreLibrary(page);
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

