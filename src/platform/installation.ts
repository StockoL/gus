/** What this installation is (src-tauri/src/lib.rs → about): shown in Settings. */

import { invoke } from '@tauri-apps/api/core';

export interface About {
  identifier: string;
  version: string;
  dataFolder: string;
  testHooks: boolean;
}

export function aboutInstallation(): Promise<About> {
  return invoke<About>('about');
}
