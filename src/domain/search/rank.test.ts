/** W6: search's word rules, queries, reasons and ordering (pure). */
import { describe, expect, it } from 'vitest';
import { indexText, ingredientEntry, lineText, preparationEntry, wordsOf, type SearchEntry } from './entries';
import { arrange, ftsQuery, matchEntry, rank, readQuery, segmentsOf } from './rank';

const q = (text: string) => readQuery(text)!;
const prep = (id: string, name: string, aliases: string[] = []): SearchEntry => preparationEntry({ id, name, aliases, typeId: null, tagIds: [], archivedAt: null });
const marked = (text: string, query: string) => segmentsOf(q(query), text).map((s) => (s.hit ? `[${s.text}]` : s.text)).join('');

describe('words (W6)', () => {
  it('are compared as names are, each kept with its singular', () => {
    expect(wordsOf('Crème fraîche, 2 TBSP')).toEqual(['creme', 'fraiche', '2', 'tbsp']);
    expect(indexText(['Shallots, sliced', 'cherries'])).toBe('shallots shallot sliced cherries cherry');
  });

  it('a line is its own wording; an unworded line only what it holds as text', () => {
    const base = { id: 'l', derivedFromLineId: null, quantity: null, scaling: null, basis: null, sourceRefs: [], uncertainties: [] } as never;
    expect(lineText({ ...(base as object), target: { kind: 'ingredient', ingredientId: 'i', productId: null }, state: 'sliced', written: '2 shallots, sliced' } as never)).toBe('2 shallots, sliced');
    expect(lineText({ ...(base as object), target: { kind: 'ingredient', ingredientId: 'i', productId: null }, state: 'sliced', qualifier: 'banana', written: null } as never)).toBe('banana, sliced');
    expect(lineText({ ...(base as object), target: { kind: 'unresolved', text: 'pinch of saffron' }, state: '' } as never)).toBe('pinch of saffron');
  });
});

describe('the full-text query (W6)', () => {
  it('needs every word, in its written or singular form, the last also as a prefix', () => {
    expect(ftsQuery(q('Shallots'), 'all', 'live')).toBe('{tName tAliases tClass tContent} : (("shallots"* OR "shallot")) NOT tState : "archived"');
    expect(ftsQuery(q('chicken st'), 'names', 'any')).toBe('{tName tAliases tClass} : ("chicken" AND "st"*)');
    expect(ftsQuery(q('"; drop --'), 'all', 'archived')).toBe('{tName tAliases tClass tContent} : ("drop"*) AND tState : "archived"');
    expect(readQuery(' — ')).toBeNull();
  });
});

