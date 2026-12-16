/**
 * Capture: the central action (D104, GUS §36), from every screen. Words,
 * photos and files together; nothing to classify, title or attribute first.
 * The record the chef was on is offered as what it's about, and can be
 * removed. Keep returns them to where they were, with a confirmation that
 * says where it went (Inbox · View) and Undo.
 *
 * Nothing written is lost by closing: what's being written is kept on this
 * device as it's typed (app/capture/pending.ts) and is there next time, until
 * it's kept or discarded. Discarding asks first.
 *
 * Photos, files and recordings belong to the capture they were added to: Keep
 * ends a recording that's still going, and waits for anything still being
 * stored, before it keeps the whole; Discard drops them, however far they've got.
 *
 * Common path: Capture (1) → type → Keep (1): 2 taps.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Recording } from '../../app/capture/recording';
import { clearPending, contextOf, EMPTY_PENDING, isBlank, readPending, writePending, type PendingCapture } from '../../app/capture/pending';
import { saveBeforeLeaving } from '../../app/leaving';
import { notebook } from '../../app/notebook';
import { captureTarget } from '../../app/transfer/handover';
import { createCapture, deleteCapture } from '../../data/captures';
import { recordName } from '../../data/captureViews';
import { addChosenFile, addMedia, getBlob } from '../../data/mediaStore';
import { tombstone } from '../../data/records';
import { captureLabel, countMedia } from '../../domain/capture/capture';
import { chooseFile } from '../../platform/files';
import { readStored } from '../../platform/storage';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { errorText } from '../../ui/primitives/Actions';
import { MediaItem } from '../../ui/primitives/MediaItem';
import { Notice } from '../../ui/primitives/Page';
import { lengthText, mediaName } from '../../ui/words';
import { canRecord, microphone, Recorder, recorderFor, unkeptText } from './Recorder';

/** A camera is offered where the screen is touched (the tablet, a phone); on the desk, photos are added as files. */
const touchScreen = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export interface Kept {
  id: string;
  label: string;
  /** Kept in the capture store, waiting for editing authority to return here (F9; D178 U-3). */
  waiting?: boolean;
}

const KIND_WORD: Record<string, string> = {
  preparation: 'preparation',
  dish: 'dish',
  ingredient: 'ingredient',
  menu: 'menu',
  supplier: 'supplier',
  capture: 'capture',
};

/** What a media record is called in a list: its file name, or what it is. */
export { mediaName };

