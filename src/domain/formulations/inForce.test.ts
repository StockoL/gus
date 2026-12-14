/**
 * Regression fixtures for the D100 resolution hierarchy as amended by D122
 * (eligibility: not archived, not experimental, adopted, and established; the
 * Mep compatibility rule was retired at schema v7, D169) and D123 (tier 4 reads personal practice, never the
 * disclosure restriction).
 */
import { describe, expect, it } from 'vitest';
import type { Formulation, FormulationChoice } from '../culinary/types';
import { isAutoEligible, isOperational, resolveInForce, type InForceData } from './inForce';

const KITCHEN = 'kitchen-a';
const OTHER = 'kitchen-b';

function f(id: string, extra: Partial<Formulation> = {}): Formulation {
  return { id, preparationId: 'prep', name: '', restriction: 'personal', kitchenId: null, personalPractice: null, sourceRefs: [], derivedFrom: null, development: 'established', labelIds: [], note: '', batchLimit: null, adoptedRevisionId: `${id}-r1`, archivedAt: null, ...extra };
}
const choose = (formulationId: string, contextId = KITCHEN, preparationId = 'prep'): FormulationChoice => ({ id: `c-${formulationId}`, contextKind: 'kitchen', contextId, preparationId, formulationId, chosenAt: '2026-12-01', madeBy: 'chef' });
const data = (formulations: Formulation[], choices: FormulationChoice[] = []): InForceData => ({ formulations, choices });
const inKitchen = (d: InForceData) => resolveInForce('prep', [KITCHEN], d);
/** Established as the chef's personal practice (D123). */
const mine: Partial<Formulation> = { personalPractice: true };

describe('eligibility (D-1, D-2, D-3)', () => {
  it('needs: not archived, not experimental, an adopted revision, and established', () => {
    expect(isAutoEligible(f('ok'))).toBe(true);
    expect(isAutoEligible(f('archived', { archivedAt: '2026-11-30' }))).toBe(false);
    expect(isAutoEligible(f('trial', { development: 'experimental' }))).toBe(false);
    expect(isAutoEligible(f('unadopted', { adoptedRevisionId: null }))).toBe(false);
    expect(isAutoEligible(f('made in Gus, development not recorded', { development: null }))).toBe(false);
  });

  it('not-recorded development is never automatic, whatever the formulation’s history (D169)', () => {
    expect(isAutoEligible(f('imported, development not recorded', { development: null, sourceRefs: [{ sourceId: 'v7-source:x', locator: null }] }))).toBe(false);
  });

  it('operational use needs only an adopted revision and no archive; an experiment can be operational', () => {
    expect(isOperational(f('trial', { development: 'experimental' }))).toBe(true);
    expect(isOperational(f('unadopted', { adoptedRevisionId: null }))).toBe(false);
    expect(isOperational(f('archived', { archivedAt: '2026-11-30' }))).toBe(false);
  });
});

