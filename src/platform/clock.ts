/**
 * Reading the clocks (src-tauri/src/clock.rs). What a moment means, and how
 * to tell an elapsed time from one that can't be known, is in
 * domain/time/elapsed.ts.
 */

import { invoke } from '@tauri-apps/api/core';

/** The same shape as domain/time/elapsed.ts → Moment (platform doesn't import domain). */
export interface Moment {
  wall: number;
  up: number;
  boot: string;
}

/** Now, by the wall clock and by time since the device started (counting sleep). */
export function moment(): Promise<Moment> {
  return invoke<Moment>('moment');
}
