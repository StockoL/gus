/**
 * Acting on a record, the same way everywhere (moved from the Library for
 * capture, F3): a confirmation with Undo where the chef acted, and a dialog
 * with one deliberate action that shows its own errors.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Dialog } from './Dialog';
import { Notice } from './Page';
import { READ_ONLY_TEXT, useReadOnly } from '../readOnly';

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export interface Message {
  text: string;
  undo?: () => Promise<void>;
}

/** A confirmation where the chef acted, with Undo when it can be undone. */
export function MessageNotice({ message, onDone }: { message: Message | null; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [message]);
  if (!message) return null;
  return (
    <Notice tone={error ? 'warning' : 'success'}>
      {error ?? message.text}{' '}
      {message.undo && !error && (
        <button
          type="button"
          class="button"
          data-variant="ghost"
          onClick={async () => {
            try {
              await message.undo!();
              onDone();
            } catch (e) {
              setError(`Undo didn’t work: ${errorText(e)}`);
            }
          }}
        >
          Undo
        </button>
      )}
    </Notice>
  );
}

/** A dialog with one deliberate action; what it says is the children. Errors are shown in it. */
/** A dialog that asks before an action. With no `confirm`, it only informs: its one way out is Close, and `actions` (an alternative) leads. */
/**
 * `local`: the dialog changes nothing in the notebook (working quantities, a
 * capture waiting on this device), so it works on a read-only device. Any
 * other dialog with an action is refused there before anything is composed.
 */
export function ActionDialog(props: { open: boolean; title: string; confirm: string | null; onClose: () => void; onConfirm: () => Promise<void>; disabled?: boolean; children: ComponentChildren; id: string; actions?: ComponentChildren; local?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readOnly = useReadOnly();
  useEffect(() => {
    if (props.open) setError(null);
  }, [props.open]);
  if (readOnly && !props.local && props.confirm !== null)
    return (
      <Dialog open={props.open} onClose={props.onClose} labelledBy={`${props.id}-title`}>
        <h2 id={`${props.id}-title`}>{props.title}</h2>
        <Notice tone="warning">{READ_ONLY_TEXT}</Notice>
        <div class="cluster">
          <button type="button" class="button" onClick={props.onClose}>
            Close
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={`${props.id}-title`}>
      <h2 id={`${props.id}-title`}>{props.title}</h2>
      {props.children}
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={props.onClose}>
          {props.confirm === null ? 'Close' : 'Cancel'}
        </button>
        {props.actions}
        {props.confirm !== null && (
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={busy || props.disabled}
          onClick={async () => {
            setBusy(true);
            try {
              await props.onConfirm();
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {props.confirm}
        </button>
        )}
      </div>
    </Dialog>
  );
}
