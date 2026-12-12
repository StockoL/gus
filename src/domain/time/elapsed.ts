/**
 * Elapsed time that is right or says it can't be known (W7.1, W7.2;
 * FPU_RECONCILIATION S-8). A moment is read from two clocks (src-tauri/src/clock.rs):
 *
 * - `wall`: the wall clock, which the chef, the network or a time-zone setting may change;
 * - `up`: time since the device started, counting sleep, which nobody can change
 *   but which starts again at a reboot (`boot` names the start).
 *
 * Within one start, `up` is the truth, whatever the wall clock did. Across a
 * reboot only the wall clock is left: its answer is an estimate, and when it
 * can't even be that (the clock went back), the time is unknown. Never negative.
 */

export interface Moment {
  wall: number;
  up: number;
  boot: string;
}

export type Elapsed =
  /** Measured: right within a second, through sleep, kills and clock changes. */
  | { ms: number; certainty: 'sure' }
  /** The device restarted in between: estimated from the wall clock, which may have been changed. */
  | { ms: number; certainty: 'restarted' }
  /** The device restarted and the wall clock contradicts itself: no honest figure. */
  | { ms: null; certainty: 'unknown' };

/** Tolerance between the two clocks (W7.1 asks for 1 s). */
const SLACK_MS = 1000;

/**
 * Time from `start` to `now`. `seen` is the latest moment known before `now`
 * (the app records one as it runs), used to catch a wall clock moved back
 * while the device was off.
 */
export function elapsed(start: Moment, now: Moment, seen: Moment = start): Elapsed {
  if (start.boot === now.boot) return { ms: Math.max(0, now.up - start.up), certainty: 'sure' };
  // The device started at `now.wall - now.up` by the wall clock: it can't have started before it was last seen running.
  const startedAt = now.wall - now.up;
  const estimate = now.wall - start.wall;
  if (startedAt < seen.wall - SLACK_MS || estimate < 0) return { ms: null, certainty: 'unknown' };
  return { ms: estimate, certainty: 'restarted' };
}

/** Whether the wall clock was changed between two moments of one start (shown so the chef knows why times disagree). */
export function wallClockMoved(a: Moment, b: Moment): boolean {
  return a.boot === b.boot && Math.abs(b.wall - a.wall - (b.up - a.up)) > SLACK_MS;
}