describe('the hierarchy', () => {
  it('1. a valid explicit choice decides, even over a sole kitchen formulation', () => {
    expect(inKitchen(data([f('house', { kitchenId: KITCHEN, restriction: 'workplace' }), f('own', mine)], [choose('own')]))).toMatchObject({ status: 'resolved', formulationId: 'own', via: 'choice' });
  });

  it('1. an adopted experimental formulation can be chosen deliberately', () => {
    const d = data([f('trial', { kitchenId: KITCHEN, development: 'experimental' }), f('house', { kitchenId: KITCHEN, restriction: 'workplace' })], [choose('trial')]);
    expect(inKitchen(d)).toMatchObject({ status: 'resolved', formulationId: 'trial', via: 'choice' });
  });

  it('1. invalid choices are ignored: unadopted, another kitchen’s, another preparation’s, or missing', () => {
    const two = [f('a', { kitchenId: KITCHEN }), f('b', { kitchenId: KITCHEN })];
    const unresolved = { status: 'unresolved', reason: 'several' };
    expect(inKitchen(data([...two, f('unadopted', { kitchenId: KITCHEN, adoptedRevisionId: null })], [choose('unadopted')]))).toMatchObject(unresolved);
    expect(inKitchen(data(two, [choose('a', OTHER)]))).toMatchObject(unresolved);
    expect(inKitchen(data([...two, f('other-prep', { preparationId: 'prep-2' })], [choose('other-prep', KITCHEN, 'prep')]))).toMatchObject(unresolved);
    expect(inKitchen(data(two, [choose('gone')]))).toMatchObject(unresolved);
  });

  it('2. the sole eligible kitchen formulation resolves; a personal one does not compete', () => {
    expect(inKitchen(data([f('house', { kitchenId: KITCHEN, restriction: 'workplace' }), f('own', mine)]))).toMatchObject({ status: 'resolved', formulationId: 'house', via: 'single-candidate' });
  });

  it('2. a sole experimental kitchen formulation is not automatic: the personal tier applies instead', () => {
    expect(inKitchen(data([f('trial', { kitchenId: KITCHEN, development: 'experimental' })]))).toMatchObject({ status: 'unresolved', reason: 'none-eligible', candidates: ['trial'] });
    expect(inKitchen(data([f('trial', { kitchenId: KITCHEN, development: 'experimental' }), f('own', mine)]))).toMatchObject({ status: 'resolved', formulationId: 'own' });
  });

  it('2. ineligible kitchen formulations don’t make the eligible one ambiguous', () => {
    const d = data([f('house', { kitchenId: KITCHEN }), f('trial', { kitchenId: KITCHEN, development: 'experimental' }), f('unadopted', { kitchenId: KITCHEN, adoptedRevisionId: null })]);
    expect(inKitchen(d)).toMatchObject({ status: 'resolved', formulationId: 'house' });
  });

  it('2. an unadopted formulation is never in force, and isn’t a candidate for choosing', () => {
    const result = inKitchen(data([f('unadopted', { kitchenId: KITCHEN, adoptedRevisionId: null })]));
    expect(result).toEqual({ status: 'unresolved', reason: 'none-eligible', candidates: [], contextId: KITCHEN });
  });

  it('3. several eligible kitchen formulations alongside a personal one need an explicit choice', () => {
    const d = data([f('a', { kitchenId: KITCHEN, restriction: 'workplace' }), f('b', { kitchenId: KITCHEN, restriction: 'personal' }), f('own', mine)]);
    expect(inKitchen(d)).toMatchObject({ status: 'unresolved', reason: 'several' });
  });

  it('4. with no eligible kitchen formulation, the sole eligible personal one resolves; workplace from elsewhere is never assumed', () => {
    expect(inKitchen(data([f('bistro', { kitchenId: OTHER, restriction: 'workplace' }), f('own', mine)]))).toMatchObject({ status: 'resolved', formulationId: 'own' });
  });

  it('4. an experimental personal formulation never becomes the default by existing', () => {
    expect(inKitchen(data([f('trial', { development: 'experimental', ...mine })]))).toMatchObject({ status: 'unresolved', reason: 'none-eligible' });
  });

  it('5. several eligible personal formulations need a choice', () => {
    const result = inKitchen(data([f('one', mine), f('two', mine)]));
    expect(result).toMatchObject({ status: 'unresolved', reason: 'several', candidates: ['one', 'two'] });
  });

  it('6. nothing eligible: unresolved; no formulation at all: none', () => {
    expect(inKitchen(data([f('bistro', { kitchenId: OTHER, restriction: 'workplace' })]))).toMatchObject({ status: 'unresolved', reason: 'none-eligible' });
    expect(inKitchen(data([f('mystery', { restriction: 'unknown' })]))).toMatchObject({ status: 'unresolved', reason: 'none-eligible' });
    expect(inKitchen(data([]))).toEqual({ status: 'none' });
  });

  it('1. a choice keeps an archived formulation in force (W5.7: archiving never silently selects another)', () => {
    const d = data([f('old', { kitchenId: KITCHEN, archivedAt: '2026-11-30' }), f('new', { kitchenId: KITCHEN })], [choose('old')]);
    expect(inKitchen(d)).toMatchObject({ status: 'resolved', formulationId: 'old', via: 'choice' });
    // Kept only where chosen: elsewhere the rules apply without it.
    expect(resolveInForce('prep', [OTHER], d)).toMatchObject({ status: 'unresolved', candidates: ['new'] });
    // An archived formulation never resolves automatically, and an unadopted one can't stay chosen.
    expect(inKitchen(data([f('old', { kitchenId: KITCHEN, archivedAt: '2026-11-30' })]))).toEqual({ status: 'none' });
    expect(inKitchen(data([f('old', { kitchenId: KITCHEN, archivedAt: '2026-11-30', adoptedRevisionId: null })], [choose('old')]))).toEqual({ status: 'none' });
  });

  it('a choice the v7 upgrade made decides as a choice does (D169)', () => {
    const kept: FormulationChoice = { ...choose('b'), madeBy: 'upgrade' };
    expect(inKitchen(data([f('a', { kitchenId: KITCHEN }), f('b', { kitchenId: KITCHEN, development: null })], [kept]))).toMatchObject({ status: 'resolved', formulationId: 'b', via: 'choice' });
  });
});

