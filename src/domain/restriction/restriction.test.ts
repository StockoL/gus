import { describe, expect, it } from 'vitest';
import {
  canDisclose,
  effectiveMediaRestriction,
  inherit,
  isRestricted,
  loosen,
  outputsPreserveRestriction,
  RestrictionError,
  strictest,
  tighten,
  type Restriction,
} from './restriction';

// Ported from Mep's workplaceCaptures.test.ts → "workplace marks: the rules (DECISION 76)",
// with Mep's true / null / false as workplace / unknown / personal.
describe('the rules, ported from Mep', () => {
  it('strictest: workplace, then unknown, then personal; unknown counts as restricted', () => {
    expect(strictest('personal', 'unknown')).toBe('unknown');
    expect(strictest('personal', 'workplace', 'unknown')).toBe('workplace');
    expect(strictest('personal', 'personal')).toBe('personal');
    expect(isRestricted('unknown')).toBe(true);
    expect(isRestricted('workplace')).toBe(true);
    expect(isRestricted('personal')).toBe(false);
  });

  it('a photo’s restriction is the strictest of its own and everything using it', () => {
    expect(effectiveMediaRestriction('personal', ['personal', 'unknown'], false)).toBe('unknown');
    expect(effectiveMediaRestriction('personal', ['workplace'], false)).toBe('workplace');
    expect(effectiveMediaRestriction('personal', [], false)).toBe('personal');
  });

  it('label and paper-sheet photos are always workplace', () => {
    expect(effectiveMediaRestriction('personal', [], true)).toBe('workplace');
    expect(() => loosen('workplace', 'personal', { assertedBy: 'chef', at: '2026-12-01T10:00:00Z' }, { inherentlyWorkplace: true })).toThrow(RestrictionError);
  });

  it('copying keeps the restriction: a copy of workplace material stays workplace', () => {
    expect(inherit('workplace')).toBe('workplace');
    expect(inherit('personal')).toBe('personal');
    expect(inherit('personal', 'unknown')).toBe('unknown');
  });

});

describe('automatic operations only preserve or tighten', () => {
  const all: Restriction[] = ['personal', 'unknown', 'workplace'];
  it.each(all.flatMap((a) => all.map((b) => [a, b] as const)))('tighten(%s, %s) is never looser than %s', (current, proposed) => {
    const result = tighten(current, proposed);
    expect(strictest(result, current)).toBe(result);
  });

  it('a transformation with no known source is unknown, never personal', () => {
    expect(inherit()).toBe('unknown');
  });

  it('checks every output of a one-to-many transformation', () => {
    expect(outputsPreserveRestriction(['workplace', 'personal'], ['workplace', 'workplace'])).toBe(true);
    expect(outputsPreserveRestriction(['workplace', 'personal'], ['workplace', 'personal'])).toBe(false);
  });
});

describe('loosening is the chef’s recorded assertion', () => {
  it('refuses without an assertion', () => {
    expect(() => loosen('workplace', 'personal', null)).toThrow(RestrictionError);
    expect(() => loosen('unknown', 'personal', { assertedBy: ' ', at: '2026-12-01T10:00:00Z' })).toThrow(RestrictionError);
  });

  it('records the assertion when it loosens', () => {
    const assertion = { assertedBy: 'chef', at: '2026-12-01T10:00:00Z', reason: 'My own recipe from home' };
    expect(loosen('unknown', 'personal', assertion)).toEqual({ restriction: 'personal', assertion });
  });

  it('needs no assertion to tighten', () => {
    expect(loosen('personal', 'workplace', null)).toEqual({ restriction: 'workplace', assertion: null });
  });
});

describe('canDisclose checks each purpose separately, on the actual payload', () => {
  const mine = { id: 'a', restriction: 'personal' as const };
  const house = { id: 'b', restriction: 'workplace' as const };
  const notKnown = { id: 'c', restriction: 'unknown' as const };

  it('encrypted continuity: nothing until enabled; restricted material only with the chef’s confirmation', () => {
    expect(canDisclose([mine], 'encrypted-continuity').allowed).toBe(false);
    expect(canDisclose([mine], 'encrypted-continuity', { continuityEnabled: true }).allowed).toBe(true);
    expect(canDisclose([mine, house], 'encrypted-continuity', { continuityEnabled: true })).toEqual({
      allowed: false,
      refused: [{ id: 'b', reason: 'restricted-needs-continuity-confirmation' }],
    });
    expect(canDisclose([house, notKnown], 'encrypted-continuity', { continuityEnabled: true, continuityCoversRestricted: true }).allowed).toBe(true);
  });

  it('enabling continuity enables nothing else', () => {
    const permissions = { continuityEnabled: true, continuityCoversRestricted: true };
    expect(canDisclose([house], 'share', permissions).allowed).toBe(false);
    expect(canDisclose([house], 'publish', permissions).allowed).toBe(false);
    expect(canDisclose([mine], 'external-ai', permissions).allowed).toBe(false);
  });

  it('sharing restricted material needs a decision for each item', () => {
    expect(canDisclose([mine, house], 'share', { shareDecisions: new Set(['b']) }).allowed).toBe(true);
    expect(canDisclose([mine, house, notKnown], 'share', { shareDecisions: new Set(['b']) }).refused).toEqual([{ id: 'c', reason: 'restricted-needs-share-decision' }]);
  });

  it('publishing never includes workplace or unknown material', () => {
    expect(canDisclose([mine], 'publish').allowed).toBe(true);
    expect(canDisclose([notKnown], 'publish').refused[0]!.reason).toBe('restricted-never-published');
  });

  it('external processing is not in the initial release, even for the chef’s own material', () => {
    for (const purpose of ['external-ai', 'external-ocr', 'external-transcription'] as const) {
      expect(canDisclose([mine], purpose).refused[0]!.reason).toBe('not-in-initial-release');
    }
  });

  it('diagnostics carry synthetic or redacted content only', () => {
    expect(canDisclose([{ ...mine, synthetic: true }], 'diagnostics').allowed).toBe(true);
    expect(canDisclose([mine], 'diagnostics').allowed).toBe(false);
  });

  it('an empty payload discloses nothing and is allowed', () => {
    expect(canDisclose([], 'publish')).toEqual({ allowed: true, refused: [] });
  });
});
