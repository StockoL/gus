/**
 * Saving everything before a window closes (F1_PLAN §5.5). Anything holding
 * unsaved work (an editor's draft, say) registers how to save it; when the
 * window is asked to close, the app runs every one and waits for them before
 * the window goes (src-tauri/src/closing.rs). A save that fails keeps its
 * work for the next attempt, as it does at any other time.
 */

type Save = () => Promise<void>;

const saves = new Set<Save>();

/** Registers a save to run before the window closes. Returns the way to unregister it. */
export function saveBeforeLeaving(save: Save): () => void {
  saves.add(save);
  return () => saves.delete(save);
}

/** Runs every registered save and waits for all of them, failed or not. */
export async function saveEverything(): Promise<void> {
  await Promise.allSettled([...saves].map((save) => save()));
}