describe('ranking and reasons (W6)', () => {
  const entries = [
    prep('p1', 'Chicken stock'),
    prep('p2', 'Brown chicken jus', ['Chicken stock reduction']),
    prep('p3', 'Stock syrup'),
    prep('p4', 'White chicken stock'),
    ingredientEntry({ id: 'i1', name: 'Chicken stock cubes', aliases: [], kind: 'bought-in', allergens: null, density: null, unitWeights: {}, yieldLossPercent: null, archivedAt: null }),
  ];
  const ranked = (text: string) => rank(entries.map((e) => matchEntry(q(text), e)).filter((m) => m !== null), null);

  it('exact name, then exact alias, then the name from its start, then the name elsewhere, then an alias', () => {
    expect(ranked('chicken stocks').map((m) => [m.entry.name, m.score])).toEqual([
      ['Chicken stock', 100],
      ['Chicken stock cubes', 80],
      ['White chicken stock', 70],
      ['Brown chicken jus', 65],
    ]);
    expect(ranked('chicken stock reduction')[0]).toMatchObject({ score: 90, exact: true, entry: { name: 'Brown chicken jus' } });
  });

  it('contents rank below any name, by where the words are', () => {
    const recipe: SearchEntry = { ...prep('p9', 'Velouté'), fields: [{ field: 'note', text: 'Use chicken stock' }, { field: 'line', text: '1l chicken stock' }] };
    const m = matchEntry(q('chicken stock'), recipe)!;
    expect(m.score).toBe(50);
    expect(m.reasons.map((r) => r.kind)).toEqual(['line']);
    // Words spread over fields: both fields are reasons.
    const spread = matchEntry(q('stock skim'), { ...recipe, fields: [{ field: 'line', text: '1l chicken stock' }, { field: 'method', text: 'Skim often' }] })!;
    expect(spread.reasons.map((r) => r.kind)).toEqual(['line', 'method']);
    expect(spread.score).toBeLessThan(m.score);
  });

  it('a type or tag ranks below names and aliases, above what a record says', () => {
    const words = new Map([
      ['t1', 'Mother sauce'],
      ['g1', 'Winter'],
    ]);
    const veloute: SearchEntry = { ...preparationEntry({ id: 'p9', name: 'Velouté', aliases: [], typeId: 't1', tagIds: ['g1'], archivedAt: null }, words), fields: [{ field: 'line', text: 'a winter squash' }] };
    expect(veloute.classes).toEqual([
      { field: 'type', text: 'Mother sauce' },
      { field: 'tag', text: 'Winter' },
    ]);
    expect(veloute.tClass).toBe('mother sauce winter');
    const byTag = matchEntry(q('winter'), veloute)!;
    expect([byTag.score, byTag.reasons.map((r) => r.kind)]).toEqual([55, ['tag']]);
    expect(matchEntry(q('mother sauces'), veloute)!.reasons[0]).toMatchObject({ kind: 'type' });
    // Below a name or alias holding the words; above the best contents match (50).
    expect(byTag.score).toBeLessThan(matchEntry(q('chicken stock'), prep('x', 'White chicken stock', ['Stock']))!.score);
    expect(byTag.score).toBeGreaterThan(50);
    // A value no longer in the list is left out.
    expect(preparationEntry({ id: 'p8', name: 'Jus', aliases: [], typeId: 'gone', tagIds: ['gone'], archivedAt: null }, words).classes).toEqual([]);
  });

  it('between names the words match equally, the one they fill more of comes first, before the kitchen', () => {
    const dish = { ...prep('d', 'Short rib, pommes purée'), kitchenId: 'k1' };
    const pommes = prep('p', 'Pommes purée');
    const m = [dish, pommes].map((e) => matchEntry(q('puree'), e)!);
    expect(m.map((x) => x.score)).toEqual([70, 70]);
    expect(rank(m, 'k1').map((x) => x.entry.name)).toEqual(['Pommes purée', 'Short rib, pommes purée']);
    // A stronger textual match still leads, however little of the name it fills.
    const start = matchEntry(q('short'), dish)!;
    const exactly = matchEntry(q('short'), prep('s', 'Short'))!;
    expect(rank([start, exactly], 'k1').map((x) => x.entry.name)).toEqual(['Short', 'Short rib, pommes purée']);
  });

  it('the current kitchen only breaks ties; then names, then ids', () => {
    const a = { ...prep('b', 'Jus'), kitchenId: 'k1' };
    const b = { ...prep('a', 'Jus'), kitchenId: 'k2' };
    const m = [a, b].map((e) => matchEntry(q('jus'), e)!);
    expect(rank(m, 'k1').map((x) => x.entry.recordId)).toEqual(['b', 'a']);
    expect(rank(m, null).map((x) => x.entry.recordId)).toEqual(['a', 'b']);
  });

  it('marks the words matched and shortens long text around them', () => {
    expect(marked('Pass through a fine chinois', 'chin')).toBe('Pass through a fine [chinois]');
    expect(marked('2 Shallots, finely chopped', 'shallot')).toBe('2 [Shallots], finely chopped');
    const long = `${'Simmer gently '.repeat(10)}then add the tarragon ${'and season '.repeat(6)}`;
    const shown = marked(long, 'tarragon');
    expect(shown.startsWith('…')).toBe(true);
    expect(shown).toContain('[tarragon]');
    expect(shown.length).toBeLessThan(110);
  });

  it('the best lead whatever their kind; a short list is not grouped', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ entry: { ...prep(`p${i}`, `P${i}`), kind: i % 3 === 0 ? ('dish' as const) : ('preparation' as const) } }));
    const a = arrange(many);
    expect(a.best.map((x) => x.entry.recordId)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(a.groups.map((g) => [g.kind, g.items.length])).toEqual([
      ['preparation', 5],
      ['dish', 2],
    ]);
    expect(arrange(many.slice(0, 8)).groups).toEqual([]);
  });
});
