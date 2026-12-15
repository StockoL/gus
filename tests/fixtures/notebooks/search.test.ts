/**
 * Search (W6; F2_PLAN §3 W6, F2-Q4): representative culinary searches over the
 * library fixture (built through Gus's own operations, lines as written),
 * ranking and reasons, archived records, related records, and freshness after
 * every kind of change, in this window or another. The index is derived:
 * a rebuild gives exactly what the commits gave, and it's never in a backup.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { adoptDraft } from '../../../src/app/formulations/adopt';
import { createPreparation } from '../../../src/app/formulations/create';
import { archivePreparation, preparationArchivePlan, restorePreparation, setArchived } from '../../../src/data/archive';
import { restoreBackupFile, writeBackupFile } from '../../../src/data/backup/fileBackup';
import { updateIngredient, updatePreparation } from '../../../src/data/culinary';
import { updateDish } from '../../../src/data/dishes';
import { findOrAddListValue, LISTS } from '../../../src/data/lists';
import { deleteRecord, undoDelete } from '../../../src/data/deletion';
import { saveDraft } from '../../../src/data/drafts';
import { GusDatabase, SCHEMA_VERSION } from '../../../src/data/schema';
import { searchNotebook, type SearchResult, type SearchView } from '../../../src/data/search';
import { rebuildSearch } from '../../../src/data/searchIndex';
import { freshNotebook } from '../../../src/data/testing';
import { buildNotebook, content } from './build';
import { LIBRARY } from './library';

const opened: GusDatabase[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) db.close();
});

async function library() {
  const db = await freshNotebook();
  opened.push(db);
  const built = await buildNotebook(db, LIBRARY);
  return { db, built };
}

const all = (v: SearchView | null): SearchResult[] => (v ? [...v.best, ...v.groups.flatMap((g) => g.results)] : []);
const names = (v: SearchView | null) => all(v).map((r) => (r.of ? `${r.of} · ${r.name}` : r.name));
const why = (r: SearchResult | undefined) => r?.reasons.map((x) => `${x.kind}: ${x.segments.map((s) => (s.hit ? `[${s.text}]` : s.text)).join('')}`);
const find = (db: GusDatabase, text: string, archived = false) => searchNotebook(db, text, { archived, kitchenId: null });

describe('search (W6)', () => {
  it('finds a record by its name first, then what mentions it, each saying why', async () => {
    const { db } = await library();
    const v = await find(db, 'hollandaise');
    expect(v!.best[0]).toMatchObject({ kind: 'preparation', name: 'Hollandaise', score: 100 });
    expect(why(v!.best[0])).toEqual(['name: [Hollandaise]']);
    // Nothing else is called hollandaise, and no line or step says it.
    expect(all(v).filter((r) => r.kind === 'preparation' || r.kind === 'formulation')).toHaveLength(1);
  });

  it('folds accents and plurals as names are compared', async () => {
    const { db } = await library();
    expect(names(await find(db, 'puree'))[0]).toBe('Pommes purée');
    expect(names(await find(db, 'POMMES PURÉE'))[0]).toBe('Pommes purée');
    const shallot = await find(db, 'shallot');
    // The ingredient by name (its name is plural), then the lines that say shallot or shallots.
    expect(shallot!.best[0]).toMatchObject({ kind: 'ingredient', name: 'Shallots', score: 100 });
    const lines = all(shallot).filter((r) => r.kind === 'formulation');
    expect(lines.map((r) => r.of).sort()).toEqual(['Brown chicken jus', 'Hollandaise']);
    expect(why(lines.find((r) => r.of === 'Hollandaise'))![0]).toBe('line: 1 [shallot], finely chopped');
  });

  it('finds what the lines, method and notes say, and says where', async () => {
    const { db } = await library();
    const chinois = all(await find(db, 'chinois'));
    expect(chinois.map((r) => r.of)).toEqual(['Brown chicken jus']);
    expect(why(chinois[0])).toEqual(['method: Pass through a fine [chinois] without pressing']);
    const busy = all(await find(db, 'busy services'));
    expect(busy).toHaveLength(1);
    expect(busy[0]).toMatchObject({ kind: 'formulation', name: 'Blender', of: 'Hollandaise', restriction: 'personal' });
    expect(why(busy[0])).toEqual(['note: Blender method for [busy] [services].']);
    // The last word is still being typed: a prefix.
    expect(all(await find(db, 'chin')).map((r) => r.of)).toContain('Brown chicken jus');
  });

  it('ranks an exact name before an alias, an alias before a name holding the words, names before contents', async () => {
    const { db, built } = await library();
    await updatePreparation(db, built.preparations['Brown chicken jus']!, { aliases: ['Chicken stock reduction'] });
    const v = await find(db, 'chicken stock');
    const order = all(v).map((r) => `${r.kind}:${r.of ? `${r.of} · ` : ''}${r.name}:${r.reasons[0]!.kind}`);
    expect(order.slice(0, 2)).toEqual(['preparation:Chicken stock:name', 'preparation:Brown chicken jus:alias']);
    // Then the formulations whose lines name chicken stock (Romesco sauce's two, the jus).
    expect(order.slice(2).every((o) => o.startsWith('formulation:') && o.endsWith(':line'))).toBe(true);
  });

  it('leads with the best matches whatever their kind, the rest grouped', async () => {
    const { db } = await library();
    const v = await find(db, 'salt');
    // Salt is an ingredient by name and in many lines: the ingredient leads, the lines follow in groups.
    expect(v!.best[0]).toMatchObject({ kind: 'ingredient', name: 'Salt' });
    expect(v!.best.length + v!.groups.reduce((n, g) => n + g.results.length, 0)).toBe(v!.total);
    expect(v!.groups.map((g) => g.kind)).toEqual(['formulation']);
  });

  it('leaves archived records out unless asked, saying how many', async () => {
    const { db } = await library();
    const hidden = await find(db, 'sorrel');
    expect(all(hidden)).toEqual([]);
    expect(hidden!.archivedLeftOut).toBe(1);
    const shown = await find(db, 'sorrel', true);
    expect(all(shown)).toMatchObject([{ kind: 'ingredient', name: 'Sorrel', archived: true }]);
    // An archived dish on an archived menu.
    expect(names(await find(db, 'spring lunch'))).toEqual([]);
    expect(all(await find(db, 'spring lunch', true))).toMatchObject([{ kind: 'menu', archived: true }]);
  });

  it('shows what uses an ingredient named exactly, from the recorded relationships', async () => {
    const { db } = await library();
    const v = await find(db, 'butter');
    expect(v!.related).toHaveLength(1);
    expect(v!.related[0]!.about).toMatchObject({ kind: 'ingredient', name: 'Butter' });
    expect(v!.related[0]!.usedIn.map((u) => u.name)).toEqual(expect.arrayContaining(['Brown chicken jus', 'Hollandaise', 'Pommes purée']));
    // Not exactly named: no relationships brought in.
    expect((await find(db, 'butt'))!.related).toEqual([]);
  });

  it('shows restriction marks', async () => {
    const { db } = await library();
    const romesco = all(await find(db, 'blitz'));
    expect(romesco.map((r) => [r.name, r.restriction]).sort()).toEqual([
      ['', 'workplace'],
      ['My own', 'personal'],
    ]);
  });

  it('nothing to search for is no search', async () => {
    const { db } = await library();
    expect(await find(db, '  ')).toBeNull();
    expect(await find(db, '—!')).toBeNull();
  });
});

describe('types and tags, and fuller names first (W6 refinements)', () => {
  it('finds a preparation by its type and tags, and a dish by its tags, below names, saying which', async () => {
    const { db, built } = await library();
    const sauce = await findOrAddListValue(db, LISTS.preparationTypes, 'Emulsion');
    const winter = await findOrAddListValue(db, LISTS.tags, 'Winter menu');
    await updatePreparation(db, built.preparations['Hollandaise']!, { typeId: sauce, tagIds: [winter] });
    const dish = (await db.dishes.toArray()).find((d) => d.name === 'Short rib, pommes purée')!;
    await updateDish(db, dish.id, { tagIds: [winter] });

    const emulsion = all(await find(db, 'emulsions'));
    expect(emulsion.map((r) => [r.name, why(r)])).toEqual([['Hollandaise', ['type: [Emulsion]']]]);
    const tagged = all(await find(db, 'winter'));
    expect(tagged.map((r) => [r.kind, r.name, why(r)![0]])).toEqual([
      ['preparation', 'Hollandaise', 'tag: [Winter] menu'],
      ['dish', 'Short rib, pommes purée', 'tag: [Winter] menu'],
    ]);
    // A name holding the words still leads a tag holding them.
    await updatePreparation(db, built.preparations['Salsa verde']!, { name: 'Winter salsa verde' });
    expect(all(await find(db, 'winter'))[0]).toMatchObject({ name: 'Winter salsa verde' });
    // Taking the tag off takes it out of search, in the same commit.
    await updatePreparation(db, built.preparations['Hollandaise']!, { tagIds: [] });
    expect(all(await find(db, 'winter menu')).map((r) => r.name)).toEqual(['Short rib, pommes purée']);
  });

  it('puts the name the words fill more of first, before the kitchen chosen', async () => {
    const { db, built } = await library();
    const v = await searchNotebook(db, 'puree', { archived: false, kitchenId: built.kitchenId });
    // Half of each name (Pommes purée, Tomato purée) before a quarter of the dish's, though the dish is this kitchen's.
    const order = names(v);
    expect(order[0]).toBe('Pommes purée');
    expect(order.indexOf('Pommes purée')).toBeLessThan(order.indexOf('Short rib, pommes purée'));
    expect(order.indexOf('Tomato purée')).toBeLessThan(order.indexOf('Short rib, pommes purée'));
  });

  it('a schema 9 notebook gains types and tags in search by the schema 10 upgrade', async () => {
    const name = `gus-staging-v9-${crypto.randomUUID()}`;
    const old = new GusDatabase(name, { maxVersion: 9 });
    await old.open();
    const built = await buildNotebook(old, LIBRARY);
    const tag = await findOrAddListValue(old, LISTS.tags, 'Brunch');
    await updatePreparation(old, built.preparations['Hollandaise']!, { tagIds: [tag] });
    old.close();
    const db = new GusDatabase(name);
    try {
      await db.open();
      expect(db.verno).toBe(SCHEMA_VERSION); // through schema 10's upgrade, and every later one
      expect(all(await find(db, 'brunch')).map((r) => [r.name, why(r)])).toEqual([['Hollandaise', ['tag: [Brunch]']]]);
    } finally {
      await db.delete();
    }
  });
});

describe('search stays true to the notebook (W6.4)', () => {
  it('after creating, adopting, renaming, archiving, restoring, deleting and Undo', async () => {
    const { db, built } = await library();
    const created = await createPreparation(db, { name: 'Sauce vierge', classification: 'personal', kitchenId: built.kitchenId });
    expect(names(await find(db, 'vierge'))).toEqual(['Sauce vierge']);

    // A draft says nothing until it's adopted.
    await saveDraft(db, created.formulationId, { content: content({ lines: ['200ml olive oil', '2 tomatoes, concassé'], steps: ['Warm the oil gently with the coriander seeds'] }, { ingredients: [], preparations: [] }, created.preparationId) });
    expect(all(await find(db, 'coriander'))).toEqual([]);
    await adoptDraft(db, created.formulationId, { kind: 'revision', note: '' });
    expect(why(all(await find(db, 'coriander'))[0])).toEqual(['method: Warm the oil gently with the [coriander] seeds']);
    expect(why(all(await find(db, 'concasse'))[0])).toEqual(['line: 2 tomatoes, [concassé]']);

    await updatePreparation(db, created.preparationId, { name: 'Vierge dressing' });
    expect(names(await find(db, 'sauce vierge'))).toEqual([]);
    expect(names(await find(db, 'vierge dressing'))).toEqual(['Vierge dressing']);

    // Archiving the preparation archives what its formulations say too; restoring brings both back.
    const plan = await preparationArchivePlan(db, created.preparationId);
    await archivePreparation(db, created.preparationId, { withFormulations: false, signature: plan.signature });
    expect(all(await find(db, 'coriander'))).toEqual([]);
    expect((await find(db, 'coriander'))!.archivedLeftOut).toBe(1);
    expect(all(await find(db, 'coriander', true))).toMatchObject([{ kind: 'formulation', archived: true }]);
    await restorePreparation(db, created.preparationId);
    expect(all(await find(db, 'coriander'))).toMatchObject([{ kind: 'formulation', archived: false }]);

    const ingredient = (await db.ingredients.toArray()).find((i) => i.name === 'Sorrel')!;
    await setArchived(db, 'ingredients', ingredient.id, false);
    expect(names(await find(db, 'sorrel'))).toEqual(['Sorrel']);
    await updateIngredient(db, ingredient.id, { aliases: ['Oseille'] });
    expect(why(all(await find(db, 'oseille'))[0])).toEqual(['alias: [Oseille]']);

    const deleted = await deleteRecord(db, 'ingredients', ingredient.id);
    expect(names(await find(db, 'sorrel'))).toEqual([]);
    expect((await find(db, 'sorrel', true))!.archivedLeftOut).toBe(0);
    await undoDelete(db, deleted);
    expect(names(await find(db, 'sorrel'))).toEqual(['Sorrel']);
  });

  it('sees a change made in another window at once', async () => {
    const { db, built } = await library();
    const other = new GusDatabase(db.name);
    opened.push(other);
    await other.open();
    await updatePreparation(other, built.preparations['Dashi']!, { name: 'Ichiban dashi' });
    expect(names(await find(db, 'ichiban'))).toEqual(['Ichiban dashi']);
    expect(all(await find(db, 'ichiban')).every((r) => r.kind === 'preparation')).toBe(true);
  });

  it('a rebuild gives exactly the entries the commits gave', async () => {
    const { db, built } = await library();
    await updatePreparation(db, built.preparations['Salsa verde']!, { aliases: ['Green sauce'] });
    await setArchived(db, 'dishes', (await db.dishes.toArray()).find((d) => d.name === 'Fennel and orange crudo')!.id, true);
    const before = (await db.searchEntries.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    expect(before.length).toBeGreaterThan(50);
    await rebuildSearch(db);
    const after = (await db.searchEntries.toArray()).sort((a, b) => a.id.localeCompare(b.id));
    expect(after).toEqual(before);
    expect(names(await find(db, 'green sauce'))).toEqual(['Salsa verde']);
  });

  it('is never in a backup, and is made again from the records on restore', async () => {
    const { db } = await library();
    const dir = mkdtempSync(join(tmpdir(), 'gus-search-'));
    try {
      const path = join(dir, 'backup.zip');
      await writeBackupFile(db, path, { appVersion: 'test' });
      const data = JSON.parse(strFromU8(unzipSync(readFileSync(path))['data.json']!)) as { tables: Record<string, unknown> };
      expect(Object.keys(data.tables)).not.toContain('searchEntries');
      const staging = new GusDatabase(`gus-staging-search-${crypto.randomUUID()}`);
      await staging.open();
      try {
        await restoreBackupFile(staging, path);
        const restored = (await staging.searchEntries.toArray()).sort((a, b) => a.id.localeCompare(b.id));
        const original = (await db.searchEntries.toArray()).sort((a, b) => a.id.localeCompare(b.id));
        expect(restored).toEqual(original);
        expect(names(await find(staging, 'chinois'))).toEqual(['Brown chicken jus · ']);
      } finally {
        await staging.delete();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is built by the schema 9 upgrade for a notebook made before it', async () => {
    const name = `gus-staging-v8-${crypto.randomUUID()}`;
    const old = new GusDatabase(name, { maxVersion: 8 });
    await old.open();
    await buildNotebook(old, LIBRARY);
    old.close();
    const db = new GusDatabase(name);
    try {
      await db.open();
      expect(db.verno).toBe(SCHEMA_VERSION);
      expect(names(await find(db, 'chinois'))).toEqual(['Brown chicken jus · ']);
    } finally {
      await db.delete();
    }
  });
});
