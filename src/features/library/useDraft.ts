/**
 * The editor's hold on a formulation's draft (S2; GUS §45, §94). The content
 * being edited lives here; it's written to the draft (never adopted):
 * - shortly after each change (a pause of 400 ms);
 * - at once when the page is hidden or left (switching app, locking the phone,
 *   closing the window, which waits for it) and when the editor is left in the app;
 * - one save at a time, in order, so a slow save never overtakes a later one.
 * The draft is created on the first change: opening the editor to look writes
 * nothing. The status is one of the states the chef can tell apart (§94):
 * unchanged (nothing to save), saving, saved (a draft, not adopted), failed
 * (kept on screen, not saved), gone (adopted or discarded elsewhere), and
 * elsewhere: another window replaced the draft, so this window's work is kept
 * beside it as its own version (D133), durably, and keeps being saved there.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { saveBeforeLeaving } from '../../app/leaving';
import { notebook } from '../../app/notebook';
import { beginDraft, DraftError, saveDraft, type SaveGuard } from '../../data/drafts';
import type { FormulationContent, RevisionYield } from '../../domain/culinary/types';

export type SaveStatus = 'unchanged' | 'saving' | 'saved' | 'failed' | 'gone' | 'elsewhere';

export interface Working {
  content: FormulationContent;
  yield: RevisionYield | null;
}

export function useDraft(formulationId: string, initial: Working, options: { baseRevisionId: string | null; hasDraft: boolean; contentVersion: number }) {
  const [working, setWorking] = useState<Working>(initial);
  const [status, setStatus] = useState<SaveStatus>(options.hasDraft ? 'saved' : 'unchanged');
  const [error, setError] = useState<string | null>(null);
  /** The newest content, for changes made between renders (several quick edits). */
  const latest = useRef<Working>(initial);
  const hasDraft = useRef(options.hasDraft);
  const base = useRef(options.baseRevisionId);
  const pending = useRef<Working | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number | undefined>(undefined);
  // This window (D133): its own id, when it opened, the content version it holds, where its work goes.
  const window_ = useRef({ sessionId: crypto.randomUUID(), openedAt: new Date().toISOString() });
  const guard = useRef<SaveGuard>({ sessionId: window_.current.sessionId, expectedVersion: options.contentVersion, mode: 'draft' });

  const flush = (): Promise<void> => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return chain.current;
    pending.current = null;
    chain.current = chain.current.then(async () => {
      try {
        if (!hasDraft.current) {
          const begun = await beginDraft(notebook, formulationId, base.current, next.content, next.yield, window_.current);
          hasDraft.current = true;
          if (begun.created) guard.current.expectedVersion = begun.draft.contentVersion ?? 0;
          else guard.current.mode = 'alternative';
        } else {
          const result = await saveDraft(notebook, formulationId, next, guard.current);
          if (result.kept === 'draft') guard.current.expectedVersion = result.version;
          else guard.current.mode = 'alternative';
        }
        setError(null);
        if (!pending.current) setStatus(guard.current.mode === 'alternative' ? 'elsewhere' : 'saved');
      } catch (e) {
        // Keep the unsaved content so the next attempt has it.
        pending.current ??= next;
        if (e instanceof DraftError && e.reason === 'no-draft') setStatus('gone');
        else {
          setStatus('failed');
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    });
    return chain.current;
  };

  /** A change: shown at once, saved after a pause. */
  const update = (next: Working) => {
    latest.current = next;
    pending.current = next;
    setWorking(next);
    setStatus('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  };

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    const leaving = () => void flush();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leaving);
    // Closing the window waits for this (app/leaving.ts).
    const unregister = saveBeforeLeaving(flush);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leaving);
      unregister();
      void flush();
    };
  }, [formulationId]);

  /** After an explicit discard, undo or adoption: the editor starts over from `next`. */
  const reset = (next: Working, draft: { exists: boolean; baseRevisionId: string | null; contentVersion?: number }) => {
    window.clearTimeout(timer.current);
    pending.current = null;
    latest.current = next;
    hasDraft.current = draft.exists;
    base.current = draft.baseRevisionId;
    guard.current = { ...guard.current, expectedVersion: draft.contentVersion ?? 0, mode: 'draft' };
    // Restarting after adoption or discard counts as a new opening (a stale-window check, D133).
    if (!draft.exists) window_.current = { ...window_.current, openedAt: new Date().toISOString() };
    setWorking(next);
    setStatus(draft.exists ? 'saved' : 'unchanged');
    setError(null);
  };

  /** The draft went (adopted or discarded elsewhere): keep what's on screen as a new draft on `baseRevisionId`. */
  const restart = (baseRevisionId: string | null) => {
    hasDraft.current = false;
    base.current = baseRevisionId;
    window_.current = { ...window_.current, openedAt: new Date().toISOString() };
    guard.current = { ...guard.current, mode: 'draft' };
    pending.current = latest.current;
    setStatus('saving');
    void flush();
  };

  /** Throws away what hasn't been saved yet (only before an explicit discard). */
  const forget = () => {
    window.clearTimeout(timer.current);
    pending.current = null;
  };

  return { working, latest, status, error, update, flush, reset, restart, forget, retry: () => void flush(), sessionId: window_.current.sessionId, mode: () => guard.current.mode };
}
