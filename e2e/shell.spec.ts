import { expect, invoke, test } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, openApp, setTextSize } from './helpers';

const SCREENS = [
  { path: '/', heading: 'Today' },
  { path: '/library', heading: 'Library' },
  { path: '/journal', heading: 'Journal' },
  { path: '/kitchen', heading: 'Kitchen' },
  { path: '/settings', heading: 'Settings' },
  { path: '/dev/compositions', heading: 'Screen layouts' },
  { path: '/dev/tools', heading: 'Testing tools' },
];

test.describe('the shell', () => {
  test('has the five destinations, with Capture as the central action', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const name of ['Today', 'Library', 'Journal', 'Kitchen']) await expect(nav.getByRole('link', { name })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Capture' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Settings' }).locator('visible=true')).toHaveCount(1);
  });

  test('moves between destinations, marks where you are, and announces the new screen', async ({ page }) => {
    await openApp(page);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle('Library · Gus');
  });

  test('Capture opens a dialog that Escape closes, returning focus to Capture', async ({ page }) => {
    await openApp(page);
    const capture = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' });
    await capture.click();
    await expect(page.getByRole('dialog', { name: 'Capture' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Capture' })).toBeHidden();
    await expect(capture).toBeFocused();
  });

  test('the skip link is the first stop and moves focus to the content', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
  });

  test('everything in the shell can be reached and used from the keyboard', async ({ page }) => {
    await openApp(page);
    const reached = new Set<string>();
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      reached.add(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() || document.activeElement?.getAttribute('aria-label') || ''));
    }
    for (const name of ['Today', 'Library', 'Capture', 'Journal', 'Kitchen', 'Settings']) expect([...reached].some((r) => r.includes(name)), name).toBe(true);
  });

  test('resumes where you left off', async ({ page }) => {
    await openApp(page, '/kitchen');
    await openApp(page, '/');
    await expect(page).toHaveURL(/\/kitchen$/);
  });

  test('an unknown address says so', async ({ page }) => {
    await openApp(page, '/nowhere');
    await expect(page.getByRole('heading', { level: 1, name: 'Nothing here' })).toBeVisible();
  });

  test('Ctrl+N and Settings → Open another window each open a window on the same notebook', async ({ page, context }) => {
    test.skip((page.viewportSize()?.width ?? 0) !== 1400, 'once is enough');
    await openApp(page, '/settings');
    const [second] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Control+N')]);
    await second.waitForFunction(() => '__TAURI_INTERNALS__' in window);
    await expect(second.locator('main#main h1')).toBeVisible();
    const [third] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open another window' }).click()]);
    await third.waitForFunction(() => '__TAURI_INTERNALS__' in window);
    await expect(third.locator('main#main h1')).toBeVisible();
    const labels = await invoke<string[]>(page, 'plugin:window|get_all_windows');
    expect(labels).toHaveLength(3);
    for (const label of labels.filter((l) => l !== 'main')) await invoke(page, 'test_close_window', { label });
    await expect.poll(() => invoke<string[]>(page, 'plugin:window|get_all_windows')).toEqual(['main']);
  });

  test('the notebook lock held in one window excludes the other windows (Web Locks are shared, not page-local)', async ({ page, context }) => {
    test.skip((page.viewportSize()?.width ?? 0) !== 1400, 'once is enough');
    await openApp(page, '/settings');
    const [second] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Control+N')]);
    await second.waitForFunction(() => '__TAURI_INTERNALS__' in window);
    const name = 'gus.notebook-write'; // platform/locks.ts: STORAGE_PREFIX + 'notebook-write'
    // Each window has the real Web Locks API, so the page-local fallback is never used in the app.
    expect(await page.evaluate(() => typeof navigator.locks?.request)).toBe('function');
    expect(await second.evaluate(() => typeof navigator.locks?.request)).toBe('function');
    // The first window takes the lock and keeps it.
    await page.evaluate(
      (name) =>
        new Promise<void>((held) => {
          void navigator.locks.request(name, () => new Promise<void>((release) => ((window as unknown as { release: () => void }).release = release, held())));
        }),
      name,
    );
    const free = (name: string) => navigator.locks.request(name, { ifAvailable: true }, (lock) => lock !== null);
    expect(await second.evaluate(free, name), 'held by the other window').toBe(false);
    await page.evaluate(() => (window as unknown as { release: () => void }).release());
    // Release is asynchronous (the browser's lock manager hears of it after the callback's promise
    // settles), so the other window may ask a moment too soon: it must become free, promptly.
    await expect.poll(() => second.evaluate(free, name), { message: 'free once released', timeout: 2_000 }).toBe(true);
    for (const label of (await invoke<string[]>(page, 'plugin:window|get_all_windows')).filter((l) => l !== 'main')) await invoke(page, 'test_close_window', { label });
  });
});

