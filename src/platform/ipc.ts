/**
 * The app's message bridge (Tauri). The data layer's engine reaches the
 * storage core through this (data/store/tauriEngine.ts → Transport); main.tsx
 * wires the two together. Only src/platform calls Tauri (tests/guards).
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

/** True inside the Gus app (Tauri puts its bridge on the window). */
export function inApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const appTransport = {
  invoke<T>(command: string, args?: unknown): Promise<T> {
    return invoke<T>(command, args as Record<string, unknown> | Uint8Array | undefined);
  },
  listen<T>(event: string, handler: (payload: T) => void): Promise<unknown> {
    return listen<T>(event, (e) => handler(e.payload));
  },
  windowLabel(): string {
    return getCurrentWindow().label;
  },
};
