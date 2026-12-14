import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './app';
import { chooseMepExport, keysArrive, openApp } from './helpers';

/**
 * Resizing is not navigation (W7a, F2-14): across every structural transition (the list
 * folding beside a record, the editor's two regions becoming tabs, the navigation becoming
 * a rail or a bar) the route, the record, the list's selection and scroll, the reading
 * position, drafts, the focus, the caret and selection, and an IME composition are kept.
 * Windows WebView2 at emulated sizes: never device evidence.
 */
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mepImport', 'fixtures', 'mep-v14-composition-synthetic.zip');
const LONG = /Slow-roasted heritage carrots/;

async function importFixture(page: Page) {
  await openApp(page, '/settings');
  await chooseMepExport(page, FIXTURE);
  await expect(page.getByRole('status').filter({ hasText: 'Imported:' })).toBeVisible({ timeout: 30_000 });
}

async function resize(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

const wide = (page: Page) => page.locator('.regions').first().getAttribute('data-wide');
/** The method step at the top of what's in view (the reading position), and where it is on screen. */
const readingAt = (page: Page) =>
  page.evaluate(() => {
    const record = document.querySelector<HTMLElement>('[data-region="detail"]')!;
    const scroller = record.scrollHeight > record.clientHeight + 1 && getComputedStyle(record).overflowY !== 'visible' ? record : document.getElementById('main')!;
    const top = Math.max(scroller.getBoundingClientRect().top, record.getBoundingClientRect().top);
    const steps = [...document.querySelectorAll('.record .method-steps > li')];
    // More than a sliver showing (as Compositions.tsx judges it).
    const index = steps.findIndex((li) => {
      const b = li.getBoundingClientRect();
      return b.bottom > top + Math.min(24, b.height / 2);
    });
    return { index, y: Math.round(steps[index]!.getBoundingClientRect().top) };
  });

/** Where a method step is on screen now. */
const stepY = (page: Page, index: number) => page.locator('.record .method-steps > li').nth(index).evaluate((el) => Math.round(el.getBoundingClientRect().top));

test.describe('resizing keeps the working context (W7a, F2-14)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'sets its own viewports');
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await importFixture(page);
  });

  test('reading: the record, the reading position and the list’s place survive folding and unfolding', async ({ page }) => {
    await resize(page, 1500);
    await openApp(page, '/library');
    const list = page.getByRole('list', { name: 'Preparations' });
    await list.getByRole('link', { name: LONG }).click();
    await expect(page.locator('.record__name')).toContainText('Slow-roasted heritage carrots');
    expect(await wide(page)).toBe('true');
    const url = page.url();

    // The list scrolled down; the record scrolled to its sixth step.
    const listRegion = page.locator('[data-region="collection"]');
    await listRegion.evaluate((el) => el.scrollTo({ top: 400, behavior: 'instant' }));
    await page.locator('.record .method-steps > li').nth(5).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    const before = await readingAt(page);
    expect(before.index).toBeGreaterThan(2);

    // Narrower: one region at a time. Same route, the record shown, the same step where it was.
    for (const width of [1300, 1000, 760]) {
      await resize(page, width);
      expect(await wide(page), `${width}`).toBe('false');
      expect(page.url()).toBe(url);
      await expect(page.locator('.record__name')).toBeVisible();
      await expect(listRegion).toBeHidden();
      // The step reading had got to is where it was on screen (the main area's top may move, as the heading steps back).
      expect(Math.abs((await stepY(page, before.index)) - before.y), `step ${before.index + 1} on screen at ${width} px`).toBeLessThan(40);
    }
    await expect(page.getByRole('button', { name: 'Back to library' })).toBeVisible();

    // Wider again: the list beside it, scrolled where it was, the chosen record still marked.
    await resize(page, 1500);
    expect(await wide(page)).toBe('true');
    expect(page.url()).toBe(url);
    expect(Math.abs((await listRegion.evaluate((el) => el.scrollTop)) - 400)).toBeLessThan(40);
    await expect(list.getByRole('link', { name: LONG })).toHaveAttribute('aria-current', 'page');
    expect(Math.abs((await stepY(page, before.index)) - before.y), 'on screen on the way back').toBeLessThan(40);
  });

  test('searching the list while a record is open: folding keeps the field, its text, focus and caret', async ({ page }) => {
    await resize(page, 1500);
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: LONG }).click();
    await expect(page.locator('.record__name')).toContainText('Slow-roasted');
    const url = page.url();
    const search = page.getByRole('searchbox', { name: 'Find in preparations' });
    await search.click();
    await keysArrive(page);
    await page.keyboard.type('conf');
    await search.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));

    await resize(page, 1000);
    expect(await wide(page)).toBe('false');
    expect(page.url(), 'resizing is not navigation').toBe(url);
    await expect(search).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('conf');
    expect(await search.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 2]);
    await page.keyboard.type('X');
    await expect(search).toHaveValue('coXnf');
    await page.keyboard.press('Backspace');

    // Choosing a record in the list shows it, as on a narrow screen.
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: /Confit duck leg/ }).click();
    await expect(page.locator('.record__name')).toContainText('Confit duck leg');
    await expect(page.locator('[data-region="collection"]')).toBeHidden();
  });

  test('editing: typing, the caret and selection, unsaved text and an IME composition survive the editor folding into tabs', async ({ page }) => {
    await resize(page, 1500);
    await openApp(page, '/library');
    await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: LONG }).click();
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page.locator('[data-region="preview"]')).toBeVisible();
    expect(await wide(page)).toBe('true');
    const url = page.url();

    // Typing in a method step, then a selection in the middle of it.
    const area = page.getByLabel('Step 2', { exact: true });
    await area.click();
    await keysArrive(page);
    await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
    await page.keyboard.type(' Keep the tops.');
    await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 12));
    const text = await area.inputValue();
    // Count blurs: the field must never lose focus during the change.
    await area.evaluate((el) => {
      (window as unknown as { blurs: number }).blurs = 0;
      el.addEventListener('blur', () => (window as unknown as { blurs: number }).blurs++);
    });

    await resize(page, 1000);
    expect(await wide(page)).toBe('false');
    expect(page.url()).toBe(url);
    await expect(page.getByRole('tab', { name: 'Edit' })).toHaveAttribute('aria-selected', 'true');
    await expect(area).toBeVisible();
    await expect(area).toBeFocused();
    await expect(area).toHaveValue(text);
    expect(await area.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([6, 12]);
    expect(await page.evaluate(() => (window as unknown as { blurs: number }).blurs)).toBe(0);

    // An IME composition started at one width and committed at another arrives once, whole.
    await area.evaluate((el: HTMLTextAreaElement) => {
      el.setSelectionRange(el.value.length, el.value.length);
      const w = window as unknown as { ime: string[] };
      w.ime = [];
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend'] as const) el.addEventListener(type, () => w.ime.push(type));
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'かつお', selectionStart: 3, selectionEnd: 3 });
    await resize(page, 1500);
    await resize(page, 1000);
    expect(await page.evaluate(() => (window as unknown as { ime: string[] }).ime), 'the composition is not ended by resizing').not.toContain('compositionend');
    await cdp.send('Input.insertText', { text: '鰹' });
    await expect(area).toHaveValue(`${text}鰹`);
    expect(await page.evaluate(() => (window as unknown as { ime: string[] }).ime.filter((t) => t === 'compositionend'))).toHaveLength(1);
    expect(await page.evaluate(() => (window as unknown as { blurs: number }).blurs)).toBe(0);

    // The unsaved text is saved as a draft as usual, and reads in the preview once side by side again.
    await expect(page.locator('.editor-bar__status')).toHaveText(/Draft saved/, { timeout: 10_000 });
    await resize(page, 1500);
    expect(await wide(page)).toBe('true');
    await expect(page.locator('[data-region="preview"]')).toContainText('鰹');
    await expect(area).toBeFocused();
  });

  test('navigation: a focused place stays focused as the bar becomes a rail and a sidebar', async ({ page }) => {
    await resize(page, 800);
    await openApp(page, '/library');
    const library = page.locator('.shell-nav').getByRole('link', { name: 'Library' });
    await library.focus();
    for (const width of [1000, 1500, 1000, 800]) {
      await resize(page, width);
      await expect(library, `${width} px`).toBeFocused();
      await expect(library).toHaveAttribute('aria-current', 'page');
      await expect(library).toHaveAccessibleName('Library');
    }
  });
});
