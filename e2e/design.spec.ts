import { expect, overlayScrollbars, test, type Locator, type Page } from './app';
import { restoreFixture, expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

/**
 * The canonical design (D125) and compact tablets (D124), on the synthetic showcase
 * notebook: composition, the folded list on compact landscape, state kept on return,
 * tap latency, reduced motion, focus, and axe at phone, compact tablet and desk sizes.
 * Responsive emulation in Chrome: never device evidence (DEVICE_CHECKS.md).
 */

async function importShowcase(page: Page) {
  await restoreFixture(page, 'library');
}

const preparations = (page: Page) => page.getByRole('list', { name: 'Preparations' });
const sideBySide = (page: Page) =>
  page.evaluate(() => {
    const [a, b] = [document.querySelector('.recipe__ingredients'), document.querySelector('.recipe__method')].map((el) => el?.getBoundingClientRect());
    return !!a && !!b && Math.abs(a.top - b.top) < 2 && a.right <= b.left;
  });

test.describe('the canonical design', () => {
  test('Library and recipe composition: wordmark, kitchen, counts, search, formulations, quantities', async ({ page }) => {
    await importShowcase(page);
    await openApp(page, '/library');
    await expect(page.locator('.shell__brand, .shell-nav__brand').filter({ visible: true }).first()).toContainText('gus.');
    await expect(page.locator('.library-head #kitchen-choice')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Preparations 13' })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search the Library' })).toBeVisible();

    // Several formulations: the one in force carries a badge; the full metadata is in one place.
    await preparations(page).getByRole('link', { name: /Hollandaise/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Hollandaise' })).toBeVisible();
    await expect(page.locator('.formulation-card__badge')).toHaveCount(1);
    await expect(page.locator('.record__summary')).toContainText('In force in Example Kitchen: its own formulation');
    await page.getByText('About this formulation').click();
    await expect(page.locator('.formulation-about__list')).toContainText('Workplace status');
    await page.locator('.formulation-card').filter({ hasText: 'Your practice' }).click();
    await page.getByRole('button', { name: 'Use this one in Example Kitchen' }).click();
    await expect(page.getByText('In force in Example Kitchen from now on.')).toBeVisible();
    await expect(page.locator('.formulation-card[aria-current="true"] .formulation-card__badge')).toBeVisible();

    // One formulation: no badge, no marker; quantities set apart from units, the text unchanged.
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Braised short rib/ }).click();
    await expect(page.locator('.formulation-card__badge')).toHaveCount(0);
    await expect(page.locator('.recipe-line__quantity').first()).toHaveText('2.5kg');
    await expect(page.locator('.recipe-line__quantity .quantity__unit').first()).toHaveText('kg');

    // An unresolved formulation in force is unmistakable: an experimental one is never in force by default.
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Shaved fennel salad/ }).click();
    const notice = page.locator('.formulations .alert[data-variant="warning"]');
    await expect(notice).toContainText('Not in force in Example Kitchen.');
    await expect(notice).toContainText('None can be used here automatically');
    await expect(page.locator('.formulation-card__badge')).toHaveCount(0);
  });

  test('every interface answers taps at once, including a tap made while a record is still arriving', async ({ page }) => {
    await importShowcase(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __down: number; __until: (t: () => boolean) => Promise<number> };
      w.__down = 0;
      addEventListener('pointerdown', () => (w.__down = performance.now()), { capture: true });
      w.__until = (t) =>
        new Promise((resolve) => {
          const started = performance.now();
          const check = () => {
            if (w.__down && t()) return resolve(Math.round(performance.now() - w.__down));
            if (performance.now() - started > 5000) return resolve(-1);
            setTimeout(check, 4);
          };
          check();
        });
    });
    // Real clicks at the control's position, with no waiting for movement to stop.
    const tap = async (locator: Locator, until: string) => {
      await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const box = (await locator.boundingBox())!;
      await page.evaluate(() => ((window as unknown as { __down: number }).__down = 0));
      const measured = page.evaluate((src) => (window as unknown as { __until: (t: () => boolean) => Promise<number> }).__until(new Function(`return ${src}`) as () => boolean), until);
      await page.mouse.click(box.x + box.width / 2, box.y + Math.min(box.height / 2, 20));
      return measured;
    };
    for (let round = 0; round < 2; round++) {
      await openApp(page, '/library');
      const open = await tap(preparations(page).getByRole('link', { name: /Braised short rib/ }), `document.querySelector('.record__name')?.textContent === 'Braised short rib' && !!document.querySelector('.scale-control')`);
      const scale = await tap(page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }), `!!document.querySelector('.recipe-lines')?.textContent?.includes('5kg')`);
      for (const [what, ms] of [['open', open], ['×2 during the entrance', scale]] as const) {
        expect(ms, what).toBeGreaterThanOrEqual(0);
        expect(ms, what).toBeLessThan(500);
      }
      // The scale is kept (F2-S): back to as written for the next round.
      await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' }).click();
    }
  });

  test('reduced motion: nothing visibly animates when records open', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await importShowcase(page);
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Brioche/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Brioche' })).toBeVisible();
    // LooseLeaf's reduced-motion rule shortens any transition or animation to 0.01 ms rather than
    // removing it, so those may still be listed for an instant: none may last longer than 1 ms.
    const visible = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => Number(a.effect?.getComputedTiming().duration ?? 0) > 1)
        .map((a) => `${a.constructor.name} on ${(a.effect as KeyframeEffect | null)?.target?.className}`),
    );
    expect(visible).toEqual([]);
  });

  test('focus moves to the new heading; its ring shows for the keyboard, not after a tap', async ({ page }) => {
    await importShowcase(page);
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Dashi/ }).click();
    const heading = page.locator('h1');
    await expect(heading).toBeFocused();
    expect(await heading.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Dashi/ }).focus();
    await page.keyboard.press('Enter');
    await expect(heading).toBeFocused();
    expect(await heading.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  });
});

