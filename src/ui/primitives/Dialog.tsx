/**
 * Dialogs (D125: floating). A native <dialog>: Escape closes it and focus
 * returns to what opened it. Closing never loses work: editors save their
 * drafts independently, and a dialog holds nothing that isn't recoverable.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/** A native dialog: Escape closes it; nothing written is ever lost by closing. */
export function Dialog(props: { open: boolean; onClose: () => void; labelledBy: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);
  return (
    // "close" arrives a moment after the dialog shuts: if it was opened again meanwhile, that late event is ignored.
    <dialog ref={ref} class="modal editor-dialog" aria-labelledby={props.labelledBy} onClose={() => !ref.current?.open && props.onClose()}>
      {props.open && <div class="flow">{props.children}</div>}
    </dialog>
  );
}

export function ConfirmDialog(props: { open: boolean; title: string; confirm: string; onClose: () => void; onConfirm: () => Promise<void>; children: ComponentChildren }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy="confirm-title">
      <h2 id="confirm-title">{props.title}</h2>
      {props.children}
      <div class="cluster">
        <button type="button" class="button" onClick={props.onClose} autofocus>
          Keep it
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await props.onConfirm();
            } finally {
              setBusy(false);
            }
          }}
        >
          {props.confirm}
        </button>
      </div>
    </Dialog>
  );
}
