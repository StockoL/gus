/**
 * The capture being written (F3.2; GUS §36, §94). Kept on this device as it's
 * typed, so closing the dialog, Escape, leaving the screen or the app closing
 * never loses it: it's there when Capture opens again, until the chef keeps
 * it or discards it. Photos and files already added are media records of the
 * notebook; their ids are kept here with the words.
 *
 * Local app state only (like the remembered scale, D174): not in the
 * notebook, a backup or a transfer. Every window shares it.
 */

import type { NavigationalRef } from '../../domain/capture/types';
import { readStored, writeStored } from '../../platform/storage';

const KEY = 'capture.pending';

export interface PendingCapture {
  title: string;
  body: string;
  description: string;
  mediaRecordIds: string[];
  /** The record it was started from, while the chef hasn't removed it. */
  context: NavigationalRef | null;
  /** How long each recording made here lasts, in ms, by its media record: shown while the capture is written, never kept in the notebook. */
  lengths?: Record<string, number>;
}

export const EMPTY_PENDING: PendingCapture = { title: '', body: '', description: '', mediaRecordIds: [], context: null };

export function readPending(): PendingCapture | null {
  const kept = readStored<PendingCapture | null>(KEY, null);
  return kept && typeof kept === 'object' ? { ...EMPTY_PENDING, ...kept } : null;
}

export function writePending(pending: PendingCapture): void {
  writeStored(KEY, pending);
}

export function clearPending(): void {
  writeStored(KEY, null);
}

/** True when nothing has been written or added yet. */
export function isBlank(p: PendingCapture): boolean {
  return !p.title.trim() && !p.body.trim() && !p.description.trim() && p.mediaRecordIds.length === 0;
}

/** The record a screen shows, from its path: the context Capture offers (removable). */
export function contextOf(path: string): NavigationalRef | null {
  const m = /^\/library\/(preparation|dish|ingredient|menu|supplier)\/([^/?]+)$/.exec(path);
  if (m) return { kind: m[1] as NavigationalRef['kind'], id: decodeURIComponent(m[2]!) };
  const c = /^\/inbox\/([^/?]+)$/.exec(path);
  if (c) return { kind: 'capture', id: decodeURIComponent(c[1]!) };
  return null;
}
