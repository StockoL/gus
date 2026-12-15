/**
 * Whether the notebook is read-only on this device (F9; D178): set by the app
 * root from the device's editing authority, read by dialogs so an edit that
 * can't be saved is refused before the chef composes it. The storage core
 * refuses the write in any case; this only saves wasted effort.
 */

import { useEffect, useState } from 'preact/hooks';

let readOnly = false;
const listeners = new Set<(value: boolean) => void>();

export function setReadOnly(value: boolean): void {
  if (value === readOnly) return;
  readOnly = value;
  for (const listener of listeners) listener(value);
}

export function useReadOnly(): boolean {
  const [value, setValue] = useState(readOnly);
  useEffect(() => {
    setValue(readOnly);
    listeners.add(setValue);
    return () => void listeners.delete(setValue);
  }, []);
  return value;
}

/** What a refused edit says, before anything is typed. */
export const READ_ONLY_TEXT = 'This notebook is read-only on this device: editing is on your other device. Nothing here can be saved until editing returns. You can still read, search and capture.';
