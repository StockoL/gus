/**
 * The width guard (F2 W7a, GUS_DESIGN §7): every rule that depends on the window's width
 * is listed here with its reason, and a new one fails until it's listed. Screens and
 * components answer to the room they're given (container queries, intrinsic sizes,
 * bounds.ts), never to the window, so "no breakpoint added to compensate" holds.
 *
 * Only the shell decides by the window: it owns the whole window, so the window is its
 * container. Queries use the range syntax (width < 56.25em, width >= 56.25em), so neighbouring
 * ranges meet exactly: with max-width: 92.4999em beside min-width: 92.5em, a window of a
 * fractional width (display scaling) fell between them and matched neither.
 */

export interface WidthQuery {
  /** The stylesheet, from the repository root. */
  file: string;
  /** The media query as written, whitespace collapsed. */
  query: string;
}

export interface ListedWidthQuery extends WidthQuery {
  reason: string;
}

export const WIDTH_QUERIES: ListedWidthQuery[] = [
  {
    file: 'src/styles/blocks/shell.css',
    query: '(width < 56.25em)',
    reason: 'The shell: a bottom bar of five places where the main area is too narrow for a second region (a rail would only take from it).',
  },
  {
    file: 'src/styles/blocks/shell.css',
    query: '(max-width: 22em)',
    reason: 'The shell: at 320 px or very large text the bottom bar keeps its icons and hides its words visually (they stay in the accessible name).',
  },
  {
    file: 'src/styles/blocks/shell.css',
    query: '(width >= 56.25em)',
    reason: 'The shell: navigation beside the content.',
  },
  {
    file: 'src/styles/blocks/shell.css',
    query: '(56.25em <= width < 92.5em)',
    reason: 'The shell: a rail until the main area beside a full sidebar still gives the Library list and record their comfortable widths (bounds.ts).',
  },
  {
    file: 'src/styles/blocks/shell.css',
    query: '(width >= 92.5em)',
    reason: 'The shell: the full sidebar keeps its scroll bar’s room, so the main area’s width never depends on whether the sidebar scrolls.',
  },
  {
    file: 'src/styles/blocks/exceptions.css',
    query: '(width >= 56.25em)',
    reason: 'Follows the shell: Capture’s icon is a round action only in the bottom bar.',
  },
  {
    file: 'src/styles/blocks/development.css',
    query: '(width >= 56.25em)',
    reason: 'Follows the shell: the draft bar sits inside the main area’s bottom padding, which changes with the navigation.',
  },
];

/** Media features that depend on the window's size. */
const WIDTH_FEATURE = /\b(min-|max-)?(width|height|aspect-ratio|device-width|device-height)\b|\b(width|height)\s*[<>]/;

/** Every width-dependent @media query in a stylesheet. Comments are ignored. */
export function findWidthQueries(file: string, css: string): WidthQuery[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: WidthQuery[] = [];
  for (const match of text.matchAll(/@media\s+([^{]+)\{/g)) {
    const query = match[1]!.replace(/\s+/g, ' ').trim();
    if (WIDTH_FEATURE.test(query)) found.push({ file, query });
  }
  return found;
}

/** Window-size reads in code: matchMedia with a size, innerWidth, screen.width, visualViewport. */
export function findWidthReads(file: string, source: string): WidthQuery[] {
  const found: WidthQuery[] = [];
  for (const match of source.matchAll(/matchMedia\((?:[^()]|\([^()]*\))*\)|\b(innerWidth|innerHeight|outerWidth|screen\.width|screen\.availWidth|visualViewport)\b/g)) {
    if (match[0].startsWith('matchMedia') && !WIDTH_FEATURE.test(match[0])) continue;
    found.push({ file, query: match[0] });
  }
  return found;
}

/** What's found but not listed (with its reason), and what's listed but no longer found. */
export function checkWidthQueries(found: WidthQuery[], listed: ListedWidthQuery[] = WIDTH_QUERIES): string[] {
  const key = (q: WidthQuery) => `${q.file} ${q.query}`;
  const listedKeys = new Set(listed.map(key));
  const foundKeys = new Set(found.map(key));
  return [
    ...found.filter((q) => !listedKeys.has(key(q))).map((q) => `${q.file}: ${q.query} depends on the window's width and isn't listed in scripts/widthQueries.ts with a reason`),
    ...listed.filter((q) => !q.reason.trim()).map((q) => `${q.file}: ${q.query} is listed without a reason`),
    ...listed.filter((q) => !foundKeys.has(key(q))).map((q) => `${q.file}: ${q.query} is listed but no longer used: remove it from the list`),
  ];
}