test.describe('Windows desk windows, with native scrollbars', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'sets its own viewports');

  test('the recipe sits side by side only when its record really has the room (scrollbars counted), and never overflows', async ({ page }) => {
    await importShowcase(page);
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Braised short rib/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Braised short rib' })).toBeVisible();
    for (const width of [1000, 1133, 1200, 1280, 1400, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const room = await page.evaluate(() => {
        const record = document.querySelector<HTMLElement>('.record')!;
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return { content: record.clientWidth - parseFloat(getComputedStyle(record).paddingLeft) - parseFloat(getComputedStyle(record).paddingRight), needed: 40.75 * rem }; // bounds.ts: RECIPE_SIDE_BY_SIDE
      });
      expect(await sideBySide(page), `${width} px: record ${Math.round(room.content)} px, needs ${room.needed} px`).toBe(room.content >= room.needed);
      await expectNoHorizontalOverflow(page, `${width} px`);
    }
  });
});

test.describe('compact tablets (D124; emulated, not device evidence)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'sets its own viewports');
  // Tablets draw scrollbars over the content; Windows' WebView2 gives each scrolling region a
  // 15 px bar of its own, which on its own stacks the recipe at 1133 px (F1 report). Emulate the tablet.
  test.beforeEach(async ({ page }) => overlayScrollbars(page));

  test('portrait stacks the recipe; landscape folds the list away so the recipe sits side by side', async ({ page }) => {
    await importShowcase(page);
    // 600×960: one region at a time; the record (33 rem) keeps ingredients and method stacked.
    await page.setViewportSize({ width: 600, height: 960 });
    await openApp(page, '/library');
    await preparations(page).getByRole('link', { name: /Braised short rib/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Braised short rib' })).toBeVisible();
    expect(await sideBySide(page)).toBe(false);

    // 960×600: too narrow for list and a useful recipe together, so the list folds away.
    await page.setViewportSize({ width: 960, height: 600 });
    await expect(page.locator('.regions')).toHaveAttribute('data-wide', 'false');
    await expect.poll(() => sideBySide(page)).toBe(true);
    await expect(page.getByRole('button', { name: 'Back to library' })).toBeVisible();

    // 1133×744: still a focused record rather than a list beside a cramped one (W7a: side by side
    // needs both comfortable widths, 71 rem); the recipe side by side in the record.
    await page.setViewportSize({ width: 1133, height: 744 });
    await expect(page.locator('.regions')).toHaveAttribute('data-wide', 'false');
    await expect.poll(() => sideBySide(page), { message: '1133×744' }).toBe(true);

    // The desk: list and record together, the recipe side by side.
    await page.setViewportSize({ width: 1400, height: 900 });
    await expect(page.locator('.regions')).toHaveAttribute('data-wide', 'true');
    await expect.poll(() => sideBySide(page), { message: '1400×900' }).toBe(true);

    // Larger text folds and stacks sooner: at 960×600 and 150 % text the recipe stacks, with nothing cut off.
    await page.setViewportSize({ width: 960, height: 600 });
    await setTextSize(page, 150);
    await expect.poll(() => sideBySide(page)).toBe(false);
    await expectNoHorizontalOverflow(page, '960×600 at 150 %');
  });

  test('with the list folded away, returning keeps its search, list, kitchen and scroll position', async ({ page }) => {
    await importShowcase(page);
    await page.setViewportSize({ width: 960, height: 600 });
    await openApp(page, '/library');
    // W6: the field searches the notebook; its results take the lists' place while it holds words.
    const search = page.getByRole('searchbox', { name: 'Search the Library' });
    await search.fill('b');
    const results = page.getByRole('region', { name: 'Search results' });
    await expect(results).toHaveAttribute('data-query', 'b');
    const scroller = page.locator('#main');
    // Scrolled down to the result before it is tapped (a click would scroll it into view itself, after the position was read).
    const brioche = results.getByRole('link', { name: /^Brioche/ }).first();
    await scroller.evaluate((el) => el.scrollTo({ top: 120, behavior: 'instant' }));
    await brioche.scrollIntoViewIfNeeded();
    const scrolled = await scroller.evaluate((el) => el.scrollTop);
    expect(scrolled).toBeGreaterThan(0);
    await brioche.click();
    await expect(page.getByRole('heading', { level: 2, name: 'Brioche' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to library' }).click();
    await expect(search).toHaveValue('b');
    await expect(results).toBeVisible();
    await expect(page.locator('#kitchen-choice')).toHaveValue(/.+/);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(scrolled);
    // Emptied, the lists are back as they were.
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(page.getByRole('button', { name: /Preparations/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(preparations(page).getByRole('link')).toHaveCount(13);
  });

  test('every composition passes axe and reflows, light and dark, phone to desk', async ({ page }) => {
    test.setTimeout(180_000);
    await importShowcase(page);
    await openApp(page, '/library');
    const rib = (await preparations(page).getByRole('link', { name: /Braised short rib/ }).getAttribute('href'))!;
    const hollandaise = (await preparations(page).getByRole('link', { name: /Hollandaise/ }).getAttribute('href'))!;
    for (const size of [
      { width: 390, height: 844 },
      { width: 600, height: 960 },
      { width: 960, height: 600 },
      { width: 744, height: 1133 },
      { width: 1133, height: 744 },
      { width: 1400, height: 900 },
    ]) {
      await page.setViewportSize(size);
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const path of ['/library', rib, 'scaled', hollandaise]) {
          // "scaled": the short rib at ×2 with its nested preparation open; reset after (F2-S keeps a scale).
          await openApp(page, path === 'scaled' ? rib : path);
          if (path === 'scaled') {
            await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
            await page.getByText(/^What goes in/).first().click();
          }
          await expectNoAxeViolations(page, `${size.width}×${size.height} ${scheme} ${path}`);
          await expectNoHorizontalOverflow(page, `${size.width}×${size.height} ${scheme} ${path}`);
          if (path === 'scaled') await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' }).click();
        }
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, rib);
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, 'recipe at 200 %');
  });
});
