import { expect, invoke, openAnotherWindow, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, holdStores, keysArrive, openApp } from './helpers';
import { BEURRE_BLANC, LONG_RECIPE } from './recipes';

/**
 * S2.1 journeys: writing a recipe like a notebook. Rapid uninterrupted typing
 * loses nothing; Enter moves on; pasting several lines makes one ingredient per
 * line; Backspace removes an empty row; wording is kept; Details corrects; the
 * review links deliberately; and a draft edited in two windows keeps both
 * versions until the chef chooses (D131–D133). Synthetic recipes only.
 */
const status = (page: Page) => page.locator('.editor-bar__status');
const inputs = (page: Page) => page.locator('.editor-line:not([data-ready]) .editor-line__text');

async function newPreparation(page: Page, name: string) {
  await openApp(page, '/library');
  await page.getByRole('button', { name: 'New preparation…' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New preparation' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/library\/edit\//);
}

test.describe('writing a recipe (S2.1)', () => {
  test('rapid uninterrupted typing loses nothing: the beurre blanc, kept as written', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk keyboard entry');
    await newPreparation(page, 'Beurre blanc');
    await page.getByLabel('New ingredient').focus();
    // No waits between lines: every keystroke must land.
    await page.keyboard.type(BEURRE_BLANC.join('\n'), { delay: 0 });
    await page.keyboard.press('Tab');
    await expect(inputs(page)).toHaveCount(7);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(BEURRE_BLANC.map((l) => l.trim()));
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');

    // Read as intended, shown quietly beside each row.
    const butter = page.locator('.editor-line:not([data-ready])').nth(4);
    await expect(butter.locator('.editor-line__summary')).toContainText('200g · salted butter · cubed and left to soften at room temperature');
    await expect(page.getByRole('region', { name: 'How it reads' }).getByRole('list', { name: 'Ingredients' })).toContainText('salted butter, cubed and left to soften at room temperature');
    // Not linked yet: one quiet line, not a button on every row.
    await expect(page.getByRole('button', { name: /^7 not linked yet · Review$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /as an ingredient/ })).toHaveCount(0);
  });

  test('Enter moves on, Backspace removes an empty row, and pasting several lines makes one ingredient each', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk keyboard entry');
    await newPreparation(page, 'Cassoulet (synthetic)');
    const ready = page.getByLabel('New ingredient');
    await ready.focus();
    await page.keyboard.type('1 carrot, peeled');
    await page.keyboard.press('Enter');
    await page.keyboard.type('x');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    // The emptied row went, and focus came back to the carrot.
    await expect(inputs(page)).toHaveCount(1);
    await expect(inputs(page).first()).toBeFocused();

    // Paste 24 lines into the ready row: exactly 24 populated entries; commas never split.
    await page.getByLabel('New ingredient').focus();
    await page.getByLabel('New ingredient').evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, LONG_RECIPE.join('\n'));
    await expect(inputs(page)).toHaveCount(25);
    expect(await inputs(page).evaluateAll((els) => els.filter((e) => (e as HTMLInputElement).value.trim()).length)).toBe(25);
    await expect(inputs(page).nth(8)).toHaveValue('300g smoked pork belly, in one piece');
    // Every row shows its own line, in order: the ready row became the last line and shows it.
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['1 carrot, peeled', ...LONG_RECIPE.map((l) => l.trim())]);
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
  });

  test('manual correction in Details, and the review links deliberately', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'desk journey');
    await newPreparation(page, 'Gratin (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('200 g butter, a little soft\n1l whole milk');
    await page.keyboard.press('Tab');
    const butter = page.locator('.editor-line').first();
    await expect(butter.locator('.editor-line__summary')).toContainText('“a little soft”');

    // Details: it's preparation. The wording becomes Gus's, because the meaning changed (D131).
    await butter.getByRole('button', { name: 'Details for butter' }).click();
    await expect(butter.getByLabel('Kept as written')).toHaveValue('a little soft');
    await butter.getByRole('button', { name: /It’s preparation/ }).click();
    await expect(butter.getByLabel('Preparation')).toHaveValue('a little soft');
    await expect(butter.locator('.editor-line__text')).toHaveValue('butter 200g (a little soft)');
    await expect(butter.getByLabel('Amount measured')).toBeVisible();
    // D134: the original expression is kept, shown quietly, and can be used again, with Undo.
    await expect(butter.getByText('“200 g butter, a little soft”')).toBeVisible();
    await butter.getByRole('button', { name: 'Use this wording again' }).click();
    await expect(butter.locator('.editor-line__text')).toHaveValue('200 g butter, a little soft');
    await expect(butter.getByLabel('Kept as written')).toHaveValue('a little soft');
    await butter.getByRole('button', { name: 'Undo' }).click();
    await expect(butter.locator('.editor-line__text')).toHaveValue('butter 200g (a little soft)');
    await expect(butter.getByLabel('Preparation')).toHaveValue('a little soft');
    await butter.getByRole('button', { name: 'Details for butter' }).click();

    // The review: add one as a new ingredient (named by the chef), leave the other.
    await page.getByRole('button', { name: '2 not linked yet · Review' }).click();
    const review = page.getByRole('dialog', { name: 'Not linked yet' });
    await expectNoAxeViolations(page, 'review');
    await review.getByRole('button', { name: 'Add as a new ingredient' }).first().click();
    await expect(review.locator('.review-list > li')).toHaveCount(1);
    await review.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: '1 not linked yet · Review' })).toBeVisible();
    await expect(butter.locator('.editor-line__unlinked')).toHaveCount(0);

    // Adopt: the draft becomes the recipe.
    await page.getByRole('button', { name: 'Adopt…' }).click();
    await page.getByRole('dialog', { name: 'Adopt this draft?' }).getByRole('button', { name: 'Adopt', exact: true }).click();
    await expect(page.getByText('Adopted as revision 1.')).toBeVisible();
  });

  test('two windows on one draft: both versions kept, a confirmed removal survives reload, until the chef chooses', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'two windows');
    await newPreparation(page, 'Sauce (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('100ml stock');
    await page.keyboard.press('Tab');
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
    const url = page.url();

    const other = await openAnotherWindow(context);
    await other.goto(url);
    await expect(inputs(other)).toHaveCount(1);
    // Both edit; the first to save keeps the draft; the other's work is kept beside it.
    await inputs(page).first().fill('150ml stock');
    await inputs(page).first().press('Tab');
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
    await inputs(other).first().fill('200ml stock');
    await inputs(other).first().press('Tab');
    await expect(status(other)).toHaveText('Saved as this window’s version · not adopted yet');
    await expect(page.getByText('This draft was also changed in another window.')).toBeVisible();

    // Adopting waits.
    await page.getByRole('button', { name: 'Adopt…' }).click();
    await page.getByRole('dialog', { name: 'Adopt this draft?' }).getByRole('button', { name: 'Adopt', exact: true }).click();
    await expect(page.getByText(/Another window’s version of this draft is still kept/)).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();

    // Survives reload.
    await other.reload();
    await expect(other.getByText('This draft was also changed in another window.')).toBeVisible();

    // Make the other version the draft: a swap; the first is still kept.
    await page.getByRole('button', { name: 'Make it the draft' }).click();
    await expect(inputs(page).first()).toHaveValue('200ml stock');
    await expect(page.locator('.editor-versions__list > li')).toHaveCount(2);
    // Remove the remaining version (explicit, undoable), then adopt.
    await page.getByRole('button', { name: /^Remove/ }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Version brought back.')).toBeVisible();
    await page.getByRole('button', { name: /^Remove/ }).click();
    // D135: once the app has confirmed the removal, it's stored: listed through reload, and can be brought back.
    // (Reloading before the confirmation is the next test.)
    await expect(page.getByText(/^Version removed[.]/)).toBeVisible();
    await page.reload();
    await page.getByText(/^Removed versions · 1$/).click();
    await expect(page.getByRole('button', { name: 'Bring back' })).toBeVisible();
    // Adopting says plainly what it deletes, and offers a way to review it first.
    await page.getByRole('button', { name: 'Adopt…' }).click();
    const adopt = page.getByRole('dialog', { name: 'Adopt this draft?' });
    await expect(adopt.getByText('1 removed version of this draft will be deleted for good when you adopt.')).toBeVisible();
    await adopt.getByRole('button', { name: 'Review removed versions' }).click();
    await expect(page.getByRole('button', { name: 'Bring back' })).toBeVisible();
    await page.getByRole('button', { name: 'Adopt…' }).click();
    await page.getByRole('dialog', { name: 'Adopt this draft?' }).getByRole('button', { name: 'Adopt and delete removed versions' }).click();
    await expect(page.getByText('Adopted as revision 1.')).toBeVisible();

    // The stale window can't bring the adopted draft back.
    await other.reload();
    await inputs(other).first().fill('999ml stock');
    await inputs(other).first().press('Tab');
    await expect(status(other)).not.toHaveText('Draft saved · not adopted yet');
    await other.close();
  });

  test('what one window saves appears in another without reloading (F1)', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'two windows');
    await openApp(page, '/library');
    const other = await openAnotherWindow(context);
    await other.goto(page.url());
    await expect(other.locator('main#main h1')).toHaveText('Library');
    await newPreparation(page, 'Velouté (synthetic)');
    await expect(other.getByText('Velouté (synthetic)').first()).toBeVisible();
    await other.close();
  });

  test('a refresh from another window never replaces what this window is still typing and hasn’t saved (F1)', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'two windows');
    await newPreparation(page, 'Stock (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('100ml stock');
    await page.keyboard.press('Tab');
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
    const other = await openAnotherWindow(context);
    await other.goto(page.url());
    await expect(inputs(other)).toHaveCount(1);
    await keysArrive(other);

    // The other window is mid-edit, and its save can't happen yet (the drafts are busy), so what it shows is unsaved.
    const release = await holdStores(context, ['formulationDrafts']);
    await inputs(other).first().click();
    await other.keyboard.press('Control+A');
    await other.keyboard.type('200ml stock');
    await expect(status(other)).toHaveText('Saving…');
    // Something else is saved from this window: the storage core tells the other window, and every view there re-reads.
    // Listen in the other window for the storage core's change event (Tauri's own event bridge, as the app does).
    await other.evaluate(async () => {
      const t = (window as unknown as { __TAURI_INTERNALS__: { transformCallback: (f: (e: unknown) => void) => number; invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
      const w = window as unknown as { changes: number };
      w.changes = 0;
      await t.invoke('plugin:event|listen', { event: 'gus:changed', target: { kind: 'Any' }, handler: t.transformCallback(() => w.changes++) });
    });
    await invoke(page, 'store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key: 'e2e-refresh', value: Date.now() } }] } } });
    await expect.poll(() => other.evaluate(() => (window as unknown as { changes: number }).changes)).toBeGreaterThan(0);
    // What it was typing is still there, still focused, still waiting to be saved.
    await expect(inputs(other).first()).toHaveValue('200ml stock');
    await expect(inputs(other).first()).toBeFocused();
    await expect(status(other)).toHaveText('Saving…');
    await release();
    await expect(status(other)).toHaveText('Draft saved · not adopted yet');
    await page.reload();
    await expect(inputs(page).first()).toHaveValue('200ml stock');
    await other.close();
  });

  test('two windows on one draft: a removal interrupted before it’s confirmed leaves the version kept, and never says otherwise', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'two windows');
    await newPreparation(page, 'Sauce (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('100ml stock');
    await page.keyboard.press('Tab');
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
    const other = await openAnotherWindow(context);
    await other.goto(page.url());
    await expect(inputs(other)).toHaveCount(1);
    await inputs(page).first().fill('150ml stock');
    await inputs(page).first().press('Tab');
    await expect(status(page)).toHaveText('Draft saved · not adopted yet');
    await inputs(other).first().fill('200ml stock');
    await inputs(other).first().press('Tab');
    await expect(status(other)).toHaveText('Saved as this window’s version · not adopted yet');
    await other.close();
    await expect(page.getByRole('button', { name: 'Make it the draft' })).toBeVisible();

    // The drafts are busy elsewhere, so the removal can't be written yet: the app doesn't claim it has been.
    const release = await holdStores(context, ['formulationDrafts']);
    await page.getByRole('button', { name: /^Remove/ }).click();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(page.getByText(/^Version removed/)).toHaveCount(0);
    await expect(page.getByText(/^Removed versions/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Make it the draft' })).toBeVisible();

    // Interrupted there: the page goes away with the removal unwritten.
    await page.reload({ waitUntil: 'commit' });
    await release();

    // Nothing was lost and nothing half done: both versions are whole, the removal simply didn't happen.
    await expect(inputs(page).first()).toHaveValue('150ml stock');
    await expect(page.getByText(/^Removed versions/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Make it the draft' }).click();
    await expect(inputs(page).first()).toHaveValue('200ml stock');
    await page.getByRole('button', { name: 'Make it the draft' }).click();
    await expect(inputs(page).first()).toHaveValue('150ml stock');
    // And the removal can be done again, this time to the end.
    await page.getByRole('button', { name: /^Remove/ }).click();
    await expect(page.getByText(/^Version removed[.]/)).toBeVisible();
  });

  test('phones: compact rows keep 48 px targets and reflow', async ({ page }, info) => {
    test.skip(info.project.name === 'desk-1400', 'phone journey');
    await newPreparation(page, 'Beurre blanc');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type(BEURRE_BLANC.slice(0, 4).join('\n'));
    await page.keyboard.press('Tab');
    await expect(inputs(page)).toHaveCount(4);
    await page.getByRole('button', { name: /^Details for / }).first().click();
    await page.locator('.editor-line__options').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#ingredients :is(button, select, input, summary)')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ name: (el.innerText || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 30), h: el.getBoundingClientRect().height }))
        .filter(({ h }) => h < 47.99)
        .map(({ name, h }) => `${name}: ${h.toFixed(1)}`),
    );
    expect(small).toEqual([]);
    await expectNoHorizontalOverflow(page, `writing ${info.project.name}`);
    await expectNoAxeViolations(page, `writing ${info.project.name}`);
  });
});
