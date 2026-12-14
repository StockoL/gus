import { join } from 'node:path';
import { expect, openAnotherWindow, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp, restoreFixture } from './helpers';
import { RUN_DIR } from './runDir';

/**
 * W5 journeys on the synthetic library notebook: the editable Library across
 * kinds (F2-9). Creating and editing ingredients, products, suppliers,
 * dishes and menus; archiving and restoring with what depends on them;
 * deletion refused while anything relates, and undone; a formulation
 * archived while it stays in force; two windows on the same notebook.
 * Screenshots go to the run's own folder.
 */

/** A settled screenshot: once dialogs and rows have finished arriving (W7b; some W5 shots were taken mid-transition). */
async function shot(page: Page, name: string) {
  // Finished outright: in the hidden test window transitions can stall rather than end (w7b-compositions.spec.ts).
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) a.finish();
  });
  await page.screenshot({ path: join(RUN_DIR, 'w5-shots', `${test.info().project.name}-${name}.png`) });
}
const list = (page: Page, name: string) => page.getByRole('list', { name });
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });

async function showList(page: Page, name: 'Preparations' | 'Dishes' | 'Ingredients' | 'Menus' | 'Suppliers') {
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(list(page, name)).toBeVisible();
}

test.describe('W5: the editable Library', () => {
  test.beforeEach(async ({ page }) => {
    await restoreFixture(page, 'library');
  });

  test('creates and edits an ingredient, its product and a supplier', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400' && info.project.name !== 'phone-390', 'desk and one phone');
    await openApp(page, '/library');
    await showList(page, 'Suppliers');
    await page.getByRole('button', { name: 'New supplier…' }).click();
    const sd = dialog(page, 'New supplier');
    await sd.getByLabel('Name').fill('Example Greens');
    await sd.getByLabel('How to reach them').fill('Orders by 4 pm');
    await sd.getByRole('button', { name: 'Add supplier' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Example Greens' })).toBeVisible();
    await expect(page.getByText('Supplier added.')).toBeVisible();

    await openApp(page, '/library');
    await showList(page, 'Ingredients');
    await page.getByRole('button', { name: 'New ingredient…' }).click();
    await dialog(page, 'New ingredient').getByLabel('Name').fill('Wild garlic');
    await dialog(page, 'New ingredient').getByRole('button', { name: 'Add' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Wild garlic' })).toBeVisible();
    await expect(page.getByText('Not recorded yet.')).toBeVisible();

    // Allergens: "none of the 14" is an answer, distinct from not recorded.
    await page.getByRole('button', { name: 'Name, allergens and weights…' }).click();
    const ed = dialog(page, 'Wild garlic');
    await ed.getByLabel('Also called').fill('ramsons');
    await ed.getByLabel('None of the 14').check();
    await ed.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('None of the 14.')).toBeVisible();
    await expect(page.getByText('Also called ramsons')).toBeVisible();

    // A product from the new supplier; archived suppliers aren't offered.
    await page.getByRole('button', { name: 'New product…' }).click();
    const pd = dialog(page, 'New product');
    await pd.getByLabel('Brand or description').fill('Foraged, 500 g bag');
    await expect(pd.getByLabel('Supplier').locator('option')).toHaveText(['Not recorded', 'Example Greens', 'Example Wholesale']);
    await pd.getByLabel('Supplier').selectOption({ label: 'Example Greens' });
    await pd.getByRole('button', { name: 'Add product' }).click();
    await expect(page.getByRole('region', { name: 'Products' }).getByRole('link', { name: 'Example Greens' })).toBeVisible();
    await shot(page, 'ingredient');

    // The supplier now lists it.
    await page.getByRole('region', { name: 'Products' }).getByRole('link', { name: 'Example Greens' }).click();
    await expect(page.getByRole('region', { name: 'Products' }).getByRole('link', { name: 'Wild garlic' })).toBeVisible();
  });

  test('builds a dish line by line, changes, moves and takes off a line with Undo, and puts it on a menu', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400' && info.project.name !== 'phone-390', 'desk and one phone');
    await openApp(page, '/library');
    await showList(page, 'Dishes');
    await page.getByRole('button', { name: 'New dish…' }).click();
    const nd = dialog(page, 'New dish');
    await nd.getByLabel('Name').fill('Leeks vinaigrette');
    await nd.getByLabel(/Workplace material/).check();
    await nd.getByRole('button', { name: 'Add dish' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Leeks vinaigrette' })).toBeVisible();

    for (const [find, pick, qty] of [
      ['leek', 'Leeks', '1'],
      ['salsa', 'Salsa verde', '30 ml'],
    ] as const) {
      await page.getByRole('button', { name: 'Add to the dish…' }).click();
      const ad = dialog(page, 'Add to the dish');
      await ad.getByLabel('Ingredient or preparation').fill(find);
      await ad.getByRole('button', { name: new RegExp(`^${pick}`) }).click();
      await ad.getByLabel('Per portion').fill(qty);
      await ad.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(page.getByText(`${pick} added.`)).toBeVisible();
    }
    // Archived ingredients aren't offered.
    await page.getByRole('button', { name: 'Add to the dish…' }).click();
    await dialog(page, 'Add to the dish').getByLabel('Ingredient or preparation').fill('sorrel');
    await expect(dialog(page, 'Add to the dish').getByText('Nothing by that name.')).toBeVisible();
    await dialog(page, 'Add to the dish').getByRole('button', { name: 'Cancel' }).click();

    const lines = page.locator('.recipe-line');
    await expect(lines).toHaveCount(2);
    await page.getByRole('button', { name: 'Change Leeks' }).click();
    const ld = dialog(page, 'Leeks');
    await ld.getByLabel('How').fill('blanched');
    await ld.getByLabel('Prepped ahead').check();
    await ld.getByRole('button', { name: 'Save' }).click();
    await expect(lines.first()).toContainText('blanched');
    await expect(lines.first()).toContainText('prepped ahead');

    await page.getByRole('button', { name: 'Change Leeks' }).click();
    await dialog(page, 'Leeks').getByRole('button', { name: 'Move down' }).click();
    await dialog(page, 'Leeks').getByRole('button', { name: 'Cancel' }).click();
    await expect(lines.first()).toContainText('Salsa verde');

    await page.getByRole('button', { name: 'Change Salsa verde' }).click();
    await dialog(page, 'Salsa verde').getByRole('button', { name: 'Take off the dish' }).click();
    await expect(lines).toHaveCount(1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(lines).toHaveCount(2);
    await shot(page, 'dish');

    // On a menu: archived dishes aren't offered; the menu groups by course.
    await openApp(page, '/library');
    await showList(page, 'Menus');
    await list(page, 'Menus').getByRole('link', { name: /À la carte/ }).click();
    // W7b: read, the menu shows its dishes; Edit brings their Change and Add a dish.
    await expect(page.getByRole('button', { name: 'Add a dish…' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit the menu’s dishes' }).click();
    await page.getByRole('button', { name: 'Add a dish…' }).click();
    const md = dialog(page, 'Add a dish');
    await md.getByLabel('Dish', { exact: true }).fill('lee');
    await expect(md.getByRole('button', { name: 'Leek and salsa verde toast' })).toHaveCount(0);
    await md.getByRole('button', { name: 'Leeks vinaigrette' }).click();
    await md.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Dishes' }).getByRole('link', { name: 'Leeks vinaigrette' })).toBeVisible();
    await expect(page.getByText(/£|GP/)).toHaveCount(0);
    await shot(page, 'menu');
  });

  test('archives and restores with what depends on it; deletion is refused while anything relates, and undone', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk');
    // Archiving a used ingredient: the dish still names it, marked; it is no longer listed.
    await openApp(page, '/library');
    await showList(page, 'Ingredients');
    await list(page, 'Ingredients').getByRole('link', { name: /^Butter(?!milk)/ }).click();
    await page.getByRole('button', { name: 'Archive…' }).click();
    await dialog(page, 'Archive Butter?').getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText(/Archived .*This ingredient is kept/)).toBeVisible();
    await page.getByRole('region', { name: 'Used in' }).getByRole('link', { name: /Grilled leeks/ }).click();
    await expect(page.locator('.recipe-line').filter({ hasText: 'Butter (archived)' })).toBeVisible();
    await openApp(page, '/library');
    await showList(page, 'Ingredients');
    await expect(list(page, 'Ingredients').getByRole('link', { name: /^Butter(?!milk)/ })).toHaveCount(0);
    await page.getByLabel(/Show archived/).check();
    await expect(list(page, 'Ingredients').getByRole('link', { name: /^Butter(?!milk).*archived/ })).toBeVisible();
    await shot(page, 'list-archived');
    await list(page, 'Ingredients').getByRole('link', { name: /^Butter(?!milk)/ }).click();
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByText('Butter restored.')).toBeVisible();

    // Deletion refused while used, with the reasons and archiving offered instead.
    await page.getByRole('button', { name: 'Delete…' }).click();
    const dd = dialog(page, /Butter is still in use/);
    await expect(dd.getByRole('listitem').first()).toBeVisible();
    // W7b: the alternative leads; there's no Delete to press.
    await expect(dd.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await expect(dd.getByRole('button', { name: 'Archive instead…' })).toBeVisible();
    await shot(page, 'delete-refused');
    await dd.getByRole('button', { name: 'Close' }).click();

    // A supplier nothing names is deleted, and Undo brings it back.
    await openApp(page, '/library');
    await showList(page, 'Suppliers');
    await page.getByRole('button', { name: 'New supplier…' }).click();
    await dialog(page, 'New supplier').getByLabel('Name').fill('Example Spares');
    await dialog(page, 'New supplier').getByRole('button', { name: 'Add supplier' }).click();
    await page.getByRole('button', { name: 'Delete…' }).click();
    await dialog(page, 'Delete Example Spares?').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Example Spares deleted.')).toBeVisible();
    await expect(list(page, 'Suppliers').getByRole('link', { name: /Example Spares/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(list(page, 'Suppliers').getByRole('link', { name: /Example Spares/ })).toBeVisible();

    // An archived menu keeps its dishes, the archived dish marked.
    await page.getByLabel(/Show archived/).check();
    await showList(page, 'Menus');
    await list(page, 'Menus').getByRole('link', { name: /Spring lunch/ }).click();
    // The menu's dish rows are styled and marked as every list's (W7b): the name, then "archived".
    const archivedDish = page.getByRole('region', { name: 'Dishes' }).getByRole('link', { name: /^Leek and salsa verde toast/ });
    await expect(archivedDish).toHaveAttribute('data-archived', 'true');
    await expect(archivedDish.locator('.record-row__detail')).toHaveText('archived');
  });

  test('archives the formulation in force, keeping it in force by decision, then undoes it', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk');
    await openApp(page, '/library');
    await list(page, 'Preparations').getByRole('link', { name: /Romesco sauce/ }).click();
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen');
    // Managing formulations sits behind the section's Edit (W7b): reading shows none of it.
    await expect(page.getByRole('button', { name: 'Archive this formulation…' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit the formulations' }).click();
    await page.getByRole('button', { name: 'Archive this formulation…' }).click();
    const ad = page.getByRole('dialog', { name: /^Archive / });
    const decide = ad.getByLabel(/Example Kitchen/);
    await expect(decide).toHaveValue('keep');
    await expect(decide.locator('option')).toContainText([/Keep it in force here while archived/, /Leave it to the rules/]);
    await expect(ad.getByText(/Grilled leeks, romesco \(dish\)/)).toBeVisible();
    await shot(page, 'archive-formulation');
    await ad.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText(/archived\. Its revisions and history are kept/)).toBeVisible();
    // Kept in force while archived, and the summary says so: archived, not retired (W7b §10).
    await expect(page.locator('.record__summary')).toContainText(/In force in Example Kitchen.*\(archived, still in use\)/);
    await expect(page.locator('.formulation-card__badge')).toHaveText(/In force in Example Kitchen · archived, still in use/);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: 'Archive this formulation…' })).toBeVisible();
  });

  test('a second window sees changes made in the first', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'two windows');
    await openApp(page, '/library');
    await showList(page, 'Dishes');
    await list(page, 'Dishes').getByRole('link', { name: /Short rib/ }).click();
    const url = page.url();
    const other = await openAnotherWindow(context);
    await other.goto(url);
    await expect(other.getByRole('heading', { level: 2, name: /Short rib/ })).toBeVisible();

    await page.getByRole('button', { name: 'Name, plating and tags…' }).click();
    const dd = dialog(page, /Short rib/);
    await dd.getByLabel('Plating').fill('Rib on the purée, salsa verde over');
    await dd.getByRole('button', { name: 'Save' }).click();
    await expect(other.getByText('Rib on the purée, salsa verde over')).toBeVisible();

    await page.getByRole('button', { name: 'Archive…' }).click();
    await dialog(page, /Archive Short rib/).getByRole('button', { name: 'Archive' }).click();
    await expect(other.getByText(/This dish is kept/)).toBeVisible();
    await other.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByRole('button', { name: 'Archive…' })).toBeVisible();
    await other.close();
  });

  test('the new Library pages pass axe and reflow, light and dark', async ({ page }) => {
    await openApp(page, '/library');
    const href = async (kind: 'Dishes' | 'Ingredients' | 'Menus' | 'Suppliers', name: RegExp) => {
      await showList(page, kind);
      return (await list(page, kind).getByRole('link', { name }).getAttribute('href'))!;
    };
    const paths = [await href('Dishes', /Grilled leeks/), await href('Ingredients', /^Butter(?!milk)/), await href('Menus', /À la carte/), await href('Suppliers', /Example Wholesale/)];
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/library', ...paths]) {
        await openApp(page, path);
        await expectNoAxeViolations(page, `${path} ${scheme}`);
        await expectNoHorizontalOverflow(page, `${path} ${scheme}`);
      }
    }
    // Every control on the dish page is a full tap target.
    await openApp(page, paths[0]!);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main a.button, main button, main select, main summary, main .record-row')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ name: (el.innerText || el.tagName).trim().slice(0, 30), h: el.getBoundingClientRect().height }))
        .filter(({ h }) => h < 47.99)
        .map(({ name, h }) => `${name}: ${h.toFixed(1)} px`),
    );
    expect(small).toEqual([]);
    await shot(page, 'dish-reading');
  });
});
