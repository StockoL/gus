import { expect, invoke, test, type BrowserContext, type Page } from './app';
import { holdStores, openApp } from './helpers';
import { BEURRE_BLANC } from './recipes';

/**
 * Navigation focus (post-acceptance maintenance, Dec 2026). After navigating, focus
 * moves to the new screen's heading so it's announced; but a delayed move never
 * overrides something the chef has done since. Late data is produced by holding
 * the real table in the storage core (helpers.ts → holdStores), not by timing.
 */
const inputs = (page: Page) => page.locator('.editor-line:not([data-ready]) .editor-line__text');
const heading = (page: Page) => page.locator('main#main h1');

async function newPreparation(page: Page, name: string) {
  await openApp(page, '/library');
  await page.getByRole('button', { name: 'New preparation…' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New preparation' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/library\/edit\//);
}

/** A draft waiting in the Library, reached by a fresh load, so its editor's data isn't loaded yet. */
async function draftWaiting(page: Page) {
  await newPreparation(page, 'Beurre blanc');
  await expect(heading(page)).toHaveText('Beurre blanc');
  await openApp(page, '/library');
  return page.locator('.library-drafts').getByRole('link', { name: 'Beurre blanc' });
}

/** Focuses the ingredient field the instant it's in the page: before any after-paint effect can run. */
async function focusFieldOnArrival(page: Page) {
  await page.evaluate(() => {
    const seen = new MutationObserver(() => {
      const field = document.querySelector<HTMLInputElement>('.editor-line[data-ready] .editor-line__text');
      if (!field) return;
      seen.disconnect();
      field.focus();
      document.documentElement.dataset.testFocused = 'true';
    });
    seen.observe(document.body, { subtree: true, childList: true });
  });
}

test.describe('navigation focus', () => {
  // F10 stage B §5.5: the app's own focus at opening isn't the chef's keyboard.
  test('opening on the last screen, or in a second window, focuses the heading without a ring until a key is pressed', async ({ page, context }) => {
    const ring = (p: Page) => heading(p).evaluate((h) => getComputedStyle(h).outlineStyle);
    await openApp(page, '/library');
    await page.goto('/');
    await expect(page).toHaveURL(/\/library$/);
    await expect(heading(page)).toHaveText('Library');
    await expect(heading(page)).toBeFocused();
    expect(await ring(page)).toBe('none');
    // A key, and the same heading shows where the keyboard is; so does what Tab reaches next.
    await page.keyboard.press('ArrowRight');
    await expect(heading(page)).toBeFocused();
    expect(await ring(page)).toBe('solid');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe('solid');

    if ((page.viewportSize()?.width ?? 0) !== 1400) return;
    const [second] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Control+N')]);
    await second.waitForFunction(() => '__TAURI_INTERNALS__' in window);
    await expect(heading(second)).toHaveText('Library');
    await expect(heading(second)).toBeFocused();
    expect(await ring(second)).toBe('none');
    for (const label of (await invoke<string[]>(page, 'plugin:window|get_all_windows')).filter((l) => l !== 'main')) await invoke(page, 'test_close_window', { label });
  });

  test('ordinary navigation, by tap and by keyboard, focuses the new heading; Tab carries on from it', async ({ page }) => {
    await openApp(page, '/library');
    await page.getByRole('link', { name: 'Journal' }).click();
    await expect(heading(page)).toHaveText('Journal');
    await expect(heading(page)).toBeFocused();
    await page.getByRole('link', { name: 'Library', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText('Library');
    await expect(heading(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(heading(page)).not.toBeFocused();
    expect(await page.evaluate(() => document.getElementById('main')!.contains(document.activeElement))).toBe(true);
    await page.goBack();
    await expect(heading(page)).toHaveText('Journal');
    await expect(heading(page)).toBeFocused();
  });

  test('a heading that arrives late (delayed data) still takes focus when the chef has done nothing since', async ({ page, context }) => {
    const draft = await draftWaiting(page);
    const release = await holdStores(context, ['formulations']);
    await draft.click();
    await expect(page.getByText('Opening…')).toBeVisible();
    await release();
    await expect(heading(page)).toHaveText('Beurre blanc');
    await expect(heading(page)).toBeFocused();
  });

  test('it never takes focus from an ingredient field: rapid typing after delayed data keeps every line', async ({ page, context }) => {
    const draft = await draftWaiting(page);
    const release = await holdStores(context, ['formulations']);
    await draft.click();
    await expect(page.getByText('Opening…')).toBeVisible();
    await focusFieldOnArrival(page);
    await release();
    await page.waitForFunction(() => document.documentElement.dataset.testFocused === 'true');
    await page.keyboard.type(BEURRE_BLANC.join('\n'), { delay: 0 });
    await page.keyboard.press('Tab');
    await expect(inputs(page)).toHaveCount(BEURRE_BLANC.length);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(BEURRE_BLANC.map((l) => l.trim()));
  });

  test('a title that changes late (the Library’s list arriving) never takes focus from the search field', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the list and the record are side by side on the desk');
    await newPreparation(page, 'Beurre blanc');
    // A fresh load, and a store only the Library's list reads: nothing is answered from a cache.
    await page.reload();
    await expect(heading(page)).toHaveText('Beurre blanc');
    const release = await holdStores(context, ['dishes']);
    await page.getByRole('link', { name: 'Back to the recipe' }).click();
    await expect(heading(page)).toHaveText('Library');
    const search = page.getByRole('searchbox');
    await search.click();
    await page.keyboard.type('beu');
    await release();
    await expect(heading(page)).toHaveText(/Beurre blanc/);
    await page.keyboard.type('rre');
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('beurre');
  });

  test('a screen left while its data was still coming can’t move focus on the next screen', async ({ page, context }) => {
    const draft = await draftWaiting(page);
    const release = await holdStores(context, ['formulations']);
    await draft.click();
    await expect(page.getByText('Opening…')).toBeVisible();
    await page.getByRole('link', { name: 'Journal' }).click();
    await expect(heading(page)).toBeFocused();
    await page.getByRole('button', { name: 'Capture' }).focus();
    await release();
    await settled(context);
    await expect(heading(page)).toHaveText('Journal');
    await expect(page.getByRole('button', { name: 'Capture' })).toBeFocused();
  });
});

/** The held data has really been delivered: the same table answers a new read, then a frame passes. */
async function settled(context: BrowserContext) {
  const page = context.pages()[0]!;
  await invoke(page, 'store', { message: { op: 'count', name: 'gus', table: 'formulations' } });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))));
}
