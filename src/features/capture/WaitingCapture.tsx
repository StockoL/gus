/**
 * Captures kept on a device without editing authority (F9; D178 U-3), shown
 * before they join the notebook: what was kept, its photos, recordings and
 * files (opened and played as in the Inbox), and what the chef was looking at
 * when capturing it. Only the capture's own editing is offered here: its
 * words, or deleting it. Linking, evidence, recipes and anything else that
 * changes the notebook waits until the capture has joined it, on the device
 * that edits.
 */

import { useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { waitingStore } from '../../app/transfer/handover';
import { deleteCapture, linksFrom } from '../../data/captures';
import { captureView, inboxView, recordName } from '../../data/captureViews';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { ActionDialog, errorText, type Message } from '../../ui/primitives/Actions';
import { Notice } from '../../ui/primitives/Page';
import { capturedText } from '../../ui/words';
import { CaptureMediaItem, EditDialog } from './CapturePage';

/** The captures waiting on this device, newest first (null when none has ever been kept here). */
export function useWaitingCaptures() {
  return useLiveQuery(async () => {
    const store = await waitingStore(notebook);
    return store ? (await inboxView(store, 'open')).items : [];
  }, []);
}

export function WaitingCapturePage({ id, onDone }: { id: string; onDone: (m: Message, leave?: boolean) => void }) {
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const store = await waitingStore(notebook);
    const view = store ? await captureView(store, id) : null;
    if (!store || !view) return { store, view: null, about: [] };
    // What it was captured about is in the notebook (read-only here), not in the store.
    const about = await Promise.all(
      (await linksFrom(store, { kind: 'capture', id })).map(async (a) => ({ id: a.id, now: await recordName(notebook, a.to) })),
    );
    return { store, view, about };
  }, [id]);
  if (data === undefined) return null;
  const { store, view, about } = data;
  if (!store || !view) return <p>This capture is no longer waiting here: it has joined the notebook, or was deleted.</p>;
  const c = view.capture;

  return (
    <article class="flow capture-page" aria-labelledby="capture-title">
      <header class="flow capture-page__head">
        <h2 id="capture-title" class="capture-page__title">
          {view.label}
        </h2>
        <p class="capture-page__meta text-muted">Captured {capturedText(c.capturedAt)} · kept on this device</p>
      </header>
      <Notice tone="info">Kept on this device while editing is on your other device. It joins the notebook when editing returns here, or when you send it from Transfer.</Notice>

      {c.body.trim() && <div class="capture-page__words">{c.body}</div>}
      {c.description.trim() && <p class="capture-page__description">{c.description}</p>}

      {view.media.length > 0 && (
        <section class="flow" aria-labelledby="capture-media-heading">
          <h3 class="section-label" id="capture-media-heading">
            Photos, recordings and files
          </h3>
          <div class="capture-media-list">
            {view.media.map((m) => (
              <CaptureMediaItem key={m.id} media={m} db={store} />
            ))}
          </div>
          <p class="text-muted">Kept as captured. Nothing reads or changes them.</p>
        </section>
      )}

      {about.length > 0 && (
        <section class="flow" aria-labelledby="capture-links-heading">
          <h3 class="section-label" id="capture-links-heading">
            Captured about
          </h3>
          <ul class="capture-links" role="list">
            {about.map((a) => (
              <li key={a.id} class="capture-links__item">
                {a.now ? a.now.href ? <a href={a.now.href}>{a.now.name}</a> : <span>{a.now.name}</span> : <span class="text-muted">Something not in the notebook on this device</span>}
              </li>
            ))}
          </ul>
          <p class="text-muted">The link is kept as made. When the capture joins the notebook, Gus checks it against the record as it is then.</p>
        </section>
      )}

      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster capture-page__actions">
        <button type="button" class="button" onClick={() => setOpen('edit')}>
          Edit…
        </button>
        <button type="button" class="button" data-variant="ghost" onClick={() => setOpen('delete')}>
          Delete…
        </button>
      </div>

      <EditDialog open={open === 'edit'} onClose={() => setOpen(null)} view={view} onDone={onDone} db={store} />
      <ActionDialog
        id="delete-waiting-capture"
        local
        open={open === 'delete'}
        title="Delete this capture?"
        confirm="Delete"
        onClose={() => setOpen(null)}
        onConfirm={async () => {
          setError(null);
          try {
            await deleteCapture(store, c.id);
            setOpen(null);
            onDone({ text: `Deleted “${view.label}”.` }, true);
          } catch (e) {
            setError(errorText(e));
          }
        }}
      >
        <p>It goes with its {view.media.length ? 'photos, recordings and files' : 'words'}. It never reaches the notebook.</p>
      </ActionDialog>
    </article>
  );
}