describe('personal practice, independent of restriction and kitchen (D123)', () => {
  it('a personal-practice formulation keeps a workplace restriction inherited from its sources, and resolves in tier 4', () => {
    const own = f('own-from-house', { restriction: 'workplace', personalPractice: true, derivedFrom: { formulationId: 'house', revisionId: null, relation: 'adaptation', note: '' } });
    const d = data([f('house', { kitchenId: OTHER, restriction: 'workplace' }), own]);
    expect(inKitchen(d)).toMatchObject({ status: 'resolved', formulationId: 'own-from-house', via: 'single-candidate' });
    expect(d.formulations.find((x) => x.id === 'own-from-house')!.restriction).toBe('workplace');
  });

  it('personal practice with a kitchen association: tier 2 in its kitchen, tier 4 elsewhere', () => {
    const both = f('both', { kitchenId: OTHER, restriction: 'workplace', personalPractice: true });
    expect(resolveInForce('prep', [OTHER], data([both]))).toMatchObject({ status: 'resolved', formulationId: 'both' });
    expect(inKitchen(data([both]))).toMatchObject({ status: 'resolved', formulationId: 'both' });
  });

  it('personal practice without a kitchen association resolves in tier 4', () => {
    expect(inKitchen(data([f('own', mine)]))).toMatchObject({ status: 'resolved', formulationId: 'own' });
  });

  it('not recorded and “no” never qualify, whatever the restriction says', () => {
    for (const personalPractice of [null, false]) {
      for (const restriction of ['personal', 'unknown', 'workplace'] as const) {
        expect(inKitchen(data([f('x', { personalPractice, restriction })]))).toMatchObject({ status: 'unresolved', reason: 'none-eligible', candidates: ['x'] });
      }
    }
  });

  it('a “Not workplace material” restriction alone is no longer read as personal practice', () => {
    expect(inKitchen(data([f('unrestricted', { restriction: 'personal', personalPractice: null })]))).toMatchObject({ status: 'unresolved' });
  });

  it('several eligible kitchen formulations alongside an eligible personal one: explicit choice', () => {
    const d = data([f('a', { kitchenId: KITCHEN }), f('b', { kitchenId: KITCHEN }), f('own', mine)]);
    expect(inKitchen(d)).toMatchObject({ status: 'unresolved', reason: 'several', candidates: ['a', 'b', 'own'] });
  });

  it('a personal formulation that is experimental, archived or unadopted is not automatic', () => {
    expect(inKitchen(data([f('trial', { ...mine, development: 'experimental' })]))).toMatchObject({ status: 'unresolved' });
    expect(inKitchen(data([f('old', { ...mine, archivedAt: '2026-11-30' })]))).toEqual({ status: 'none' });
    expect(inKitchen(data([f('draft-only', { ...mine, adoptedRevisionId: null })]))).toMatchObject({ status: 'unresolved', candidates: [] });
  });

  it('only eligible personal formulations count: an ineligible one doesn’t make the eligible one ambiguous', () => {
    const d = data([f('own', mine), f('trial', { ...mine, development: 'experimental' }), f('ref', { personalPractice: false })]);
    expect(inKitchen(d)).toMatchObject({ status: 'resolved', formulationId: 'own' });
  });
});