test.describe('security policy', () => {
  test('every screen runs under the strict Content-Security-Policy with no errors', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    const response = await page.goto('/');
    // The app's policy (src-tauri/tauri.conf.json): its own pages and its storage commands, nothing else.
    const csp = response?.headers()['content-security-policy'] ?? '';
    for (const rule of ["default-src 'self'", 'connect-src ipc: http://ipc.localhost', "object-src 'none'"]) expect(csp).toContain(rule);
    expect(csp).not.toContain('unsafe-eval');
    for (const screen of SCREENS) await openApp(page, screen.path);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' }).click();
    await page.keyboard.press('Escape');
    expect(problems).toEqual([]);
  });
});

test.describe('isolation', () => {
  test('this is the test installation, says so, keeps its notebook in its own folder and stores only gus. keys', async ({ page }) => {
    await openApp(page, '/settings');
    await expect(page.getByTestId('deployment')).toHaveText('test');
    await expect(page.getByTestId('database')).toHaveText('gus');
    await expect(page.getByRole('note')).toContainText('Testing build');
    const about = await invoke<{ identifier: string; dataFolder: string }>(page, 'about');
    expect(about.identifier).toBe('io.github.stockol.notebook.test');
    await page.getByRole('button', { name: /Colour theme/ }).click();
    const keys = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key.startsWith('gus.'), key).toBe(true);
    // Nothing is kept in the web view's own databases or caches: the notebook is in the storage core.
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
    expect(await page.evaluate(async () => (await window.caches.keys()).length)).toBe(0);
  });
});

test.describe('accessibility and responsive composition', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`every screen passes axe and reflows, in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      for (const screen of SCREENS) {
        await openApp(page, screen.path);
        await expect(page.getByRole('heading', { level: 1, name: screen.heading })).toBeVisible();
        await expectNoAxeViolations(page, `${screen.path} ${scheme}`);
        await expectNoHorizontalOverflow(page, `${screen.path} ${scheme}`);
      }
    });
  }

  test('every screen reflows at 200 % text', async ({ page }) => {
    for (const screen of SCREENS) {
      await openApp(page, screen.path);
      await setTextSize(page, 200);
      await expectNoHorizontalOverflow(page, `${screen.path} at 200%`);
      await expectNoAxeViolations(page, `${screen.path} at 200%`);
    }
  });

  test('touch targets in the shell are at least 48 px', async ({ page }) => {
    await openApp(page);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.shell a, .shell button')]
        .filter((el) => el.offsetParent !== null && !el.classList.contains('skip-link'))
        .map((el) => ({ name: el.innerText.trim() || el.getAttribute('aria-label'), box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width < 47.5 || box.height < 47.5)
        .map(({ name, box }) => `${name}: ${Math.round(box.width)}×${Math.round(box.height)}`),
    );
    expect(small).toEqual([]);
  });
});

test.describe('offline', () => {
  test('works with no network at all: the pages and fonts are in the app', async ({ page, context }) => {
    await context.setOffline(true);
    await openApp(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /Today|Kitchen|Library|Journal|Settings/ })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Journal' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Journal' })).toBeVisible();
    const fontsLoaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.check('16px "DM Sans"') && document.fonts.check('32px "Newsreader"');
    });
    expect(fontsLoaded).toBe(true);
    await context.setOffline(false);
  });
});
