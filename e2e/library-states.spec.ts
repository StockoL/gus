import { expect, test, type Page } from './app';
import { restoreFixture, expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

/**
 * The formulation-in-force states of a notebook kept in Gus (D100 as amended by
 * D122): nothing recorded, a draft over an adopted revision, two that could be
 * used, an experimental one, a choice made, and the chef's own practice. Uses the
 * native states fixture (tests/fixtures/notebooks/states.ts).
 */

async function restoreStates(page: Page) {
  await restoreFixture(page, 'states');
}

async function openPreparation(page: Page, name: string): Promise<string> {
  await openApp(page, '/library');
  const link = page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name });
  const href = (await link.getAttribute('href'))!;
  await link.click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  return href;
}

const STATES = ['Nothing recorded yet', 'Draft not adopted', 'Two house dressings', 'Experimental dressing', 'Chosen dressing', 'My own dressing'];

test.describe('which formulation is in force, and what can be done', () => {
  test('nothing recorded, a draft, two candidates, experimental, chosen, personal practice', async ({ page }) => {
    await restoreStates(page);

    // Nothing recorded: readable, never in force, nothing to choose.
    await openPreparation(page, 'Nothing recorded yet');
    await expect(page.getByText('Nothing has been recorded for this formulation yet.')).toBeVisible();
    await expect(page.getByText('None has an adopted revision yet.')).toBeVisible();
    await expect(page.getByText('can’t be used in Example Kitchen until a revision of it is adopted')).toBeVisible();
    await expect(page.getByRole('button', { name: /Use this one/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 3, name: 'Revisions' })).toHaveCount(0);

    // A draft never displaces the adopted revision: the recipe reads as adopted.
    await openPreparation(page, 'Draft not adopted');
    await expect(page.getByText('Draft not adopted.')).toBeVisible();
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen');
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('20ml');
    await expect(page.getByRole('list', { name: 'Ingredients' })).not.toContainText('30ml');

    // Two established kitchen formulations: neither is used automatically.
    await openPreparation(page, 'Two house dressings');
    await expect(page.getByText('Not in force in Example Kitchen.')).toBeVisible();
    await expect(page.getByText('More than one could be: choose one.')).toBeVisible();

    // Experimental: it can be chosen deliberately, but never by default.
    await openPreparation(page, 'Experimental dressing');
    await expect(page.getByText('None can be used here automatically: choose one to use it here.')).toBeVisible();
    await page.getByRole('button', { name: 'Use this one in Example Kitchen' }).click();
    await expect(page.getByText('In force in Example Kitchen from now on.')).toBeVisible();
    await expect(page.getByText('None can be used here automatically')).toHaveCount(0);

    // A choice made: the chosen one is in force and the choice can be undone.
    await openPreparation(page, 'Chosen dressing');
    await expect(page.locator('.formulation-card__badge')).toHaveCount(1);
    await expect(page.locator('.formulation-card__badge')).toContainText('In force in Example Kitchen');
    await expect(page.getByRole('button', { name: 'Stop choosing this one in Example Kitchen' })).toBeVisible();

    // The chef's own practice, with no kitchen formulation: in force through it.
    await openPreparation(page, 'My own dressing');
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen');
    await expect(page.getByText('Not in force in Example Kitchen.')).toHaveCount(0);
  });

  test('these pages pass axe and reflow, light and dark, and at 200 % text', async ({ page }) => {
    await restoreStates(page);
    const paths: string[] = [];
    for (const name of STATES) paths.push(await openPreparation(page, name));
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of paths) {
        await openApp(page, path);
        await expectNoAxeViolations(page, `${path} ${scheme}`);
        await expectNoHorizontalOverflow(page, `${path} ${scheme}`);
      }
    }
    for (const path of paths) {
      await openApp(page, path);
      await setTextSize(page, 200);
      await expectNoHorizontalOverflow(page, `${path} at 200%`);
    }
  });
});
