/**
 * Pure helpers for captures (F3). What a capture is called when the chef gave
 * it no title, and what it holds, in words. Nothing here guesses what a
 * capture means: it only repeats what the chef kept.
 */

import type { Capture } from './types';

/** How long a label made from the capture's own words may be. */
export const LABEL_LENGTH = 60;

/** Its first line, shortened at a word where it can be. */
function firstLine(text: string): string {
  const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (line.length <= LABEL_LENGTH) return line;
  const cut = line.slice(0, LABEL_LENGTH);
  const space = cut.lastIndexOf(' ');
  return `${(space > LABEL_LENGTH / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export interface MediaCounts {
  photos: number;
  recordings: number;
  files: number;
}

/** Counts a capture's media by kind, from their types. */
export function countMedia(types: readonly string[]): MediaCounts {
  const counts = { photos: 0, recordings: 0, files: 0 };
  for (const type of types) {
    if (type.startsWith('image/')) counts.photos += 1;
    else if (type.startsWith('audio/')) counts.recordings += 1;
    else counts.files += 1;
  }
  return counts;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 photos and a recording", or '' when there's nothing attached. */
export function mediaSummary(counts: MediaCounts): string {
  const parts = [
    counts.photos ? (counts.photos === 1 ? 'a photo' : plural(counts.photos, 'photo', 'photos')) : '',
    counts.recordings ? (counts.recordings === 1 ? 'a recording' : plural(counts.recordings, 'recording', 'recordings')) : '',
    counts.files ? (counts.files === 1 ? 'a file' : plural(counts.files, 'file', 'files')) : '',
  ].filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

const capitalise = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

/**
 * What a capture is called: its title; else the first line of what was
 * written; else of its description; else what it holds ("A photo"); else
 * "Empty capture".
 */
export function captureLabel(capture: Pick<Capture, 'title' | 'body' | 'description'>, mediaTypes: readonly string[] = []): string {
  return (
    firstLine(capture.title) ||
    firstLine(capture.body) ||
    firstLine(capture.description) ||
    capitalise(mediaSummary(countMedia(mediaTypes))) ||
    'Empty capture'
  );
}

/** True when a capture holds nothing at all: no words and no media. Never saved. */
export function isEmptyCapture(capture: Pick<Capture, 'title' | 'body' | 'description' | 'mediaRecordIds'>): boolean {
  return !capture.title.trim() && !capture.body.trim() && !capture.description.trim() && capture.mediaRecordIds.length === 0;
}
