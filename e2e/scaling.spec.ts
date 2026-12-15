import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, openAnotherWindow, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp, restoreFixture, setTextSize } from './helpers';
import { RUN_DIR } from './runDir';

/**
 * F2-S: working quantities in the Library, as the chef uses them. On the
 * synthetic scaling fixture (tests/fixtures/notebooks/scaling.ts): the dill
 * oil (200 g dill, 400 g oil, salt fixed), a velouté on 1 l of chicken stock,
 * a crème anglaise with an approximate, a range, an adjusted and a
 * not-scalable line, pickled shallots without a yield, and a dish with
 * amounts per portion.
 */

const ingredients = (page: Page) => page.getByRole('list', { name: 'Ingredients' });
const scaleDialog = (page: Page) => page.getByRole('dialog', { name: 'Scale this recipe' });
const status = (page: Page) => page.locator('.working-scale');

async function shot(page: Page, name: string, at?: string) {
  // Settled: no dialog closing over the page, and what the shot is of in view.
  await page.waitForTimeout(400);
  if (at) await page.locator(at).first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) a.finish();
  });
  mkdirSync(join(RUN_DIR, 'f2s-shots'), { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, 'f2s-shots', `${test.info().project.name}-${name}.png`) });
}

async function openPreparation(page: Page, name: string): Promise<string> {
  await openApp(page, '/library');
  await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Scale… → From what I have → the line → the amount → Enter. */
async function fromWhatIHave(page: Page, line: RegExp, amount: string, expectText: string | RegExp) {
  await page.getByRole('button', { name: 'Scale…' }).click();
  const d = scaleDialog(page);
  await d.getByRole('button', { name: 'From what I have' }).click();
  await d.getByRole('radio', { name: line }).check();
  await d.getByRole('textbox', { name: /do you have\?$/ }).fill(amount);
  await expect(d.locator('.scale-result')).toContainText(expectText);
  await d.getByRole('textbox', { name: /do you have\?$/ }).press('Enter');
  await expect(d).toBeHidden();
}

test.describe('F2-S: working quantities', () => {
  test('the dill oil from 350 g dill: 700 g oil, kept through navigation and reopening, then back to as written', async ({ page, app }) => {
    await restoreFixture(page, 'scaling');
    const dillOil = await openPreparation(page, 'Dill oil');
    await expect(ingredients(page)).toContainText('200g');
    await expect(ingredients(page)).toContainText('400g');
    // A newly consulted formulation shows its own quantities, with no scale.
    await expect(status(page)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' })).toHaveAttribute('aria-pressed', 'true');

    await fromWhatIHave(page, /200g Dill/, '350g', 'That’s ×1.75.');
    await expect(status(page)).toContainText('Working quantities from 350g dill (×1.75).');
    await expect(status(page)).toContainText('Times and temperatures aren’t scaled. The recipe itself is unchanged.');
    await expect(status(page)).toContainText('One line needs your judgement');
    await expect(ingredients(page)).toContainText('700g');
    await expect(ingredients(page)).toContainText('400g as written');
    // The salt is the same at any batch size.
    await expect(ingredients(page).getByRole('listitem').filter({ hasText: 'Salt' })).toContainText('same at any batch size');
    await expect(ingredients(page).getByRole('listitem').filter({ hasText: 'Salt' })).toContainText('2g');
    // The method's temperature and times are as written.
    await expect(page.locator('.recipe__method')).toContainText('70°C');
    await expect(page.locator('.recipe__method')).toContainText('4 min');
    await expect(page.locator('.record__summary')).toContainText('at working quantities (450ml as written)');
    // None of the shortcuts claims it: it's from an amount, not a multiplier.
    await expect(page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' })).toHaveAttribute('aria-pressed', 'false');
    await shot(page, 'dill-oil-scaled', '.recipe');

    // Away and back: still scaled.
    await openPreparation(page, 'Velouté');
    await expect(status(page)).toHaveCount(0);
    await openApp(page, dillOil);
    await expect(status(page)).toContainText('from 350g dill (×1.75)');

    // Closing and reopening the app: still scaled.
    const again = await app.relaunch();
    await openApp(again, dillOil);
    await expect(status(again)).toContainText('from 350g dill (×1.75)');
    await expect(ingredients(again)).toContainText('700g');

    // Back to as written; the recipe is as it was, with its one revision.
    await again.getByRole('button', { name: 'Show as written' }).click();
    await expect(status(again)).toHaveCount(0);
    await expect(ingredients(again)).toContainText('400g');
    await expect(ingredients(again)).not.toContainText('as written');
    await expect(again.getByRole('list').filter({ hasText: 'Revision 1' }).getByRole('listitem')).toHaveCount(1);
  });

  test('any multiplier: the shortcuts, Scale… → Multiply, and refusals', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'once is enough');
    await restoreFixture(page, 'scaling');
    await openPreparation(page, 'Dill oil');
    const by = page.getByRole('group', { name: 'Scale by' });
    await by.getByRole('button', { name: '×2' }).click();
    await expect(by.getByRole('button', { name: '×2' })).toHaveAttribute('aria-pressed', 'true');
    await expect(status(page)).toContainText('Working quantities at ×2.');
    await expect(ingredients(page)).toContainText('800g');

    await page.getByRole('button', { name: 'Change…' }).click();
    const d = scaleDialog(page);
    await expect(d.getByRole('button', { name: 'Multiply' })).toHaveAttribute('aria-pressed', 'true');
    const factor = d.getByRole('textbox', { name: 'Multiply by' });
    await expect(factor).toHaveValue('2');
    await factor.fill('0');
    await expect(d.locator('.scale-result')).toContainText('Give a multiplier between 0.01 and 1,000.');
    await expect(d.getByRole('button', { name: 'Scale', exact: true })).toBeDisabled();
    await factor.fill('1,5');
    await expect(d.locator('.scale-result')).toContainText('That’s ×1.5.');
    await d.getByRole('button', { name: 'Scale', exact: true }).click();
    await expect(status(page)).toContainText('Working quantities at ×1.5.');
    await expect(ingredients(page)).toContainText('600g');

    // Cancel changes nothing.
    await page.getByRole('button', { name: 'Change…' }).click();
    await scaleDialog(page).getByRole('textbox', { name: 'Multiply by' }).fill('3');
    await scaleDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(status(page)).toContainText('×1.5');

    // ×1 is as written.
    await by.getByRole('button', { name: '×1' }).click();
    await expect(status(page)).toHaveCount(0);
    await expect(ingredients(page)).toContainText('400g');
  });

  test('to make a yield; a range from a chosen amount; an approximate anchor; and what can’t anchor, with why', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'once is enough');
    await restoreFixture(page, 'scaling');
    await openPreparation(page, 'Crème anglaise');

    // To make 1.2 l of a 600 ml recipe.
    await page.getByRole('button', { name: 'Scale…' }).click();
    let d = scaleDialog(page);
    await d.getByRole('button', { name: 'To make' }).click();
    await expect(d).toContainText('It makes 600ml as written.');
    await d.getByRole('textbox', { name: 'Make' }).fill('1.2 l');
    await expect(d.locator('.scale-result')).toContainText('That’s ×2.');
    await d.getByRole('textbox', { name: 'Make' }).fill('1.2 kg');
    await expect(d.locator('.scale-result')).toContainText('measured differently from the yield');
    await d.getByRole('textbox', { name: 'Make' }).fill('1.2 l');
    await d.getByRole('textbox', { name: 'Make' }).press('Enter');
    await expect(status(page)).toContainText('Working quantities to make 1.2l (×2).');
    await expect(status(page)).toContainText('lines need your judgement');
    await expect(ingredients(page).getByRole('listitem').filter({ hasText: 'Vanilla pod' })).toContainText('can’t be scaled reliably');
    await expect(ingredients(page).getByRole('listitem').filter({ hasText: 'Salt' })).toContainText('scaled; adjust to taste');
    await expect(ingredients(page)).toContainText('120–180g');

    // What can't anchor is shown, not offered, with the reason.
    await page.getByRole('button', { name: 'Change…' }).click();
    d = scaleDialog(page);
    await d.getByRole('button', { name: 'From what I have' }).click();
    await expect(d.getByRole('radio', { name: /Vanilla pod/ })).toBeDisabled();
    await expect(d.getByRole('radio', { name: /Salt/ })).toBeDisabled();
    await expect(d.locator('.scale-lines__option').filter({ hasText: 'Salt' })).toContainText('adjusted to taste');

    // A range: the amount within it is the chef's to choose; the middle is only offered.
    await d.getByRole('radio', { name: /Caster sugar/ }).check();
    await d.getByRole('textbox', { name: /do you have\?$/ }).fill('150');
    await expect(d.locator('.scale-result')).toContainText('It’s written as a range: choose the amount within it to scale from.');
    await expect(d.getByRole('button', { name: 'Scale', exact: true })).toBeDisabled();
    await d.getByRole('button', { name: 'Use the middle, 75g' }).click();
    await expect(d.locator('.scale-result')).toContainText('That’s ×2.');
    await d.getByRole('button', { name: 'Scale', exact: true }).click();
    await expect(status(page)).toContainText(/from 150g caster sugar, taking 75g of the 60.90g written \(×2\)/);
    await expect(ingredients(page)).toContainText('120–180g');

    // An approximate amount anchors by its nominal amount, and says so.
    await fromWhatIHave(page, /Double cream/, '750ml', 'approximately');
    await expect(status(page)).toContainText('from 750ml double cream (×1.5).');
    await expect(status(page)).toContainText('Approximate: worked out from an approximate amount.');

    // A different kind of measure with nothing recorded to convert it: refused, with why.
    await page.getByRole('button', { name: 'Change…' }).click();
    d = scaleDialog(page);
    await d.getByRole('radio', { name: /Egg yolks/ }).check();
    await d.getByRole('textbox', { name: /do you have\?$/ }).fill('100 ml');
    await expect(d.locator('.scale-result')).toContainText('different kind of measure');
    await expect(d.getByRole('button', { name: 'Scale', exact: true })).toBeDisabled();
    // The chef's own weight for a yolk converts grams: 108 g is six yolks.
    await d.getByRole('textbox', { name: /do you have\?$/ }).fill('216g');
    await expect(d.locator('.scale-result')).toContainText('That’s ×2.');
    await shot(page, 'creme-anglaise-dialog');
    await d.getByRole('button', { name: 'Cancel' }).click();

    // No yield recorded: "To make" says so instead of guessing.
    await openPreparation(page, 'Pickled shallots');
    await page.getByRole('button', { name: 'Scale…' }).click();
    await scaleDialog(page).getByRole('button', { name: 'To make' }).click();
    await expect(scaleDialog(page)).toContainText('No yield is recorded for this recipe');
  });

  test('from the stock there is: 750 ml of the velouté’s 1 l of chicken stock', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'once is enough');
    await restoreFixture(page, 'scaling');
    await openPreparation(page, 'Velouté');
    await fromWhatIHave(page, /1 l Chicken stock|1l Chicken stock/, '750 ml', 'That’s ×0.75.');
    await expect(status(page)).toContainText('from 750ml chicken stock (×0.75).');
    await expect(ingredients(page)).toContainText('45g');
    // What goes into the stock, at the share it now asks for: 750 ml of its 2 l.
    await page.getByText('What goes in').first().click();
    await expect(ingredients(page).getByRole('listitem').filter({ hasText: 'Chicken bones' })).toContainText('750g');
  });

  test('a revised recipe isn’t scaled by an old intention until the chef says so, and then from what they have', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'editing at the desk');
    await restoreFixture(page, 'scaling');
    const dillOil = await openPreparation(page, 'Dill oil');
    await fromWhatIHave(page, /200g Dill/, '350g', 'That’s ×1.75.');

    // A new revision: 250 g of dill now.
    await page.getByRole('link', { name: 'Edit', exact: true }).first().click();
    await expect(page).toHaveURL(/\/library\/edit\//);
    const first = page.locator('.editor-line:not([data-ready]) .editor-line__text').first();
    await first.fill('250g dill');
    await first.press('Tab');
    await expect(page.locator('.editor-bar__status')).toHaveText('Draft saved · not adopted yet');
    await page.getByRole('button', { name: 'Adopt…' }).click();
    const adopt = page.getByRole('dialog', { name: 'Adopt this draft?' });
    await adopt.getByRole('radio', { name: /A revision/ }).check();
    await adopt.getByRole('button', { name: 'Adopt', exact: true }).click();
    await expect(page.getByText('Adopted as revision 2.')).toBeVisible();

    await openApp(page, dillOil);
    await expect(status(page)).toContainText('Last time you worked from 350g dill, on revision 1. This revision is shown as written.');
    await expect(ingredients(page)).toContainText('250g');
    await expect(ingredients(page)).toContainText('400g');
    await expect(ingredients(page)).not.toContainText('700g');
    await shot(page, 'dill-oil-revised', '.recipe');

    // Applied here, it's worked out again from what the chef has: 350 of 250 g is ×1.4, not the old ×1.75.
    await page.getByRole('button', { name: 'Use it on this revision' }).click();
    await expect(status(page)).toContainText('from 350g dill (×1.4).');
    await expect(ingredients(page)).toContainText('560g');

    // The earlier revision still reads as it was written.
    await page.getByRole('link', { name: 'Revision 1' }).click();
    await expect(ingredients(page)).toContainText('200g');
    await expect(status(page)).toContainText('on revision 2');
  });

  test('a dish for a number of portions: theoretical amounts from the amounts per portion', async ({ page }) => {
    await restoreFixture(page, 'scaling');
    await openApp(page, '/library');
    await page.getByRole('button', { name: /Dishes/ }).click();
    await page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /Dill potatoes/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Dill potatoes' })).toBeVisible();
    await page.getByRole('button', { name: 'Portions…' }).click();
    const d = page.getByRole('dialog', { name: 'How many portions?' });
    await d.getByRole('textbox', { name: 'Portions' }).fill('40');
    await d.getByRole('textbox', { name: 'Portions' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'For 40 portions' })).toBeVisible();
    await expect(status(page)).toContainText('What 40 portions need in theory');
    const lines = page.locator('section[aria-labelledby="dish-lines"]').getByRole('listitem');
    await expect(lines.filter({ hasText: 'Potatoes' })).toContainText('6kg');
    await expect(lines.filter({ hasText: 'Potatoes' })).toContainText('150g per portion');
    await expect(lines.filter({ hasText: 'Dill oil' })).toContainText('400ml');
    await expect(lines.filter({ hasText: 'Salt' })).toContainText('no amount per portion recorded');
    await shot(page, 'dish-portions', 'section[aria-labelledby="dish-lines"]');

    await page.getByRole('button', { name: 'Show per portion' }).click();
    await expect(page.getByRole('heading', { name: 'Per portion' })).toBeVisible();
    await expect(lines.filter({ hasText: 'Potatoes' })).toContainText('150g');
  });

  test('another window follows the scale; the scaled page and its dialog pass axe and reflow', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'once is enough');
    await restoreFixture(page, 'scaling');
    const dillOil = await openPreparation(page, 'Dill oil');
    const other = await openAnotherWindow(context);
    await openApp(other, dillOil);
    await expect(status(other)).toHaveCount(0);
    await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
    await expect(status(other)).toContainText('Working quantities at ×2.');
    await expect(ingredients(other)).toContainText('800g');
    await other.close();

    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await openApp(page, dillOil);
      await expectNoAxeViolations(page, `scaled ${scheme}`);
      await page.getByRole('button', { name: 'Change…' }).click();
      await scaleDialog(page).getByRole('button', { name: 'From what I have' }).click();
      await scaleDialog(page).getByRole('radio', { name: /200g Dill/ }).check();
      await expectNoAxeViolations(page, `scale dialog ${scheme}`);
      await scaleDialog(page).getByRole('button', { name: 'Cancel' }).click();
    }
    await openApp(page, dillOil);
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, 'scaled at 200%');
  });

  test('at phone widths: the controls are 48 px and nothing overflows, scaled or in the dialog', async ({ page }, info) => {
    test.skip(info.project.name === 'desk-1400', 'phone widths');
    await restoreFixture(page, 'scaling');
    const dillOil = await openPreparation(page, 'Dill oil');
    await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
    await expect(status(page)).toContainText('×2');
    await expectNoHorizontalOverflow(page, 'scaled');
    await expectNoAxeViolations(page, 'scaled');
    await page.getByRole('button', { name: 'Change…' }).click();
    await scaleDialog(page).getByRole('button', { name: 'From what I have' }).click();
    // Measured settled: the dialog's entrance scales it slightly while it opens.
    await page.evaluate(() => {
      for (const a of document.getAnimations()) if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) a.finish();
    });
    await page.waitForTimeout(400);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.recipe button, .working-scale button, dialog[open] button, dialog[open] input:not([type=radio]), dialog[open] .scale-lines__option')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ name: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30), box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.height < 47.99)
        .map(({ name, box }) => `${name}: ${box.height.toFixed(2)} px`),
    );
    expect(small).toEqual([]);
    await expectNoHorizontalOverflow(page, 'scale dialog');
    await shot(page, 'scale-dialog');
    await scaleDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await openApp(page, dillOil);
    await shot(page, 'dill-oil-scaled', '.recipe');
  });
});
