import { expect, test } from './app';
import { openApp } from './helpers';

/** The screen scrolls inside <main>, not the window. */
const scrollTop = (page: import('@playwright/test').Page) => page.evaluate(() => document.getElementById('main')!.scrollTop);

test.describe('compositions keep state when switching regions on narrow screens (directive §30)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'narrow screens only');

  test('collection and detail: selection, scroll position and unsaved work survive going back and forth', async ({ page }) => {
    await openApp(page, '/dev/compositions');
    const list = page.locator('[data-region="collection"]');
    const item = list.getByRole('button', { name: 'Example item 25', exact: true });
    await item.scrollIntoViewIfNeeded();
    const listScroll = await scrollTop(page);
    expect(listScroll).toBeGreaterThan(200);
    await item.click();

    const detail = page.locator('[data-region="detail"]');
    await expect(detail.getByTestId('detail-name')).toHaveText('Example item 25');
    await expect(list).toBeHidden();
    await detail.getByLabel('Unsaved note').fill('Half-written thought');
    await page.locator('main#main').evaluate((main) => main.scrollBy({ top: 600, behavior: 'instant' }));
    await page.waitForTimeout(100);
    const detailScroll = await scrollTop(page);

    await detail.getByRole('button', { name: 'Back to items' }).click();
    await expect(list).toBeVisible();
    await expect(list.getByRole('button', { name: 'Example item 25', exact: true })).toHaveAttribute('aria-current', 'true');
    expect(Math.abs((await scrollTop(page)) - listScroll)).toBeLessThan(5);

    await list.getByRole('button', { name: 'Example item 25', exact: true }).click();
    await expect(detail.getByLabel('Unsaved note')).toHaveValue('Half-written thought');
    expect(detailScroll).toBeGreaterThan(100);
    expect(Math.abs((await scrollTop(page)) - detailScroll)).toBeLessThan(5);
  });

  test('content and context: tabs keep each region’s unsaved work, and work from the keyboard', async ({ page }) => {
    await openApp(page, '/dev/compositions');
    const tabs = page.getByRole('tablist', { name: 'Content and Context' });
    await tabs.getByRole('tab', { name: 'Context' }).click();
    await page.getByLabel('Context note').fill('Keep me');
    await tabs.getByRole('tab', { name: 'Context' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.getByRole('tab', { name: 'Content' })).toBeFocused();
    await expect(tabs.getByRole('tab', { name: 'Content' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('Context note')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByLabel('Context note')).toHaveValue('Keep me');
  });
});

test.describe('compositions on the desk', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 900, 'desk only');

  test('regions sit side by side, with no switching needed', async ({ page }) => {
    await openApp(page, '/dev/compositions');
    await expect(page.locator('[data-region="collection"]')).toBeVisible();
    await expect(page.locator('[data-region="detail"]')).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await page.getByRole('button', { name: 'Example item 3', exact: true }).click();
    await expect(page.getByTestId('detail-name')).toHaveText('Example item 3');
  });
});
