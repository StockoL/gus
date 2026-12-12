/**
 * More windows on the same notebook (desktop only). Each window is a full
 * Gus; what one saves appears in the others (data/store → change events).
 * Starting Gus again only brings its window forward (single instance), so
 * this is how a chef gets a second window: Ctrl+N, or Settings → Windows.
 */

import { invoke } from '@tauri-apps/api/core';
import { inApp } from './ipc';

/** Windows desktops can open more windows; Android shows one at a time. */
export function canOpenWindows(): boolean {
  return inApp() && /Windows/.test(navigator.userAgent);
}

export function openAnotherWindow(): Promise<string> {
  return invoke<string>('new_window');
}

/** Ctrl+N opens another window, as it does in most desktop apps. */
export function installNewWindowShortcut(): void {
  if (!canOpenWindows()) return;
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'n' || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    void openAnotherWindow();
  });
}
