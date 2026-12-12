/**
 * Imported Mep recipes and the formulation in force (D100, S1 D-2 and D-3):
 * adoption is never invented, ideas never become defaults, Mep's current
 * version carries over for continuity, and restrictions are preserved.
 * Built on the v14 fixture (made by Mep at the baseline) with extra rows.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveInForce } from '../../domain/formulations/inForce';
import { culinaryData } from '../../domain/formulations/walk';
import { readMepExport, type MepRow } from './legacy/readMepExport';
import { mapMepV14 } from './map';
import { verifyRestrictions } from './restrictions';

const backup = await readMepExport(new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'mep-v14-synthetic.zip'))));
const kitchenId = String(backup.tables.kitchens![0]!.id);
const at = '2026-11-01T10:00:00.000Z';

/** One preparation with one variation, built as Mep v14 stored it. */
function recipe(key: string, variation: Partial<MepRow>, versions: number): { components: MepRow[]; variations: MepRow[]; versions: MepRow[] } {
  const vers = Array.from({ length: versions }, (_, i) => ({ variationId: `v-${key}`, parentId: i ? `ver-${key}-${i - 1}` : null, changeNote: '', id: `ver-${key}-${i}`, createdAt: at, updatedAt: at }));
  return {
    components: [{ name: `Case ${key}`, typeId: null, tagIds: [], aliases: [], id: `c-${key}`, createdAt: at, updatedAt: at }],
    variations: [{ componentId: `c-${key}`, source: 'house', sourceDetail: null, kitchenId, workplace: true, forkedFromId: null, status: 'draft', baseYield: null, note: '', suggestedToChef: null, currentVersionId: vers.at(-1)?.id ?? null, id: `v-${key}`, createdAt: at, updatedAt: at, ...variation }],
    versions: vers,
  };
}

const cases = {
  current: recipe('current', {}, 2),
  ready: recipe('ready', { status: 'ready', source: 'idea' }, 1),
  idea: recipe('idea', { source: 'idea' }, 1),
  empty: recipe('empty', {}, 0),
  noCurrent: recipe('nocurrent', { currentVersionId: null }, 2),
  mine: recipe('mine', { source: 'mine', kitchenId: null, workplace: false }, 1),
  unknown: recipe('unknown', { source: 'book', workplace: null }, 1),
};
const tables = { ...backup.tables };
for (const table of ['components', 'variations', 'versions'] as const) tables[table] = [...(tables[table] ?? []), ...Object.values(cases).flatMap((c) => c[table])];
const extended = { ...backup, tables };
const mapping = await mapMepV14(extended);
const r = mapping.records;
const data = culinaryData({ preparations: r.preparations, formulations: r.formulations, revisions: r.formulationRevisions, suggestions: r.formulationChoiceSuggestions, ingredients: r.ingredients, products: r.products });
const formulation = (key: string) => r.formulations.find((f) => f.id === `v-${key}`)!;
const inForce = (key: string) => resolveInForce(`c-${key}`, [kitchenId], data);

