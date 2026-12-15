import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, type Page } from './app';
import { restoreFixture, openApp } from './helpers';

/**
 * Review screenshots of the canonical design on the synthetic library notebook:
 * phone, compact tablet (8-inch and iPad mini sizes, portrait and landscape) and
 * desk, light and dark. Opt-in only:
 *   $env:SHOTS='C:\…\shots'; npx playwright test e2e/design-shots.spec.ts --project=phone-390
 * SHOTS_DEVICES narrows the devices; SHOTS_FORMAT=jpeg writes compressed JPEGs at CSS pixel size.
 */
const OUT = process.env.SHOTS;
const DEVICES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet8-portrait', width: 600, height: 960 },
  { name: 'tablet8-landscape', width: 960, height: 600 },
  { name: 'tablet-portrait', width: 744, height: 1133 },
  { name: 'tablet-landscape', width: 1133, height: 744 },
  { name: 'desk', width: 1400, height: 900 },
].filter((d) => !process.env.SHOTS_DEVICES || process.env.SHOTS_DEVICES.split(',').includes(d.name));

async function importFixture(page: Page) {
  await restoreFixture(page, 'library');
}

test.describe('design screenshots', () => {
  test.skip(!OUT, 'set SHOTS to a folder to take screenshots');
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 390, 'sets its own viewports');

  test('the same screens on every device and scheme', async ({ page }) => {
    test.setTimeout(900_000);
    mkdirSync(OUT!, { recursive: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await importFixture(page);
    await openApp(page, '/library');
    const href = async (name: RegExp) => (await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name }).getAttribute('href'))!;
    const rib = await href(/Braised short rib/);
    const hollandaise = await href(/Hollandaise/);
    const salad = await href(/Shaved fennel salad/);
    const romesco = await href(/Romesco sauce/);
    await openApp(page, romesco);
    const editor = (await page.getByRole('link', { name: 'Edit', exact: true }).getAttribute('href'))!;
    const jpeg = process.env.SHOTS_FORMAT === 'jpeg';
    const shot = async (name: string) => {
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(OUT!, `${name}.${jpeg ? 'jpg' : 'png'}`), ...(jpeg ? { type: 'jpeg' as const, quality: 78, scale: 'css' as const } : {}) });
    };
    for (const device of DEVICES) {
      await page.setViewportSize({ width: device.width, height: device.height });
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        const tag = `${device.name}-${scheme}`;
        await openApp(page, '/library');
        await shot(`${tag}-1-library`);
        await openApp(page, rib);
        await shot(`${tag}-2-recipe`);
        await openApp(page, rib);
        await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×2' }).click();
        const nested = page.getByText(/^What goes in/).first();
        await nested.click();
        await nested.evaluate((el) => el.scrollIntoView({ block: 'start' }));
        await shot(`${tag}-3-scaled-nested`);
        await page.getByRole('group', { name: 'Scale by' }).getByRole('button', { name: '×1' }).click();
        await openApp(page, hollandaise);
        await page.getByText('About this formulation').click();
        await shot(`${tag}-4-formulations`);
        await openApp(page, salad);
        await shot(`${tag}-5-unresolved`);
        await openApp(page, editor);
        await shot(`${tag}-6-editor`);
      }
    }
  });
});
