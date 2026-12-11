import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp } from './helpers';

/**
 * S2 journeys: formulation development. Editing, saving a draft and adopting
 * are separate; the draft survives reload; Escape never discards; adoption asks
 * correction or revision (D128); new formulations ask the workplace question
 * with "Not sure yet" chosen (D130); comparison shows differences without a
 * verdict. Synthetic data only.
 */
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mepImport', 'fixtures', 'mep-v14-synthetic.zip');

async function importFixture(page: Page) {
  await openApp(page, '/settings');
  await page.locator('section[aria-labelledby="mep-import"] input[type="file"]').setInputFiles(FIXTURE);
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 20_000 });
}

const status = (page: Page) => page.locator('.editor-bar__status');
/** Ingredient rows that are content (the always-ready row isn't). */
const ingredientInputs = (page: Page) => page.locator('.editor-line:not([data-ready]) .editor-line__text');

test.describe('formulation development (S2)', () => {
  test('a new preparation: workplace question, keyboard entry, a draft that survives reload, Escape never discards, first adoption', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk data entry');
    await openApp(page, '/library');
    await page.getByRole('button', { name: 'New preparation…' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'New preparation' });
    await dialog.getByLabel('Name').fill('Burnt onion oil');
    await expect(dialog.getByRole('radio', { name: /Not sure yet/ })).toBeChecked();
    await dialog.getByRole('button', { name: 'Create and edit' }).click();

    await expect(page).toHaveURL(/\/library\/edit\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Burnt onion oil' })).toBeVisible();
    // Creating starts its (empty) draft: nothing is adopted until the chef adopts.
    await expect(status(page)).toHaveText('Draft saved · not adopted');

    // Keyboard entry: type, Enter for the next line.
    await page.getByLabel('New ingredient').click();
    await page.keyboard.type('500g onions, sliced');
    await page.keyboard.press('Enter');
    await page.keyboard.type('1l sunflower oil');
    await page.keyboard.press('Enter');
    await page.keyboard.type('salt to taste');
    await page.getByLabel('Add a step').fill('Burn the onions in a dry pan until black, 20 min');
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
    await expect(status(page)).toHaveText('Draft saved · not adopted');

    // The preview reads it as the recipe will; unknown names stay unlinked, never invented.
    await expect(page.getByRole('region', { name: 'How it reads' }).getByRole('list', { name: 'Ingredients' })).toContainText('500g');
    await expect(page.getByRole('button', { name: '3 not linked yet · Review' })).toBeVisible();

    // Escape never discards.
    await page.keyboard.press('Escape');
    await expect(ingredientInputs(page)).toHaveCount(3);

    // Survives a reload (and the editor is where Gus resumes).
    await page.reload();
    await expect(ingredientInputs(page)).toHaveCount(3);
    await expect(ingredientInputs(page).first()).toHaveValue(/onions/);
    await expect(status(page)).toHaveText('Draft saved · not adopted');
    await expectNoAxeViolations(page, 'editor, desk');

    // The recipe says the draft isn't adopted yet.
    await page.getByRole('link', { name: 'Back to the recipe' }).click();
    await expect(page.getByText('Draft not adopted.')).toBeVisible();
    await page.getByRole('link', { name: 'Continue editing' }).first().click();

    // First adoption: no correction-or-revision question, there's nothing before it.
    await page.getByRole('button', { name: 'Adopt…' }).click();
    const adopt = page.getByRole('dialog', { name: 'Adopt this draft?' });
    await expect(adopt.getByText('the first revision')).toBeVisible();
    await adopt.getByRole('button', { name: 'Adopt', exact: true }).click();
    await expect(page.getByText('Adopted as revision 1.')).toBeVisible();
    await expect(status(page)).toHaveText('No changes yet');
    await page.getByRole('link', { name: 'Read the recipe' }).click();
    await expect(page.getByText('Draft not adopted.')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('sunflower oil');
    await expect(page.getByRole('list', { name: 'Ingredients' })).toContainText('to taste');
  });

  test('a small correction on the phone: adoption asks correction or revision, and history records it', async ({ page }, info) => {
    test.skip(info.project.name === 'desk-1400', 'phone journey');
    await importFixture(page);
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(status(page)).toHaveText('No changes yet');

    const first = ingredientInputs(page).first();
    const before = await first.inputValue();
    await first.fill(before.replace(/\d+/, (n) => String(Number(n) + 5)));
    await first.blur();
    await expect(status(page)).toHaveText('Draft saved · not adopted');
    await expectNoHorizontalOverflow(page, `editor ${info.project.name}`);

    // On a phone the preview is a tab away, and switching keeps the work.
    await page.getByRole('tab', { name: 'How it reads' }).click();
    await expect(page.getByRole('tabpanel', { name: 'How it reads' })).toBeVisible();
    await page.getByRole('tab', { name: 'Edit' }).click();
    await expect(ingredientInputs(page).first()).toHaveValue(new RegExp(String(Number(/\d+/.exec(before)![0]) + 5)));

    await page.getByRole('button', { name: 'Adopt…' }).click();
    const adopt = page.getByRole('dialog', { name: 'Adopt this draft?' });
    const confirm = adopt.getByRole('button', { name: 'Adopt', exact: true });
    await expect(confirm).toBeDisabled();
    await adopt.getByRole('radio', { name: /A correction/ }).check();
    await adopt.getByLabel('Note (optional)').fill('Transcribed wrongly');
    await confirm.click();
    await expect(page.getByText(/Adopted as revision \d+\./)).toBeVisible();
    await page.getByRole('link', { name: 'Read the recipe' }).click();
    await expect(page.getByRole('list').filter({ hasText: 'Transcribed wrongly' })).toContainText('correction');
    await expectNoAxeViolations(page, `recipe after a correction ${info.project.name}`);
  });

  test('comparison: a draft against the recipe, differences without a verdict', async ({ page }, info) => {
    await importFixture(page);
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    const first = ingredientInputs(page).first();
    const before = await first.inputValue();
    const amount = Number(/\d+/.exec(before)![0]);
    await first.fill(before.replace(/\d+/, String(amount * 2)));
    await first.blur();
    await expect(status(page)).toHaveText('Draft saved · not adopted');

    await page.getByRole('link', { name: 'Compare', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Compare' })).toBeVisible();
    const table = page.getByRole('table');
    await expect(table).toContainText(`+${amount}`);
    await expect(page.getByText('Differences are shown, not judged.')).toBeVisible();
    await expect(page.getByText(/better|worse|recommended/i)).toHaveCount(0);
    await expectNoHorizontalOverflow(page, `compare ${info.project.name}`);
    await expectNoAxeViolations(page, `compare ${info.project.name}`);

    // Discarding is explicit, confirmed, and undoable.
    await page.goBack();
    await page.getByRole('button', { name: 'Discard… the draft' }).click();
    await page.getByRole('dialog', { name: 'Discard this draft?' }).getByRole('button', { name: 'Discard draft' }).click();
    await expect(page.getByText('Draft discarded.')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Draft brought back.')).toBeVisible();
    await expect(ingredientInputs(page).first()).toHaveValue(new RegExp(String(amount * 2)));
  });

  test('every control in the editor and its dialogs is at least 48 px, and axe is clean', async ({ page }, info) => {
    await importFixture(page);
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Romesco sauce/ }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(status(page)).toHaveText('No changes yet');
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    await page.getByRole('button', { name: /^Details for / }).first().click();
    // Measured once entrances have settled: a dialog arrives slightly scaled, and boxes include transforms.
    const settled = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const small = () =>
      settled().then(() => page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a.button, button, select, input, textarea, summary, label.choice')]
          .filter((el) => el.offsetParent !== null && !el.classList.contains('skip-link'))
          // A radio or checkbox is reached through its whole label (label.choice, checked too).
          .filter((el) => !(el instanceof HTMLInputElement && ['radio', 'checkbox'].includes(el.type) && el.closest('label.choice')))
          .map((el) => ({ name: (el.innerText || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 30), box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.height < 47.99)
          .map(({ name, box }) => `${name}: ${box.height.toFixed(2)} px`),
      ));
    expect(await small()).toEqual([]);
    await expectNoAxeViolations(page, `editor ${info.project.name}`);
    await expectNoHorizontalOverflow(page, `editor with everything open ${info.project.name}`);

    const first = ingredientInputs(page).first();
    await first.fill(`${await first.inputValue()} `);
    await first.press('Tab');
    await page.getByRole('button', { name: 'Adopt…' }).click();
    await expect(page.getByRole('dialog', { name: 'Adopt this draft?' })).toBeVisible();
    expect(await small()).toEqual([]);
    await expectNoAxeViolations(page, `adopt dialog ${info.project.name}`);
    // Escape closes the dialog and keeps the draft.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Adopt this draft?' })).toHaveCount(0);
    await expect(status(page)).toHaveText('Draft saved · not adopted');
  });
});