describe('imported recipes and the formulation in force', () => {
  it('a current saved version becomes the adopted revision, as an import, with unknown development, and resolves', () => {
    const f = formulation('current');
    expect(f).toMatchObject({ development: null, adoptedRevisionId: 'ver-current-1', legacy: { sourceCategory: 'house' } });
    // Continuity, not a Gus adoption event: changeKind 'import' and no adopting device.
    expect(r.formulationRevisions.find((rev) => rev.id === 'ver-current-1')).toMatchObject({ changeKind: 'import', adoptedBy: null });
    expect(inForce('current')).toMatchObject({ status: 'resolved', formulationId: 'v-current', via: 'single-candidate' });
  });

  it('an idea never becomes the default, even marked ready in Mep; Mep’s pick is the suggestion', () => {
    for (const key of ['idea', 'ready']) {
      expect(formulation(key).development).toBeNull(); // not invented as "experimental"
      expect(inForce(key)).toMatchObject({ status: 'unresolved', reason: 'none-eligible', suggestionId: `v-${key}` });
    }
    expect('formulationChoices' in r).toBe(false); // the importer never makes a choice
  });

  it('an empty recipe gets no revision and no adoption: readable, never in force, no suggestion', () => {
    expect(formulation('empty').adoptedRevisionId).toBeNull();
    expect(r.formulationRevisions.filter((rev) => rev.formulationId === 'v-empty')).toEqual([]);
    expect(inForce('empty')).toMatchObject({ status: 'unresolved', candidates: [], suggestionId: null });
    expect(mapping.review.informational.some((i) => i.includes('v-empty'))).toBe(true);
  });

  it('a recipe whose current version wasn’t recorded keeps every version, none adopted', () => {
    expect(formulation('nocurrent').adoptedRevisionId).toBeNull();
    expect(r.formulationRevisions.filter((rev) => rev.formulationId === 'v-nocurrent')).toHaveLength(2);
    expect(inForce('nocurrent')).toMatchObject({ status: 'unresolved', candidates: [] });
    expect(mapping.review.historicalUncertainty.some((i) => i.includes('v-nocurrent'))).toBe(true);
  });
});

describe('restrictions are preserved', () => {
  it('Mep’s marks map unchanged: workplace, personal, unknown; nothing loosens', () => {
    expect(formulation('current').restriction).toBe('workplace');
    expect(formulation('mine').restriction).toBe('personal');
    expect(formulation('unknown').restriction).toBe('unknown');
    expect(formulation('idea').restriction).toBe('workplace');
    expect(verifyRestrictions(extended, mapping).looser).toEqual([]);
  });

  it('the eligibility rules change no restriction: a resolved recipe keeps its mark', () => {
    expect(inForce('mine')).toMatchObject({ status: 'resolved', formulationId: 'v-mine' });
    expect(formulation('mine').restriction).toBe('personal');
    expect(inForce('unknown')).toMatchObject({ status: 'resolved', formulationId: 'v-unknown' });
    expect(formulation('unknown').restriction).toBe('unknown');
  });
});

describe('the states fixture (mep-v14-states-synthetic.zip)', () => {
  it('maps its three recipes to the states it was made for', async () => {
    const states = await mapMepV14(await readMepExport(new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'mep-v14-states-synthetic.zip')))));
    const s = states.records;
    const d = culinaryData({ preparations: s.preparations, formulations: s.formulations, revisions: s.formulationRevisions, suggestions: s.formulationChoiceSuggestions, ingredients: s.ingredients, products: s.products });
    const byName = (name: string) => s.formulations.find((f) => s.preparations.find((p) => p.id === f.preparationId)?.name === name)!;
    const resolve = (name: string) => resolveInForce(byName(name).preparationId, [kitchenId], d);
    expect(byName('Pickled shallots').adoptedRevisionId).toBeNull();
    expect(s.formulationRevisions.filter((r) => r.formulationId === byName('Pickled shallots').id)).toEqual([]);
    expect(resolve('Pickled shallots')).toMatchObject({ status: 'unresolved', candidates: [], suggestionId: null });
    expect(byName('Brown butter').adoptedRevisionId).toBeNull();
    expect(s.formulationRevisions.filter((r) => r.formulationId === byName('Brown butter').id)).toHaveLength(2);
    expect(resolve('Brown butter')).toMatchObject({ status: 'unresolved', candidates: [] });
    expect(resolve('Smoked tomato')).toMatchObject({ status: 'unresolved', reason: 'none-eligible', suggestionId: byName('Smoked tomato').id });
    // The base fixture's "Mine" fork keeps its workplace restriction and is the chef's personal practice.
    const mine = s.formulations.find((f) => f.legacy?.sourceCategory === 'mine')!;
    expect([mine.personalPractice, mine.restriction]).toEqual([true, 'workplace']);
  });
});
