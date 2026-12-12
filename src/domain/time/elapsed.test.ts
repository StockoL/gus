import { describe, expect, it } from 'vitest';
import { elapsed, wallClockMoved, type Moment } from './elapsed';

const MIN = 60_000;
const at = (wall: number, up: number, boot = 'w1'): Moment => ({ wall, up, boot });
const T = Date.UTC(2026, 11, 12, 9, 0, 0);

describe('elapsed time (W7.1)', () => {
  it('running normally', () => {
    expect(elapsed(at(T, 1000), at(T + 5 * MIN, 1000 + 5 * MIN))).toEqual({ ms: 5 * MIN, certainty: 'sure' });
  });

  it('after the device slept: time since start counts sleep, so it stays right', () => {
    expect(elapsed(at(T, 1000), at(T + 120 * MIN, 1000 + 120 * MIN))).toEqual({ ms: 120 * MIN, certainty: 'sure' });
  });

  it('after the app was killed and opened again: the same start, so still measured', () => {
    expect(elapsed(at(T, 50_000), at(T + 3 * MIN, 50_000 + 3 * MIN))).toMatchObject({ certainty: 'sure', ms: 3 * MIN });
  });

  it('after a reboot: estimated from the wall clock, and says so', () => {
    const start = at(T, 9 * MIN, 'w1');
    const seen = at(T + 2 * MIN, 11 * MIN, 'w1');
    const now = at(T + 10 * MIN, 4 * MIN, 'w2'); // started at T + 6 min, after it was last seen
    expect(elapsed(start, now, seen)).toEqual({ ms: 10 * MIN, certainty: 'restarted' });
  });
});

describe('clock changes (W7.2)', () => {
  it('the wall clock moved forward or back within one start: the measured time is unaffected', () => {
    expect(elapsed(at(T, 1000), at(T + 65 * MIN, 1000 + 5 * MIN))).toEqual({ ms: 5 * MIN, certainty: 'sure' });
    expect(elapsed(at(T, 1000), at(T - 55 * MIN, 1000 + 5 * MIN))).toEqual({ ms: 5 * MIN, certainty: 'sure' });
    expect(wallClockMoved(at(T, 1000), at(T - 55 * MIN, 1000 + 5 * MIN))).toBe(true);
    expect(wallClockMoved(at(T, 1000), at(T + 5 * MIN + 400, 1000 + 5 * MIN))).toBe(false);
  });

  it('time zone and summer-time changes don’t exist for it: moments are UTC milliseconds', () => {
    const beforeChange = at(Date.UTC(2026, 9, 25, 0, 30), 1000);
    const afterChange = at(Date.UTC(2026, 9, 25, 1, 30), 1000 + 60 * MIN); // clocks went back at 01:00 UTC in the UK
    expect(elapsed(beforeChange, afterChange)).toEqual({ ms: 60 * MIN, certainty: 'sure' });
  });

  it('the clock went back while the device was off: unknown, never negative or silently wrong', () => {
    const start = at(T, 9 * MIN, 'w1');
    const seen = at(T + 20 * MIN, 29 * MIN, 'w1');
    const now = at(T + 5 * MIN, 2 * MIN, 'w2'); // by this clock it started before it was last seen running
    expect(elapsed(start, now, seen)).toEqual({ ms: null, certainty: 'unknown' });
    expect(elapsed(start, at(T - 30 * MIN, 1 * MIN, 'w2'))).toEqual({ ms: null, certainty: 'unknown' });
  });

  it('never negative within one start, even from a moment recorded out of order', () => {
    expect(elapsed(at(T, 5000), at(T, 4000)).ms).toBe(0);
  });
});