export function CaptureDialog({ open, path, onClose, onKept }: { open: boolean; path: string; onClose: () => void; onKept: (kept: Kept) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<PendingCapture>(EMPTY_PENDING);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [recordingProblem, setRecordingProblem] = useState<string | null>(null);
  const [, redraw] = useState(0);
  // The latest of what's being written, for work that ends after the render that began it.
  const latest = useRef<PendingCapture>(EMPTY_PENDING);
  const show = (next: PendingCapture) => {
    latest.current = next;
    setPending(next);
  };
  // Files still being stored, which Keep waits for; and which capture they're for (Discard moves on to the next).
  const adding = useRef(new Set<Promise<void>>());
  const turn = useRef(0);
  const keeping = useRef(false);
  // One recording at a time, held here because this outlives the dialog's contents. It reads refs, never one render's values.
  const recordingRef = useRef<Recording<MediaStream> | null>(null);
  recordingRef.current ??= new Recording<MediaStream>({
    microphone,
    recorder: recorderFor,
    store: async (blob, capturedAt) => addMedia(await target(), blob, { origin: 'recording', capturedAt, filename: null }),
    stored: (id, ms) => change((p) => ({ ...p, mediaRecordIds: [...p.mediaRecordIds, id], lengths: { ...p.lengths, [id]: ms } })),
    drop: (id) => drop(id),
    changed: () => redraw((n) => n + 1),
  });
  const recording = recordingRef.current;

  // Opening: what was being written comes back; otherwise a new one about the record on screen.
  // A layout effect, not a deferred one: the starting state is in place before the dialog can take
  // a keystroke, so nothing typed straight after opening is overwritten by it (found by F3's journeys).
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const kept = readPending();
      // While a keep or a recording is still finishing, what's here is the latest.
      if (!keeping.current && !recording.outstanding) show(kept && !isBlank(kept) ? kept : { ...EMPTY_PENDING, context: contextOf(path) });
      setError(null);
      setDiscarding(false);
      dialog.showModal();
    }
    if (!open) {
      if (dialog.open) dialog.close();
      // Closing stops a recording and keeps it with what's being written, for next time.
      void recording.finish().then(
        () => setRecordingProblem(null),
        (e: unknown) => setRecordingProblem(unkeptText(e)),
      );
    }
  }, [open]);
  // The window closing waits for a recording to be stored, like any other unsaved work.
  useEffect(() => saveBeforeLeaving(() => recording.finish()), []);

  // Changes apply to the latest state, never to what this render saw: typing straight after the
  // dialog opens must not be lost to the opening state still being applied.
  const change = (fn: (current: PendingCapture) => PendingCapture) => {
    const next = fn(latest.current);
    writePending(next);
    show(next);
  };

  const about = useLiveQuery(async () => (pending.context ? recordName(notebook, pending.context) : null), [pending.context?.kind, pending.context?.id]);
  // Where this capture goes: the notebook, or, on a device without editing authority, the capture store (F9; D178 U-3).
  const target = () => captureTarget(notebook);
  const media = useLiveQuery(async () => {
    const rows = pending.mediaRecordIds.length ? await (await target()).mediaRecords.bulkGet(pending.mediaRecordIds) : [];
    return rows.flatMap((m) => (m && !m.deletedAt ? [{ id: m.id, type: m.type, filename: m.filename ?? null }] : []));
  }, [pending.mediaRecordIds.join(',')]);
  const shown = media ?? [];

  // Never part of a capture: its record goes (a tombstone); the bytes go when nothing refers to them.
  const drop = async (id: string) => {
    await tombstone(await target(), 'mediaRecords', id).catch(() => undefined);
  };

  const loadMedia = async (id: string) => {
    const db = await target();
    const row = await db.mediaRecords.get(id);
    return row ? getBlob(db, row.blobHash) : undefined;
  };

  /** Stores one file for the capture being written now; if that capture is discarded meanwhile, the file goes too. */
  const add = (store: () => Promise<string>, problem: string) => {
    const mine = turn.current;
    const work: Promise<void> = (async () => {
      try {
        const id = await store();
        if (mine === turn.current) change((p) => ({ ...p, mediaRecordIds: [...p.mediaRecordIds, id] }));
        else await drop(id);
      } catch (e) {
        if (mine === turn.current) setError(`${problem}: ${errorText(e)}`);
      }
    })().finally(() => adding.current.delete(work));
    adding.current.add(work);
  };

  const addFile = async () => {
    setError(null);
    try {
      const chosen = await chooseFile('addFile');
      if (chosen) add(async () => addChosenFile(await target(), chosen, { origin: 'file' }), 'That file couldn’t be added');
    } catch (e) {
      setError(`That file couldn’t be added: ${errorText(e)}`);
    }
  };

  const removeFile = async (id: string) => {
    change((p) => ({ ...p, mediaRecordIds: p.mediaRecordIds.filter((m) => m !== id) }));
    await drop(id);
  };

  const keep = async () => {
    // Once at a time, whatever asks (the button, Ctrl+Enter, twice in a row).
    if (keeping.current) return;
    keeping.current = true;
    setBusy(true);
    setError(null);
    setRecordingProblem(null);
    try {
      // What belongs to this capture is stored first. If its recording can't be, nothing is kept yet.
      try {
        await recording.finish();
      } catch (e) {
        setRecordingProblem(unkeptText(e));
        return;
      }
      const due = latest.current.mediaRecordIds.length + adding.current.size;
      await Promise.all([...adding.current]);
      const { lengths: _, ...whole } = latest.current;
      if (whole.mediaRecordIds.length < due) return; // a file couldn't be added: it says so, and Keep can be pressed again
      const into = await target();
      const types = (await into.mediaRecords.bulkGet(whole.mediaRecordIds)).flatMap((m) => (m ? [m.type] : []));
      const id = await createCapture(into, { ...whole, kitchenId: readStored<string | null>('kitchen', null) });
      const label = captureLabel(whole, types);
      clearPending();
      show(EMPTY_PENDING);
      onKept({ id, label, waiting: into !== notebook });
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      keeping.current = false;
      setBusy(false);
    }
  };

  const discard = async () => {
    const { mediaRecordIds } = latest.current;
    // Nothing still being recorded or stored for this capture may reach the next one.
    turn.current += 1;
    recording.cancel();
    setRecordingProblem(null);
    clearPending();
    show(EMPTY_PENDING);
    onClose();
    for (const id of mediaRecordIds) await drop(id);
  };

  const blank = isBlank(pending) && !recording.outstanding;
  const counts = countMedia(shown.map((m) => m.type));

  return (
    <dialog
      ref={ref}
      class="modal editor-dialog capture-dialog"
      aria-labelledby="capture-heading"
      // The browser sends "close" a moment after the dialog shuts. If Capture was opened again in
      // that moment (Keep, then Capture straight away), that late event must not shut the new one.
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      onKeyDown={(e) => {
        // Ctrl+Enter keeps it from anywhere in the dialog (the words box takes plain Enter as a new line).
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !blank && !busy) {
          e.preventDefault();
          void keep();
        }
      }}
    >
      {open && (
        <div class="flow">
          <h2 id="capture-heading">Capture</h2>
          <label for="capture-body">
            What do you want to keep?
            <textarea
              id="capture-body"
              class="textarea capture-dialog__words"
              rows={5}
              value={pending.body}
              autofocus
              readOnly={busy}
              onInput={(e) => {
                const body = (e.currentTarget as HTMLTextAreaElement).value;
                change((p) => ({ ...p, body }));
              }}
            />
          </label>
          <p class="text-muted capture-dialog__hint">Type, or dictate with your keyboard’s microphone. Nothing needs sorting now.</p>

          {shown.length > 0 && (
            <ul class="capture-files" role="list" aria-label="Photos and files">
              {shown.map((m) => (
                <li key={m.id} class="capture-files__item">
                  <div class="capture-files__media">
                    <MediaItem id={m.id} name={mediaName(m)} type={m.type} about={pending.lengths?.[m.id] === undefined ? '' : lengthText(pending.lengths[m.id]!)} load={() => loadMedia(m.id)} />
                  </div>
                  <button type="button" class="button" data-variant="ghost" disabled={busy} aria-label={`Remove ${mediaName(m)}`} onClick={() => void removeFile(m.id)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div class="cluster">
            {touchScreen() && (
              <label class="button capture-dialog__camera">
                Take a photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  class="visually-hidden"
                  onChange={(e) => {
                    const input = e.currentTarget as HTMLInputElement;
                    const file = input.files?.[0];
                    input.value = '';
                    const capturedAt = new Date().toISOString();
                    // Its bytes come through the page, in bounded pieces (D163).
                    if (file) add(async () => addMedia(await target(), file, { origin: 'camera', capturedAt, filename: null }), 'The photo couldn’t be kept');
                  }}
                />
              </label>
            )}
            <button type="button" class="button" disabled={busy} onClick={() => void addFile()}>
              Add photo or file…
            </button>
          </div>
          {canRecord() && <Recorder recording={recording} busy={busy} problem={recordingProblem} onProblem={setRecordingProblem} />}
          {shown.length > 0 && (
            <label for="capture-description">
              {counts.photos + counts.recordings + counts.files === 1 ? 'What’s in it?' : 'What’s in them?'} <span class="text-muted">(optional)</span>
              <input id="capture-description" class="input" readOnly={busy} value={pending.description} onInput={(e) => {
                const description = (e.currentTarget as HTMLInputElement).value;
                change((p) => ({ ...p, description }));
              }} />
            </label>
          )}
          <label for="capture-title">
            <span>
              Title <span class="text-muted">(optional)</span>
            </span>
            <input id="capture-title" class="input" readOnly={busy} value={pending.title} onInput={(e) => {
              const title = (e.currentTarget as HTMLInputElement).value;
              change((p) => ({ ...p, title }));
            }} />
          </label>

          {pending.context && about && (
            <p class="capture-dialog__about">
              <span>
                About the {KIND_WORD[pending.context.kind]} <strong>{about.name}</strong>
              </span>{' '}
              <button type="button" class="button" data-variant="ghost" onClick={() => change((p) => ({ ...p, context: null }))}>
                Not about this
              </button>
            </p>
          )}

          {error && <Notice tone="warning">{error}</Notice>}
          {discarding ? (
            <Notice tone="warning">
              Discard what you’ve written{recording.outstanding ? ', the recording' : ''}{pending.mediaRecordIds.length ? ' and the files you added' : ''}?{' '}
              <span class="cluster">
                <button type="button" class="button" onClick={() => setDiscarding(false)}>
                  Keep writing
                </button>
                <button type="button" class="button" data-variant="danger" onClick={() => void discard()}>
                  Discard
                </button>
              </span>
            </Notice>
          ) : (
            <div class="cluster">
              <button type="button" class="button" onClick={onClose}>
                Close
              </button>
              {!blank && (
                <button type="button" class="button" data-variant="ghost" disabled={busy} onClick={() => setDiscarding(true)}>
                  Discard…
                </button>
              )}
              <button type="button" class="button" data-variant="primary" disabled={blank || busy} onClick={() => void keep()}>
                {busy ? 'Keeping…' : 'Keep'}
              </button>
            </div>
          )}
          {!blank && !discarding && <p class="text-muted capture-dialog__hint">Closing keeps what you’ve written here for next time.</p>}
          <p class="capture-dialog__inbox">
            <a href="/inbox" onClick={onClose}>
              Inbox
            </a>
          </p>
        </div>
      )}
    </dialog>
  );
}

/**
 * Where a capture went, after Keep: shown over the screen the chef is back
 * on, with View and Undo, and gone after a while or when they move on.
 */
export function KeptNotice({ kept, onDone }: { kept: Kept | null; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    if (!kept) return;
    const t = setTimeout(onDone, 10_000);
    return () => clearTimeout(t);
  }, [kept?.id]);
  if (!kept) return null;
  return (
    <div class="capture-kept" role="status">
      <span class="capture-kept__text">
        {error ?? (kept.waiting ? <>Kept on this device: “{kept.label}”. It joins the notebook when editing returns here.</> : <>Kept in the Inbox: “{kept.label}”.</>)}
      </span>
      <span class="cluster capture-kept__actions">
        <a class="button" href={kept.waiting ? `/inbox/waiting/${kept.id}` : `/inbox/${kept.id}`} onClick={onDone}>
          View
        </a>
        <button
          type="button"
          class="button"
          data-variant="ghost"
          onClick={async () => {
            try {
              await deleteCapture(await captureTarget(notebook), kept.id);
              onDone();
            } catch (e) {
              setError(`Undo didn’t work: ${errorText(e)}`);
            }
          }}
        >
          Undo
        </button>
      </span>
    </div>
  );
}
