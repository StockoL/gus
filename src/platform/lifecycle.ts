/**
 * The window's life (src-tauri/src/closing.rs): when it's asked to close, the
 * app is told first, and the window closes once `beforeClosing` has finished
 * (or after a limit, if it never does).
 */

import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

export async function onClosing(beforeClosing: () => Promise<void>): Promise<void> {
  await getCurrentWindow().listen('gus:closing', async () => {
    try {
      await beforeClosing();
    } finally {
      await invoke('ready_to_close');
    }
  });
}
