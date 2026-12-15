import { describe, expect, it } from 'vitest';
import { covers } from '../versions/versionVector';
import { difference, differingFields, keptResolutions, loosens, sameContent, settledRecord, type Versioned } from './reconcile';

const record = (over: Partial<Versioned> & Record<string, unknown> = {}): Versioned => ({
  id: 'r',
  aggregateId: 'r',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  deletedAt: null,
  deletedBy: null,
  epoch: 'e',
  vv: { a: 1 },
  dot: { deviceId: 'a', counter: 1 },
  ...over,
});

describe('what differs', () => {
  it('compares content, never change metadata or times', () => {
    const a = record({ title: 'Stock', body: 'x', updatedAt: '2026-12-02T00:00:00.000Z' });
    const b = record({ title: 'Stock', body: 'x', vv: { b: 4 }, dot: { deviceId: 'b', counter: 4 } });
    expect(sameContent(a, b)).toBe(true);
    expect(differingFields(a, { ...b, body: 'y' })).toEqual(['body']);
    expect(differingFields(record({ tags: { z: 1, a: 2 } }), record({ tags: { a: 2, z: 1 } }))).toEqual([]);
  });
  it('treats deleted on both as the same, and deleted on one as different', () => {
    const gone = { deletedAt: '2026-12-02T00:00:00.000Z', deletedBy: { deviceId: 'a', counter: 2 } };
    expect(sameContent(record({ ...gone, body: 'x' }), record({ ...gone, body: 'y' }))).toBe(true);
    expect(sameContent(record({ ...gone }), record())).toBe(false);
  });
  it('says how the other branch’s version stands, by vectors only', () => {
    const here = record({ title: 'Here', vv: { a: 2, b: 1 } });
    expect(difference(undefined, record())).toBe('new');
    expect(difference(here, record({ title: 'There', vv: { a: 2, b: 3 } }))).toBe('changed-there');
    expect(difference(here, record({ title: 'There', vv: { a: 1, b: 3 } }))).toBe('changed-both');
    expect(difference(here, record({ title: 'Older', vv: { a: 1, b: 1 } }))).toBe('included');
    // A later time never makes a version win: only its vector says what it has seen.
    expect(difference(here, record({ title: 'There', vv: { a: 1, b: 3 }, updatedAt: '2030-01-01T00:00:00.000Z' }))).toBe('changed-both');
  });
});

describe('what a choice writes', () => {
  const dot = { deviceId: 'c', counter: 9 };
  it('writes the chosen content as a new change covering every version settled', () => {
    const here = record({ title: 'Here', vv: { a: 3 }, restriction: 'personal' });
    const there = record({ title: 'There', vv: { a: 1, b: 5 }, restriction: 'personal' });
    const out = settledRecord('captures', there, [here, there], { dot, epoch: 'e2', at: '2026-12-15T12:00:00.000Z' });
    expect(out).toMatchObject({ title: 'There', dot, epoch: 'e2', updatedAt: '2026-12-15T12:00:00.000Z', id: 'r', createdAt: there.createdAt });
    expect(covers(out.vv, here.vv) && covers(out.vv, there.vv) && out.vv.c === 9).toBe(true);
  });
  it('never loosens: the result is as restricted as the strictest version', () => {
    const here = record({ restriction: 'personal' });
    const there = record({ restriction: 'workplace', vv: { b: 1 } });
    const out = settledRecord('captures', here, [here, there], { dot, epoch: 'e', at: 'now' });
    expect(out.restriction).toBe('workplace');
    expect(loosens(out, [here, there])).toBe(false);
    expect(loosens({ ...out, restriction: 'personal' }, [here, there])).toBe(true);
  });
  it('keeps every resolution of an uncertainty: the chosen one current, the others earlier, oldest first', () => {
    const r = (note: string, at: string) => ({ kind: 'confirmed' as const, note, at });
    const here = record({ resolution: r('Half', '2026-12-03'), earlierResolutions: [r('First', '2026-12-01')], status: 'resolved' });
    const there = record({ resolution: r('A third', '2026-12-02'), earlierResolutions: [r('First', '2026-12-01')], status: 'resolved', vv: { b: 1 } });
    const out = settledRecord('uncertainties', here, [here, there], { dot, epoch: 'e', at: 'now' });
    expect(out.resolution).toEqual(r('Half', '2026-12-03'));
    expect(out.earlierResolutions).toEqual([r('First', '2026-12-01'), r('A third', '2026-12-02')]);
    expect(keptResolutions({ resolution: null, earlierResolutions: [] }, [{ resolution: r('Only there', '2026-12-04'), earlierResolutions: [] }])).toEqual([r('Only there', '2026-12-04')]);
  });
  it('can keep a record out of the notebook, its content kept in the tombstone', () => {
    const there = record({ body: 'New there', vv: { b: 2 } });
    const out = settledRecord('captures', there, [there], { dot, epoch: 'e', at: 'now', deleted: true });
    expect(out).toMatchObject({ body: 'New there', deletedAt: 'now', deletedBy: dot });
  });
});
