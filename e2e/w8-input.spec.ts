import { expect, invoke, openAnotherWindow, test, type Page } from './app';
import { keysArrive, openApp, restoreFixture } from './helpers';
import { LONG_RECIPE } from './recipes';

/**
 * W8: desktop input and accessibility (F2_PLAN §3 W8; F1_PLAN §8; D159). What can be
 * checked validly off-screen, in the built app's WebView2 driven over CDP:
 *
 * - A1 and A4 (accent by dead key, Japanese composition) **saved**: emulated with CDP's
 *   IME composition, which is how Windows delivers both to Chromium (a composition, then
 *   the composed text). Emulation, not the OS input method: the foreground session checks
 *   the real keyboard layouts.
 * - A7 plain-text paste: every text field is a plain input or textarea, and the editor's own
 *   paste reads the plain text when formatted text comes with it.
 * - A8 caret kept across windows: another window saving while this one has the caret in a row.
 * - 06B.3 §4: a pressed button that becomes disabled doesn't drop the focus; one main heading.
 * - B6, B8 (names): rows named with what they are, and removal says which.
 * - Sustained authoring: a long recipe entered, pasted, corrected and navigated by keyboard
 *   while another window keeps saving, the wording kept exactly and saved.
 *
 * Narrator itself (B5–B13 as heard) and the real input methods are for the foreground session.
 */

const status = (page: Page) => page.locator('.editor-bar__status');
const inputs = (page: Page) => page.locator('.editor-line:not([data-ready]) .editor-line__text');
const SAVED = 'Draft saved · not adopted yet';

async function newPreparation(page: Page, name: string) {
  await openApp(page, '/library');
  await page.getByRole('button', { name: 'New preparation…' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New preparation' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create and edit' }).click();
  await expect(page).toHaveURL(/\/library\/edit\//);
}

/** What has the focus: a short description, "body" when nothing does. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return 'body';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} ${(el.getAttribute('aria-label') ?? (el as HTMLElement).innerText ?? '').trim().slice(0, 40)}`.trim();
  });

/** Presses a button from the keyboard (focus, then Enter), as a keyboard user does. */
async function pressByKeyboard(page: Page, button: ReturnType<Page['locator']>) {
  await button.focus();
  await page.keyboard.press('Enter');
}

/** Lets the app settle a frame or two (bounded: the hidden window's frames can stall). */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        let n = 0;
        const tick = () => (++n >= 3 ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
        setTimeout(done, 300);
      }),
  );

