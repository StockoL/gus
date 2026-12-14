import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from './app';
import { internalOverflow, restoreFixture, openApp, setTextSize } from './helpers';

/**
 * W7a (F2-13): the composition across the continuous range. On a synthetic notebook with
 * long culinary names and substantial methods, the Library list, a record being read and the
 * same recipe in the editor are measured at every 20 px from 600 to 1600 px, and either side
 * of every structural transition (found by bisection to the pixel). At each width:
 *   - no horizontal overflow, no overlap between regions or recipe columns;
 *   - nothing past its region, record or dialog, and no box scrolling sideways (W7b);
 *   - controls at least 48 px and inside their region;
 *   - list names wrap rather than clip;
 *   - the method's line length stays within the reading measure (GUS_DESIGN §7);
 *   - space goes by the stated proportions (collection and record within their bounds).
 * Also at 320 and 390 px, and at 200 % text. Responsive emulation: never device evidence.
 *
 * SWEEP_OUT=<folder> writes the measurements (sweep.json) and, with SHOTS=1, a screenshot
 * of each screen at each width.
 */
const OUT = process.env.SWEEP_OUT;
const SHOTS = Boolean(OUT && process.env.SHOTS);
const HEIGHT = 900;
const LONG = /Slow-roasted heritage carrots/;

type Screen = 'list' | 'reading' | 'editor';

interface Measure {
  width: number;
  text: number;
  screen: Screen;
  nav: 'bar' | 'rail' | 'sidebar';
  navWidth: number;
  mainWidth: number;
  wide: boolean | null;
  collection: number | null;
  record: number | null;
  sideBySide: boolean | null;
  ingredients: number | null;
  method: number | null;
  /** Characters per line in the method (the reading measure), from the width of "0". */
  methodCh: number | null;
  editorParallel: boolean | null;
  editPane: number | null;
  previewPane: number | null;
  overflow: number;
  /** How far the page around the regions is scrolled (px): side by side, the regions own the scrolling. */
  pageScroll: number;
  /** The bottom bar's rows (1 when the five places fit in one). */
  navRows: number;
  problems: string[];
}

