import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

/**
 * Recipes that can be read but aren't in force (D100 as amended by D122): nothing
 * recorded, no adopted revision, and a Mep idea. Uses the states fixture, derived
 * from the Mep-made v14 fixture (tests/mep-fixtures/make-states-fixture.ts).
 */
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mepImport', 'fixtures', 'mep-v14-states-synthetic.zip');

async function importStates(page: Page) {
  await openApp(page, '/settings');
  await page.locator('section[aria-labelledby="mep-import"] input[type="file"]').setInputFiles(FIXTURE);
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 20_000 });
}

async function openPreparation(page: Page, name: string): Promise<string> {
  await openApp(page, '/library');
  const link = page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name });
  const href = (await link.getAttribute('href'))!;
  await link.click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  return href;
}

test.describe('recipes that can be read but are not in force', () => {
  test('nothing recorded, no adopted revision, an idea: what each says and what can be done', async ({ page }) => {
    await importStates(page);

    // Nothing recorded in Mep: readable, never in force, nothing to choose.
    await openPreparation(page, 'Pickled shallots');
    await expect(page.getByText('No adopted revision')).toBeVisible();
    await expect(page.getByText('Nothing has been recorded for this formulation yet.')).toBeVisible();
    await expect(page.getByText('none has an adopted revision yet')).toBeVisible();
    await expect(page.getByText('can’t be used in Example Kitchen until a revision of it is adopted')).toBeVisible();
    await expect(page.getByRole('button', { name: /Use this one/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 3, name: 'Revisions' })).toHaveCount(0);

    // Versions, but no current one recorded: the latest is read, marked as not adopted.
    await openPreparation(page, 'Brown butter');
    await expect(page.getByText('No revision of this formulation is adopted. You’re reading revision 2, as saved.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('30ml');
    await expect(page.getByRole('list', { name: 'Ingredients' })).not.toContainText('20ml');
    await expect(page.getByText(/saved in Mep/).first()).toBeVisible();
    await expect(page.getByText(/current, carried over from Mep/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Use this one/ })).toHaveCount(0);
    // An earlier revision can still be read.
    await page.getByRole('link', { name: 'Revision 1' }).click();
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('20ml');

    // An idea: adopted in Mep, so it can be chosen deliberately, but never by default.
    await openPreparation(page, 'Smoked tomato');
    await expect(page.getByText('none can be used here automatically')).toBeVisible();
    await expect(page.getByText('Not in force in Example Kitchen.')).toBeVisible();
    await expect(page.getByText('Mep used this one here: a suggestion, not a choice.')).toBeVisible();
    await expect(page.getByText(/recorded in Mep as an idea/i)).toBeVisible();
    await expect(page.getByText(/current, carried over from Mep/)).toBeVisible();
    await page.getByRole('button', { name: 'Use this one in Example Kitchen' }).click();
    await expect(page.getByText('In force in Example Kitchen from now on.')).toBeVisible();
    await expect(page.getByText('none can be used here automatically')).toHaveCount(0);
  });

  test('these pages pass axe and reflow, light and dark, and at 200 % text', async ({ page }) => {
    await importStates(page);
    const paths = [await openPreparation(page, 'Pickled shallots'), await openPreparation(page, 'Brown butter'), await openPreparation(page, 'Smoked tomato')];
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