test.describe('W8: input and accessibility (automated where valid)', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desk-1400', 'desktop input'));
  test.use({ actionTimeout: 15_000 });

  test('A1 and A4: an accent by dead key and a Japanese composition, in rows, steps and the add fields; Enter during a composition only ends it; saved as composed', async ({ page }) => {
    await newPreparation(page, 'Crème (synthetic)');
    const cdp = await page.context().newCDPSession(page);
    const compose = async (pieces: string[], result: string) => {
      for (const p of pieces) await cdp.send('Input.imeSetComposition', { text: p, selectionStart: p.length, selectionEnd: p.length });
      await cdp.send('Input.insertText', { text: result });
    };
    /** Enter pressed while a composition is open: the IME takes it to end the composition. */
    const enterWhileComposing = () => cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });

    // An ingredient row: "200ml crème fraîche", the accents by dead key.
    const ready = page.getByLabel('New ingredient');
    await ready.click();
    await keysArrive(page);
    await page.keyboard.type('200ml cr');
    await compose(['`'], 'è');
    await page.keyboard.type('me fra');
    await compose(['^'], 'î');
    await page.keyboard.type('che');
    await page.keyboard.press('Enter');
    await expect(inputs(page)).toHaveCount(1);
    await expect(inputs(page).first()).toHaveValue('200ml crème fraîche');

    // The next row: "1l 出汁" by composition; an Enter while composing doesn't move on.
    // (Typing in the ready row makes it a line at once, so there are two lines from here.)
    await page.keyboard.type('1l ');
    await expect(inputs(page)).toHaveCount(2);
    const row = inputs(page).nth(1);
    await cdp.send('Input.imeSetComposition', { text: 'だし', selectionStart: 2, selectionEnd: 2 });
    await enterWhileComposing();
    await expect(row, 'Enter during the composition stays in the row').toBeFocused();
    await expect(inputs(page)).toHaveCount(2);
    await cdp.send('Input.insertText', { text: '出汁' });
    await expect(row).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(inputs(page)).toHaveCount(2);
    await expect(inputs(page).nth(1)).toHaveValue('1l 出汁');

    // A method step, added from "Add a step": the same.
    const step = page.getByLabel('Add a step');
    await step.click();
    await page.keyboard.type('Warm the ');
    await cdp.send('Input.imeSetComposition', { text: 'だし', selectionStart: 2, selectionEnd: 2 });
    await enterWhileComposing();
    await expect(page.getByLabel('Step 1', { exact: true }), 'Enter during the composition added no step').toHaveCount(0);
    await cdp.send('Input.insertText', { text: '出汁' });
    await page.keyboard.type(' to 60°C, then whisk in the crème fraîche');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Step 1', { exact: true })).toHaveValue('Warm the 出汁 to 60°C, then whisk in the crème fraîche');

    // Saved as composed: after a reload, the same characters.
    await expect(status(page)).toHaveText(SAVED, { timeout: 10_000 });
    await page.reload();
    await expect(inputs(page)).toHaveCount(2);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['200ml crème fraîche', '1l 出汁']);
    await expect(page.getByLabel('Step 1', { exact: true })).toHaveValue('Warm the 出汁 to 60°C, then whisk in the crème fraîche');
  });

  test('A7: text fields are plain, and lines pasted with their formatting arrive as plain text, one per row', async ({ page }) => {
    await newPreparation(page, 'Paste (synthetic)');
    expect(await page.locator('[contenteditable]:not([contenteditable="false"])').count(), 'no rich-text field anywhere').toBe(0);
    await page.getByLabel('New ingredient').focus();
    await page.getByLabel('New ingredient').evaluate((el) => {
      const data = new DataTransfer();
      data.setData('text/html', '<meta charset="utf-8"><ul><li><b>2 shallots</b>, <i>finely</i> chopped</li><li><span style="color:red">1 lemon</span></li></ul>');
      data.setData('text/plain', '2 shallots, finely chopped\r\n1 lemon\r\n');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(inputs(page)).toHaveCount(2);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['2 shallots, finely chopped', '1 lemon']);
    await expect(status(page)).toHaveText(SAVED, { timeout: 10_000 });
    await page.reload();
    await expect(inputs(page)).toHaveCount(2);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['2 shallots, finely chopped', '1 lemon']);
  });

  test('A8: with the caret in the middle of a row, leaving the window and another window saving keep the caret where it was', async ({ page, context }) => {
    await newPreparation(page, 'Caret (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('2 shallots, finely chopped');
    await page.keyboard.press('Enter');
    await page.keyboard.type('50ml white wine');
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText(SAVED, { timeout: 10_000 });

    const row = inputs(page).first();
    await row.click();
    await keysArrive(page);
    await row.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));

    // The window loses and regains the focus (Alt+Tab, as the page sees it).
    await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    // Meanwhile another window saves (a new preparation of its own): this window hears of the change and
    // every view re-reads. (Two windows on one draft keep both versions, D131–D133: writing.spec.)
    await page.evaluate(async () => {
      const t = (window as unknown as { __TAURI_INTERNALS__: { transformCallback: (f: (e: unknown) => void) => number; invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
      const w = window as unknown as { changes: number };
      w.changes = 0;
      await t.invoke('plugin:event|listen', { event: 'gus:changed', target: { kind: 'Any' }, handler: t.transformCallback(() => w.changes++) });
    });
    const other = await openAnotherWindow(context);
    await newPreparation(other, 'Another window’s (synthetic)');
    await expect.poll(() => page.evaluate(() => (window as unknown as { changes: number }).changes)).toBeGreaterThan(0);
    await frames(page);

    // This window's row, focus and caret are as they were.
    await expect(row).toBeFocused();
    await expect(row).toHaveValue('2 shallots, finely chopped');
    expect(await row.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 2]);
    // Typing goes where the caret was.
    await page.keyboard.type('large ');
    await expect(row).toHaveValue('2 large shallots, finely chopped');
    await page.keyboard.press('Tab');
    await expect(status(page)).toHaveText(SAVED, { timeout: 10_000 });
    await page.reload();
    await expect(inputs(page).first()).toHaveValue('2 large shallots, finely chopped');
    await other.close();
  });

  test('06B.3 §4: a pressed button that becomes disabled keeps the focus nearby, from the keyboard', async ({ page }) => {
    await newPreparation(page, 'Focus (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('1 onion');
    await page.keyboard.press('Enter');
    await page.keyboard.type('1 carrot');
    await page.keyboard.press('Enter');
    await expect(inputs(page)).toHaveCount(2);
    const found: string[] = [];

    // "Add step": the box empties and the button is disabled.
    await page.getByLabel('Add a step').fill('Sweat the onion');
    await pressByKeyboard(page, page.getByRole('button', { name: 'Add step' }));
    await expect(page.getByLabel('Step 1', { exact: true })).toHaveValue('Sweat the onion');
    await frames(page);
    found.push(`Add step → ${await focused(page)}`);

    // A step's "Up": the second step becomes the first, where Up is disabled; then "Remove step".
    await page.getByLabel('Add a step').fill('Season');
    await page.keyboard.press('Enter');
    await page.getByText('Cues, move or split').nth(1).click();
    await pressByKeyboard(page, page.getByRole('button', { name: 'Up', exact: true }));
    await expect(page.getByLabel('Step 1', { exact: true })).toHaveValue('Season');
    await frames(page);
    found.push(`Step up → ${await focused(page)}`);
    await pressByKeyboard(page, page.getByRole('button', { name: /^Remove step/ }));
    await expect(page.getByLabel('Step 2', { exact: true })).toHaveCount(0);
    await frames(page);
    found.push(`Remove step → ${await focused(page)}`);

    // "Move up" on the second row: it becomes the first, where Move up is disabled.
    await page.getByRole('button', { name: 'Details for carrot' }).click();
    await pressByKeyboard(page, page.getByRole('button', { name: 'Move up' }));
    await expect(inputs(page).first()).toHaveValue('1 carrot');
    await frames(page);
    found.push(`Move up → ${await focused(page)}`);

    // "Remove ingredient": the row goes.
    await pressByKeyboard(page, page.getByRole('button', { name: /^Remove ingredient/ }));
    await expect(inputs(page)).toHaveCount(1);
    await frames(page);
    found.push(`Remove ingredient → ${await focused(page)}`);

    // Name, type and tags: "Add tag" empties its box and is disabled.
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /^Focus/ }).click();
    await page.getByRole('button', { name: 'Name, type and tags…' }).click();
    const details = page.getByRole('dialog', { name: /^About / });
    await details.getByLabel('New tag').fill('Sauces');
    await pressByKeyboard(page, details.getByRole('button', { name: 'Add tag' }));
    await expect(details.getByLabel('Sauces')).toBeChecked();
    await frames(page);
    found.push(`Add tag → ${await focused(page)}`);
    // A new type: "Add" closes the little form.
    await details.getByRole('button', { name: 'New…' }).click();
    await details.getByLabel('New type').fill('Emulsion');
    await pressByKeyboard(page, details.getByRole('button', { name: 'Add', exact: true }));
    await expect(details.getByLabel('Type', { exact: true })).toHaveValue(/.+/);
    await frames(page);
    found.push(`Add type → ${await focused(page)}`);

    expect(found.filter((f) => f.endsWith('→ body')), found.join('\n')).toEqual([]);
  });

  test('B8 and names: removal says which; rows are named with what they are', async ({ page }) => {
    await newPreparation(page, 'Names (synthetic)');
    await page.getByLabel('New ingredient').focus();
    await page.keyboard.type('2 shallots, finely chopped');
    await page.keyboard.press('Enter');
    await expect(inputs(page)).toHaveCount(1);
    // The row: its name, and its words as its value (heard together).
    await expect(inputs(page).first()).toHaveAccessibleName(/shallot/i);
    await page.getByRole('button', { name: /^Details for shallot/i }).click();
    await expect(page.getByRole('button', { name: /^Remove ingredient/ })).toHaveAccessibleName(/shallot/i);
    // A step's own controls say which step.
    await page.getByLabel('Add a step').fill('Sweat the shallots');
    await page.keyboard.press('Enter');
    await page.getByText('Cues, move or split').first().click();
    await expect(page.getByRole('button', { name: /^Remove step/ })).toHaveAccessibleName(/1/);
  });

  test('keyboard alone through the Library: a row, its record, a section’s Edit, a dialog and back; every stop shows its ring and is at least 48 px', async ({ page }) => {
    await restoreFixture(page, 'library');
    await openApp(page, '/library');
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Dishes/ }).focus();
    await keysArrive(page);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('list', { name: 'Dishes' })).toBeVisible();

    /** Each Tab stop: what it is, whether its focus ring shows, and its size. */
    const stops: string[] = [];
    const problems: string[] = [];
    const tabTo = async (target: ReturnType<Page['locator']>, limit = 60) => {
      for (let i = 0; i < limit; i++) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const style = getComputedStyle(el);
          const ring = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) || (style.boxShadow !== 'none' && style.boxShadow !== '');
          const box = el.getBoundingClientRect();
          // Text fields and links in running text are sized by their line, not as targets.
          const target = el.matches('a.record-row, button, summary, select, [role=tab]');
          return { name: `${el.tagName.toLowerCase()} ${(el.getAttribute('aria-label') ?? el.innerText ?? '').trim().slice(0, 40)}`, ring, small: target && (box.width < 47.5 || box.height < 47.5) ? `${Math.round(box.width)}×${Math.round(box.height)}` : null };
        });
        if (!stop) {
          problems.push(`Tab ${i + 1}: nothing focused`);
          continue;
        }
        stops.push(stop.name);
        if (!stop.ring) problems.push(`no ring: ${stop.name}`);
        if (stop.small) problems.push(`small: ${stop.name} ${stop.small}`);
        if (await target.evaluate((el) => el === document.activeElement)) return;
      }
      throw new Error(`never reached the target; stops: ${stops.join(' | ')}`);
    };

    // To a row, and Enter opens it: the record's heading has the focus (announced).
    const row = page.getByRole('list', { name: 'Dishes' }).getByRole('link', { name: /^Grilled leeks/ });
    await tabTo(row);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Grilled leeks, romesco' })).toBeVisible();
    await expect(page.locator('h1')).toBeFocused();

    // On to the section's Edit; Enter turns it to Done, the focus staying on it.
    const edit = page.getByRole('button', { name: 'Edit what goes on the dish' });
    await tabTo(edit);
    await page.keyboard.press('Enter');
    const done = page.getByRole('button', { name: 'Done what goes on the dish' });
    await expect(done).toBeFocused();
    // A line's Change opens its dialog; Escape closes it, the focus back on Change.
    const change = page.getByRole('button', { name: 'Change Romesco sauce' });
    await tabTo(change);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Romesco sauce' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Romesco sauce' })).toBeHidden();
    await expect(change).toBeFocused();
    // Shift+Tab back to Done; Enter, and the focus stays on it as Edit.
    for (let i = 0; i < 10 && !(await done.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Shift+Tab');
    await expect(done).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(edit).toBeFocused();

    expect(problems, stops.join(' | ')).toEqual([]);
  });

  test('one main heading on every Library screen, and the window says where it is', async ({ page }) => {
    await restoreFixture(page, 'library');
    const pages: [string, RegExp][] = [];
    await openApp(page, '/library');
    for (const [list, name] of [
      ['Preparations', /^Romesco sauce/],
      ['Dishes', /^Grilled leeks/],
      ['Ingredients', /^Butter(?!milk)/],
      ['Menus', /^À la carte/],
      ['Suppliers', /^Example Wholesale/],
    ] as const) {
      await openApp(page, '/library');
      await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${list}`) }).click();
      await page.getByRole('list', { name: list }).getByRole('link', { name }).click();
      await expect(page.locator('#main h2:visible').first()).toBeVisible();
      pages.push([page.url(), name]);
    }
    const problems: string[] = [];
    const check = async (where: string, name: RegExp) => {
      await expect(page.locator('#main h2:visible').first()).toBeVisible();
      const h1 = await page.locator('h1').count();
      if (h1 !== 1) problems.push(`${where}: ${h1} main headings`);
      const title = await page.title();
      // B5: the window's name says which record it's on (two windows on the Library are told apart).
      if (!name.test(title.replace(/^Editing /, ''))) problems.push(`${where}: title "${title}"`);
    };
    for (const [url, name] of pages) {
      const path = new URL(url).pathname + new URL(url).search;
      await openApp(page, path);
      await check(path, name);
    }
    // The editor.
    await openApp(page, new URL(pages[0]![0]).pathname);
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page).toHaveURL(/\/library\/edit\//);
    await check('editor', /Romesco/);
    expect(problems).toEqual([]);
  });

  test('sustained authoring: a long recipe typed, pasted, corrected and navigated by keyboard while another window keeps saving; every word kept and saved', async ({ page, context }) => {
    await newPreparation(page, 'Cassoulet, long (synthetic)');
    const other = await openAnotherWindow(context);
    await openApp(other, '/library');
    // The other window saves something every 400 ms throughout (each save reaches this window as a change).
    await other.evaluate(() => {
      const t = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
      let n = 0;
      (window as unknown as { saving: number }).saving = window.setInterval(() => {
        void t.invoke('store', { message: { op: 'commit', name: 'gus', commit: { writes: [{ op: 'put', table: 'meta', json: { key: 'e2e-sustained', value: ++n } }] } } });
      }, 400);
    });
    await page.evaluate(() => {
      const w = window as unknown as { blurs: number };
      w.blurs = 0;
      document.addEventListener('focusout', (e) => {
        if (!(e as FocusEvent).relatedTarget) w.blurs++;
      });
    });

    // The first half typed, Enter after each line, without waiting.
    const half = Math.ceil(LONG_RECIPE.length / 2);
    await page.getByLabel('New ingredient').focus();
    await keysArrive(page);
    for (const line of LONG_RECIPE.slice(0, half)) {
      await page.keyboard.type(line, { delay: 8 });
      await page.keyboard.press('Enter');
    }
    // The rest pasted at once.
    await page.getByLabel('New ingredient').evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, LONG_RECIPE.slice(half).join('\r\n'));
    await expect(inputs(page)).toHaveCount(LONG_RECIPE.length);

    // Corrections: up to the third row by arrows, fix a word in the middle, then a typo at the end with Backspace.
    await inputs(page).nth(5).click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(inputs(page).nth(3)).toBeFocused();
    await inputs(page).nth(3).evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));
    await page.keyboard.type('large ');
    await page.keyboard.press('End');
    await page.keyboard.type(', choppedd', { delay: 8 });
    await page.keyboard.press('Backspace');
    await page.keyboard.press('ArrowDown');
    await expect(inputs(page).nth(4)).toBeFocused();

    // Method steps typed straight in.
    const steps = ['Simmer the beans with the aromatics for 1 hour', 'Brown the sausages and the belly in the duck fat', 'Layer everything and bake at 150°C for 3 hours, breaking the crust twice'];
    await page.getByLabel('Add a step').click();
    for (const s of steps) {
      await page.keyboard.type(s, { delay: 8 });
      await page.keyboard.press('Enter');
    }

    const expected = LONG_RECIPE.map((l, i) => (i === 3 ? `${l.slice(0, 2)}large ${l.slice(2)}, chopped` : l.trim()));
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(expected);
    expect(await page.evaluate(() => (window as unknown as { blurs: number }).blurs), 'the focus never fell out of the page while typing').toBe(0);
    await expect(status(page)).toHaveText(SAVED, { timeout: 10_000 });
    await other.evaluate(() => window.clearInterval((window as unknown as { saving: number }).saving));
    await other.close();

    await page.reload();
    await expect(inputs(page)).toHaveCount(expected.length);
    expect(await inputs(page).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(expected);
    for (const [i, s] of steps.entries()) await expect(page.getByLabel(`Step ${i + 1}`, { exact: true })).toHaveValue(s);
    // Still a draft: nothing adopted on its own.
    await expect(status(page)).toHaveText(SAVED);
    void invoke;
  });
});
