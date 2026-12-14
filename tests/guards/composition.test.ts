/**
 * Composition guards (F2 W7a, GUS_DESIGN §7). Each is shown to fail on a planted
 * violation before it's applied to the repository, so a pass means something.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWidthQueries, findWidthQueries, findWidthReads, WIDTH_QUERIES } from '../../scripts/widthQueries';
import { COLLECTION, EDIT, PREVIEW, RECIPE, RECIPE_SIDE_BY_SIDE, RECORD, RECORD_PADDING, REGION_GAP } from '../../src/ui/compositions/bounds';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function filesUnder(dir: string, pattern: RegExp): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (pattern.test(name)) out.push({ path: relative(root, full).replace(/\\/g, '/'), source: readFileSync(full, 'utf8') });
    }
  };
  walk(join(root, dir));
  return out;
}

const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('width rules are few, deliberate and listed (W7a)', () => {
  it('finds width media queries and window reads, and fails on one that isn’t listed', () => {
    const css = `/* @media (max-width: 10em) in a comment */\n@media (hover: hover) { a {} }\n@media (prefers-reduced-motion: reduce) { a {} }\n@media (max-width: 40rem) { .x { display: none } }\n@media (width >= 30em) { .y {} }`;
    const found = findWidthQueries('src/styles/blocks/planted.css', css);
    expect(found.map((q) => q.query)).toEqual(['(max-width: 40rem)', '(width >= 30em)']);
    expect(checkWidthQueries(found, [])).toHaveLength(2);
    expect(checkWidthQueries(found, [{ ...found[0]!, reason: '' }, { ...found[1]!, reason: 'A reason.' }])).toEqual([expect.stringContaining('listed without a reason')]);
    expect(checkWidthQueries([], [{ file: 'a.css', query: '(min-width: 1em)', reason: 'Gone.' }])).toEqual([expect.stringContaining('no longer used')]);

    const code = `const a = matchMedia('(prefers-reduced-motion: reduce)');\nconst b = matchMedia('(min-width: 56.25em)');\nif (window.innerWidth > 900) {}`;
    expect(findWidthReads('src/planted.ts', code).map((q) => q.query)).toEqual(["matchMedia('(min-width: 56.25em)')", 'innerWidth']);
  });

  it('every width media query in the app is listed with its reason, and only the shell decides by the window', () => {
    const found = filesUnder('src/styles', /\.css$/).flatMap((f) => findWidthQueries(f.path, f.source));
    expect(checkWidthQueries(found)).toEqual([]);
    for (const q of WIDTH_QUERIES) expect(q.reason, q.query).toMatch(/^(The shell|Follows the shell)/);
  });

  it('no code reads the window’s size', () => {
    const reads = filesUnder('src', /\.(ts|tsx)$/)
      .filter((f) => !/\.test\.tsx?$/.test(f.path))
      .flatMap((f) => findWidthReads(f.path, f.source));
    expect(reads).toEqual([]);
  });
});

describe('the composition rules agree with bounds.ts (W7a)', () => {
  /** The rem values of a named container query in a stylesheet. */
  const containerWidths = (css: string, name: string) => [...css.matchAll(new RegExp(`@container ${name} \\((min|max)-width: ([\\d.]+)rem\\)`, 'g'))].map((m) => [m[1], Number(m[2])] as const);

  it('reads container queries, and would notice a changed threshold', () => {
    expect(containerWidths('@container record (min-width: 34rem) {}', 'record')).toEqual([['min', 34]]);
    expect(containerWidths('@container record (min-width: 34rem) {}', 'record')).not.toContainEqual(['min', RECIPE_SIDE_BY_SIDE]);
  });

  it('ingredients and method sit side by side at exactly the recipe’s minimums, in the proportion of their maximums', () => {
    const css = read('src/styles/blocks/library.css');
    expect(containerWidths(css, 'record')).toContainEqual(['min', RECIPE_SIDE_BY_SIDE]);
    expect(css).toContain(`minmax(${RECIPE.ingredientsMin}rem, ${RECIPE.ingredientsMax}fr) minmax(${RECIPE.methodMin}rem, ${RECIPE.methodMax}fr)`);
  });

  it('a minimum is never a preferred width: side by side needs the comfortable widths, which sit between minimum and maximum', () => {
    expect(RECORD.comfortable).toBeGreaterThan(RECIPE_SIDE_BY_SIDE + RECORD_PADDING);
    for (const b of [COLLECTION, RECORD, EDIT, PREVIEW]) {
      expect(b.max).toBeGreaterThan(b.comfortable);
      expect(b.alone ?? b.max).toBeGreaterThanOrEqual(b.max);
    }
    // The gap budget covers the largest --space-m (gus-tokens.css).
    const spaceM = /--space-m: clamp\([\d.]+rem, [^,]+, ([\d.]+)rem\)/.exec(read('src/styles/gus-tokens.css'))!;
    expect(REGION_GAP).toBeGreaterThanOrEqual(Number(spaceM[1]));
  });

  it('the full sidebar appears only where the Library still sits side by side beside it', () => {
    const shell = read('src/styles/blocks/shell.css');
    const railEnds = Number(/@media \(56\.25em <= width < ([\d.]+)em\)/.exec(shell)![1]);
    // At 17 px a rem (the root size, 106.25 %) and 16 px a media em. Measured in the W7a sweep: the
    // sidebar with room for its scroll bar, 10.3 rem; the main area's padding, 4.5 rem, and scroll bar, 15 px.
    const SIDEBAR = 10.3;
    const MAIN = 4.5 + 15 / 17;
    const libraryNeeds = COLLECTION.comfortable + REGION_GAP + RECORD.comfortable;
    expect(railEnds * 16).toBeGreaterThanOrEqual((libraryNeeds + MAIN + SIDEBAR) * 17);
  });

  it('navigation labels are never shortened or hidden: the bar wraps by its labels’ own size instead (W7a correction B)', () => {
    // The rule, planted and found, then the shell.
    const hides = (css: string) => /\.shell-nav__label\s*\{[^}]*(text-overflow|clip-path|display:\s*none)/.test(css);
    expect(hides('.shell-nav__list .shell-nav__label { text-overflow: ellipsis; }')).toBe(true);
    expect(hides('.shell-nav__list .shell-nav__label { clip-path: inset(50%); }')).toBe(true);
    const shell = read('src/styles/blocks/shell.css');
    expect(hides(shell)).toBe(false);
    // Whether five places fit is decided on the bar, in the labels' em, never by the window.
    expect(shell).toMatch(/container: nav \/ inline-size;\s*font-size: var\(--step--2\);/);
    expect(shell).toContain('@container nav (width < 22em)');
  });
});
