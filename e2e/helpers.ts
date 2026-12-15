import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { invoke } from './app';

/** Runs axe (WCAG 2.x A and AA rules). A clean run is not a conformance claim (directive §25). */
export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  // Judge the settled screen: entrance animations (a notice fading in) would otherwise be caught half-way.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => undefined);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.help} at ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary, `axe at ${label}`).toEqual([]);
}

/** Nothing wider than the viewport: content reflows instead of scrolling sideways. */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `horizontal overflow at ${label}`).toBeLessThanOrEqual(0);
}

/**
 * Overflow inside the page (W7a obligation 1, W7b §9): content that runs past the region,
 * record or dialog holding it, or a box that scrolls sideways inside itself, which the page's
 * own width never shows. Run in the page: `page.evaluate(internalOverflow)`. Returns what
 * overflows, by where; nothing when all is well. Hidden and screen-reader-only text are skipped.
 */
export function internalOverflow(): string[] {
  const problems: string[] = [];
  const frames = '.regions__region, .record, dialog[open], .composition-focused, #main';
  const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0]}` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
  for (const el of document.querySelectorAll<HTMLElement>('#main *, dialog[open] *')) {
    if (!el.offsetParent || el.closest('.visually-hidden, [hidden]')) continue;
    const style = getComputedStyle(el);
    if (style.position === 'fixed' || style.position === 'absolute') continue;
    if (['auto', 'scroll'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1) problems.push(`scrolls sideways: ${name(el)} (${el.scrollWidth - el.clientWidth}px)`);
    const frame = el.parentElement?.closest<HTMLElement>(frames);
    if (!frame) continue;
    const b = el.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    if (b.width > 0 && (b.right > f.right + 1 || b.left < f.left - 1)) problems.push(`past ${name(frame).split(' ')[0]}: ${name(el)} (${Math.round(Math.max(b.right - f.right, f.left - b.left))}px)`);
  }
  return [...new Set(problems)].slice(0, 20);
}

/** Text at 200 %: the root size doubles, as when the reader enlarges text. */
export async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.evaluate((p) => {
    document.documentElement.style.fontSize = `${(106.25 * p) / 100}%`;
  }, percent);
}

/** The native notebook fixtures (tests/fixtures/notebooks): synthetic Gus backups made by Gus's own data layer. */
export type NotebookFixture = 'library' | 'composition' | 'states' | 'kitchen' | 'scaling';
export const fixturePath = (name: NotebookFixture): string => join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'notebooks', `${name}.zip`);

/**
 * Restores a native fixture through Settings → Restore from a backup, as the
 * chef restores one: the native dialog is answered by the test build's queue,
 * the app starts again and says what it restored. The kitchen is then chosen in
 * the Library (a restore brings the notebook, not this computer's choice of kitchen).
 */
export async function restoreFixture(page: Page, name: NotebookFixture): Promise<void> {
  await openApp(page, '/settings');
  await page.getByRole('button', { name: 'Restore from a backup' }).click();
  await invoke(page, 'test_choose_next', { path: fixturePath(name) });
  await Promise.all([page.waitForEvent('load', { timeout: 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
  await expect(page.getByRole('status').filter({ hasText: `Restored from ${name}.zip` })).toBeVisible({ timeout: 30_000 });
  await takeEditingHere(page);
  await openApp(page, '/library');
  await page.getByLabel('Kitchen').selectOption({ label: 'Example Kitchen' });
}

/**
 * A new installation that restores a backup doesn't gain editing authority by
 * it (F9; D178 U-2): the chef takes it deliberately, on Settings → Transfer,
 * after the warning. Call on Settings.
 */
export async function takeEditingHere(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Take editing authority here…' }).click();
  await page.getByRole('button', { name: 'Take editing authority here', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Editing authority taken here' })).toBeVisible();
}

/** Opens the app fresh, waiting for the shell. */
export async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('main#main h1')).toBeVisible();
  // Live queries have answered: nothing is still opening.
  await expect(page.getByText('Opening…')).toHaveCount(0);
  await keysArrive(page);
}

/**
 * Waits until typed keys reach the page. For a moment after a load, keys sent to
 * an off-screen test window that was never activated are dropped before the page
 * sees them (measured: no keydown at all in 2 of 3 runs, none lost after 1.5 s).
 * A user's window is activated, so this is the test set-up's limitation, not the
 * app's; Shift alone is the probe because the app ignores it (inputModality.ts).
 */
export async function keysArrive(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { keySeen?: boolean };
    w.keySeen = false;
    addEventListener('keydown', () => (w.keySeen = true), { capture: true, once: true });
  });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Shift');
    if (await page.evaluate(() => (window as unknown as { keySeen?: boolean }).keySeen)) return;
    await page.waitForTimeout(100);
  }
  throw new Error('typed keys never reached the page');
}

/**
 * Holds tables of the working notebook, as another window busy with them would:
 * the app's reads and writes of them wait until the returned function is
 * called (test builds only: src-tauri/src/hold.rs). Delayed data on demand,
 * with no timing involved.
 */
export async function holdStores(context: BrowserContext, tables: string[]): Promise<() => Promise<void>> {
  const page = context.pages()[0]!;
  await invoke(page, 'test_hold', { tables });
  return async () => {
    await invoke(page, 'test_release');
  };
}