/** Everything is in rem at the root size, so the numbers mean the same at any text size. */
function measure(page: Page, screen: Screen, text: number): Promise<Measure> {
  return page.evaluate(
    ({ screen, text }) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const r = (px: number) => Math.round((px / rem) * 100) / 100;
      const box = (sel: string) => {
        const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
        return el ? el.getBoundingClientRect() : null;
      };
      const problems: string[] = [];
      const vw = window.innerWidth;
      const nav = document.querySelector<HTMLElement>('.shell-nav')!.getBoundingClientRect();
      // The bottom bar sits below the main area; a rail or sidebar beside it.
      const navMode = nav.top > window.innerHeight / 2 ? 'bar' : nav.width < 7 * rem ? 'rail' : 'sidebar';
      const main = document.getElementById('main')!;
      const mainStyle = getComputedStyle(main);
      const mainWidth = main.clientWidth - parseFloat(mainStyle.paddingLeft) - parseFloat(mainStyle.paddingRight);
      const regions = document.querySelector<HTMLElement>('.regions');
      const wide = regions ? regions.dataset.wide === 'true' : null;
      const collection = box('[data-region="collection"]');
      const record = box('.regions .record:not(.record--preview)');
      const ing = box('.record:not(.record--preview) .recipe__ingredients');
      const met = box('.record:not(.record--preview) .recipe__method');
      const side = ing && met ? Math.abs(ing.top - met.top) < 2 && ing.right <= met.left : null;
      let methodCh: number | null = null;
      const step = document.querySelector<HTMLElement>('.record:not(.record--preview) .method-steps > li');
      if (step && step.offsetParent) {
        // The step's own text (the numeral is generated beside it): its widest line, in "0"s of its font.
        const range = document.createRange();
        range.selectNodeContents(step.firstChild!);
        const probe = document.createElement('span');
        probe.textContent = '0'.repeat(10);
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(step).font}`;
        document.body.appendChild(probe);
        const ch = probe.getBoundingClientRect().width / 10;
        probe.remove();
        methodCh = Math.round(range.getBoundingClientRect().width / ch);
      }
      const edit = box('[data-region="edit"]');
      const preview = box('[data-region="preview"]');
      const editorParallel = edit && preview ? Math.abs(edit.top - preview.top) < 2 : screen === 'editor' ? false : null;

      // Overlap: regions and recipe columns never cover each other.
      const overlaps = (a: DOMRect | null, b: DOMRect | null) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      if (overlaps(collection, record)) problems.push('collection and record overlap');
      if (overlaps(ing, met)) problems.push('ingredients and method overlap');
      if (overlaps(edit, preview)) problems.push('edit and preview overlap');
      if (navMode !== 'bar' && overlaps(nav, main.getBoundingClientRect())) problems.push('navigation overlaps the main area');

      // Controls: at least 48 px (the tap token), and not cut off by the edge of the screen.
      const controls = [...document.querySelectorAll<HTMLElement>('main button, main select, main input:not([type=hidden]), main summary, main .record-row, main [role=tab], .shell-nav a, .shell-nav button')];
      for (const c of controls) {
        if (!c.offsetParent || c.closest('[hidden], dialog:not([open])')) continue;
        const b = c.getBoundingClientRect();
        if (b.width === 0) continue;
        const name = (c.getAttribute('aria-label') ?? c.textContent ?? c.tagName).trim().slice(0, 40);
        if (b.height < 47.5) problems.push(`control under 48 px tall: ${name} (${b.height.toFixed(1)})`);
        if (b.width < 47.5 && !c.matches('input, select')) problems.push(`control under 48 px wide: ${name} (${b.width.toFixed(1)})`);
        if (b.right > vw + 0.5 || b.left < -0.5) problems.push(`control outside the screen: ${name}`);
      }
      // Names wrap, never clip.
      // (A heading kept only for screen readers is clipped on purpose: the Library's title on a phone record, W7b.)
      for (const n of document.querySelectorAll<HTMLElement>('.record-row__name, .page-heading, .record__header h2')) {
        if (getComputedStyle(n).clipPath !== 'none') continue;
        if (n.offsetParent && n.scrollWidth > n.clientWidth + 1) problems.push(`name clipped: ${n.textContent!.slice(0, 40)}`);
      }
      const overflow = document.documentElement.scrollWidth - vw;
      if (overflow > 0) problems.push(`horizontal overflow ${overflow}px`);

      // Navigation: every place's label whole and on screen (never shortened, hidden or icons alone),
      // and the places in their order, left to right then down (W7a correction B).
      const places = [...document.querySelectorAll<HTMLElement>('.shell-nav__list > li')].filter((li) => li.offsetParent);
      for (const li of places) {
        const label = li.querySelector<HTMLElement>('.shell-nav__label')!;
        const b = label.getBoundingClientRect();
        const style = getComputedStyle(label);
        if (b.width < 2 || style.clipPath !== 'none' || style.visibility === 'hidden' || label.scrollWidth > label.clientWidth + 1 || b.right > vw + 0.5 || b.left < -0.5)
          problems.push(`navigation label not whole: ${label.textContent}`);
      }
      // Rows by their bottom edge: the bar aligns its places at the bottom, and Capture's raised circle starts higher.
      const reading = places
        .map((li, i) => ({ i, row: Math.round(li.getBoundingClientRect().bottom), left: li.getBoundingClientRect().left }))
        .sort((a, b) => (Math.abs(a.row - b.row) > 4 ? a.row - b.row : a.left - b.left));
      if (navMode === 'bar' && reading.some((p, k) => p.i !== k)) problems.push('navigation places out of order');
      const navRows = navMode === 'bar' ? new Set(places.map((li) => Math.round(li.getBoundingClientRect().bottom / 8))).size : 0;

      return {
        width: vw,
        text,
        screen,
        nav: navMode,
        navWidth: r(navMode === 'bar' ? 0 : nav.width),
        mainWidth: r(mainWidth),
        wide,
        collection: collection && (wide || screen === 'list') ? r(collection.width) : null,
        record: record ? r(record.width) : null,
        sideBySide: side,
        ingredients: ing ? r(ing.width) : null,
        method: met ? r(met.width) : null,
        methodCh,
        editorParallel,
        editPane: edit ? r(edit.width) : null,
        previewPane: preview && editorParallel ? r(preview.width) : null,
        overflow,
        pageScroll: Math.round(main.scrollTop),
        navRows,
        problems,
      } as Measure;
    },
    { screen, text },
  );
}

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await page.waitForTimeout(60);
}

/** The structure at a width, as one string: a change in it is a structural transition. */
const structure = (m: Measure) => [m.nav, m.wide, m.sideBySide, m.editorParallel].join('/');

/** The stated composition rules (GUS_DESIGN §7, src/ui/compositions/bounds.ts), checked at every width. */
function ruleProblems(m: Measure): string[] {
  const p: string[] = [];
  // Reading measure: a method line holds about 28 to 70 characters.
  if (m.methodCh !== null && m.methodCh > 70) p.push(`method lines too long: ${m.methodCh} ch`);
  if (m.methodCh !== null && m.methodCh < 28 && m.text === 100 && m.width >= 600) p.push(`method lines too short: ${m.methodCh} ch`);
  if (m.screen === 'reading' && m.record !== null && m.record > 69.3) p.push(`record wider than its useful maximum: ${m.record} rem`);
  if (m.wide && m.collection !== null && m.screen !== 'editor') {
    if (m.collection < 17.95) p.push(`collection under its comfortable width beside a record: ${m.collection} rem`);
    if (m.collection > 28.05) p.push(`collection over its maximum: ${m.collection} rem`);
  }
  // The record's region is 51.25 rem; the region's own scroll bar (15 px on Windows) comes out of the record inside it.
  if (m.wide && m.screen === 'reading' && m.record !== null && m.record < 51.25 - 15 / 17 - 0.05) p.push(`record under its comfortable width beside the list: ${m.record} rem`);
  if (m.wide === false && m.screen === 'list' && m.collection !== null && m.collection > 71.05) p.push(`list alone wider than its useful maximum: ${m.collection} rem`);
  if (m.editorParallel && m.editPane !== null && m.editPane < 33.95) p.push(`edit pane under its comfortable width: ${m.editPane} rem`);
  if (m.editPane !== null && m.editPane > 56.05 && m.editorParallel) p.push(`edit pane over its maximum: ${m.editPane} rem`);
  // The full sidebar only where the Library still sits side by side beside it.
  if (m.nav === 'sidebar' && m.screen === 'reading' && m.text === 100 && !m.wide) p.push('sidebar shown while the Library folds');
  if (m.nav === 'sidebar' && m.navWidth > 14) p.push(`sidebar wider than 14 rem: ${m.navWidth} rem`);
  // Side by side, each region scrolls on its own: the page around them stays at its top, its heading
  // in view (W7a correction A; the sweep itself never scrolls the page).
  if ((m.wide || m.editorParallel) && m.pageScroll > 1) p.push(`page scrolled ${m.pageScroll}px around side-by-side regions`);
  return p;
}

/** Within one structure, widening never narrows a region: the only discontinuities are the structural transitions. */
function continuityProblems(results: Measure[]): string[] {
  const p: string[] = [];
  const keys = ['collection', 'record', 'ingredients', 'method', 'editPane', 'previewPane', 'mainWidth'] as const;
  for (const screen of ['list', 'reading', 'editor'] as Screen[]) {
    for (const text of [100, 200]) {
      const runs = results.filter((m) => m.screen === screen && m.text === text).sort((a, b) => a.width - b.width);
      for (let i = 1; i < runs.length; i++) {
        const [a, b] = [runs[i - 1]!, runs[i]!];
        if (structure(a) !== structure(b) || a.width === b.width) continue;
        for (const k of keys) {
          const [x, y] = [a[k], b[k]];
          if (x !== null && y !== null && y < x - 0.1) p.push(`${screen} ${text}%: ${k} narrows from ${x} to ${y} rem between ${a.width} and ${b.width} px without a structural change`);
        }
      }
    }
  }
  return p;
}

test.describe('composition across the continuous range (W7a, F2-13)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'sets its own viewports');

  test('Library, reading and editing from 320 to 1600 px, around every transition, and at 200 % text', async ({ page }) => {
    test.setTimeout(1_800_000);
    if (OUT) mkdirSync(OUT, { recursive: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await restoreFixture(page, 'composition');
    await openApp(page, '/library');
    const reading = (await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: LONG }).getAttribute('href'))!;
    await openApp(page, reading);
    const editing = (await page.getByRole('link', { name: 'Edit', exact: true }).getAttribute('href'))!;
    const paths: Record<Screen, string> = { list: '/library', reading, editor: editing };

    const results: Measure[] = [];
    const take = async (screen: Screen, width: number, text: number, shot = SHOTS) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await settle(page);
      const m = await measure(page, screen, text);
      // Inside the page too: nothing past its region, record or dialog, and nothing scrolling sideways (W7b §9).
      m.problems.push(...(await page.evaluate(internalOverflow)));
      m.problems.push(...ruleProblems(m));
      results.push(m);
      if (shot) await page.screenshot({ path: join(OUT!, `${screen}-${text}-${String(width).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 70, scale: 'css' });
      return m;
    };

    const widths = [320, 390, 480, 540];
    for (let w = 600; w <= 1600; w += 20) widths.push(w);
    for (const text of [100, 200]) {
      for (const screen of ['list', 'reading', 'editor'] as Screen[]) {
        await page.setViewportSize({ width: 1400, height: HEIGHT });
        await openApp(page, paths[screen]);
        if (text !== 100) await setTextSize(page, text);
        const sweep = text === 100 ? widths : [320, 390, 600, 800, 1000, 1200, 1400, 1600];
        const seen: Measure[] = [];
        for (const w of sweep) seen.push(await take(screen, w, text));
        // Either side of every structural transition, to the pixel.
        for (let i = 1; i < seen.length; i++) {
          if (structure(seen[i - 1]!) === structure(seen[i]!)) continue;
          let [lo, hi] = [seen[i - 1]!.width, seen[i]!.width];
          const loKey = structure(seen[i - 1]!);
          while (hi - lo > 1) {
            const mid = Math.floor((lo + hi) / 2);
            const m = await take(screen, mid, text, false);
            if (structure(m) === loKey) lo = mid;
            else hi = mid;
          }
          for (const w of [lo - 1, lo, hi, hi + 1]) await take(screen, w, text, SHOTS);
        }
      }
    }

    if (OUT) writeFileSync(join(OUT, 'sweep.json'), JSON.stringify(results, null, 1));
    const failures = [...results.filter((m) => m.problems.length).map((m) => `${m.screen} ${m.width}px ${m.text}%: ${m.problems.join('; ')}`), ...continuityProblems(results)];
    expect(failures, 'composition problems').toEqual([]);
  });
});
