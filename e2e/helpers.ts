import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { invoke } from './app';

/** Runs axe (WCAG 2.x A and AA rules). A clean run is not a conformance claim (directive §25). */
export async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  // Judge the settled screen: entrance animations (a notice fading in) would otherwise be caught half-way.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => undefined);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.help}`);
  expect(summary, `axe at ${label}`).toEqual([]);
}

/** Nothing wider than the viewport: content reflows instead of scrolling sideways. */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `horizontal overflow at ${label}`).toBeLessThanOrEqual(0);
}

/** Text at 200 %: the root size doubles, as when the reader enlarges text. */
export async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.evaluate((p) => {
    document.documentElement.style.fontSize = `${(106.25 * p) / 100}%`;
  }, percent);
}

/** Opens the app fresh, waiting for the shell. */
export async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('main#main h1')).toBeVisible();
  // Live queries have answered: nothing is still opening.
  await expect(page.getByText('Opening…')).toHaveCount(0);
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
