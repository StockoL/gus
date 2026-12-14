/**
 * What every Library record shares (W5.7–W5.9): archiving, restoring and
 * deleting, with the result confirmed where the chef acted (visible feedback)
 * and Undo where a deletion or a removal can be taken back.
 *
 * - Archive… opens a dialog that says what archiving this kind does (W5.7).
 * - An archived record's page says so first, with Restore.
 * - Delete… checks first: when anything still relates to the record, the
 *   dialog says what, and offers archiving instead; otherwise it deletes, and
 *   the page that follows offers Undo.
 *
 * Tap counts: archive 2, restore 1, delete 2 (+1 for Undo).
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { notebook } from '../../app/notebook';
import { setArchived, type SimplyArchived } from '../../data/archive';
import { deleteRecord, deletionBlockers, undoDelete, type DeletableKind, type Deleted } from '../../data/deletion';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';
import { formatDate } from './words';

/**
 * A section of a record that can be changed in place (W7b): its heading, with Edit beside it.
 * Read, the section shows what's there and nothing else; Edit shows each item's Change and the
 * section's Add, and Done puts them away. Local to the section: no mode for the page or the app,
 * and it ends when another record is opened. Tap counts: change an item = 1 + 1 + changes + 1.
 */
export function useSectionEditing(recordId: string): [boolean, (editing: boolean) => void] {
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [recordId]);
  return [editing, setEditing];
}

export function SectionHead({ id, title, what, editing, onEditing }: { id: string; title: string; what: string; editing?: boolean; onEditing?: (editing: boolean) => void }) {
  return (
    <div class="section-head">
      <h3 id={id} class="section-label">
        {title}
      </h3>
      {onEditing && (
        <button type="button" class="button section-head__edit" data-variant="ghost" onClick={() => onEditing(!editing)}>
          {editing ? 'Done' : 'Edit'}
          <span class="visually-hidden"> {what}</span>
        </button>
      )}
    </div>
  );
}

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
export function ActionDialog(props: { open: boolean; title: string; confirm: string | null; onClose: () => void; onConfirm: () => Promise<void>; disabled?: boolean; children: ComponentChildren; id: string; actions?: ComponentChildren }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (props.open) setError(null);
  }, [props.open]);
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

/** First on an archived record's page: it is archived, still resolvable where named, and can be restored. */
export function ArchivedNotice({ what, archivedAt, onRestore, children }: { what: string; archivedAt: string; onRestore: () => Promise<void>; children?: ComponentChildren }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Notice tone="info">
      <strong>Archived {formatDate(archivedAt)}.</strong> This {what} is kept, and everything that names it still shows it, but it isn’t offered for anything new. {children}{' '}
      <button
        type="button"
        class="button"
        onClick={async () => {
          try {
            await onRestore();
          } catch (e) {
            setError(errorText(e));
          }
        }}
      >
        Restore
      </button>
      {error && <span class="recipe-line__note"> {error}</span>}
    </Notice>
  );
}

const ARCHIVE_TEXT: Record<SimplyArchived, { what: string; says: string }> = {
  ingredients: { what: 'ingredient', says: 'Recipes and dishes that use it keep it, marked archived. It won’t be offered when you add an ingredient, and adding one with its name will ask you to restore it.' },
  products: { what: 'product', says: 'Lines that name it keep it, marked archived. It won’t be offered for new lines, and it is never picked automatically for a line that doesn’t name it.' },
  suppliers: { what: 'supplier', says: 'Products keep it, marked archived. It won’t be offered for other products.' },
  dishes: { what: 'dish', says: 'Menus it is on keep it, marked archived. It won’t be offered when you add a dish to a menu.' },
  menus: { what: 'menu', says: 'Its dishes stay on it, in their courses and order.' },
};

/** Archive… for an ingredient, product, supplier, dish or menu: one field change, nothing else decided. */
export function ArchiveDialog(props: { open: boolean; onClose: () => void; kind: SimplyArchived; id: string; name: string; onDone: (m: Message) => void }) {
  const text = ARCHIVE_TEXT[props.kind];
  return (
    <ActionDialog
      id="archive"
      open={props.open}
      onClose={props.onClose}
      title={`Archive ${props.name}?`}
      confirm="Archive"
      onConfirm={async () => {
        await setArchived(notebook, props.kind, props.id, true);
        props.onClose();
        props.onDone({ text: `${props.name} archived.`, undo: () => setArchived(notebook, props.kind, props.id, false) });
      }}
    >
      <p>{text.says}</p>
      <p>You can restore it at any time. Archived records are listed in the Library under Show archived.</p>
    </ActionDialog>
  );
}

/** Restores a simply archived record, with Undo. */
export async function restoreSimple(kind: SimplyArchived, id: string, name: string, done: (m: Message) => void): Promise<void> {
  await setArchived(notebook, kind, id, false);
  done({ text: `${name} restored.`, undo: () => setArchived(notebook, kind, id, true) });
}

/**
 * Delete…: offered for every record, refused (with the reasons, and archiving
 * suggested instead) unless nothing at all relates to it (W5.8).
 */
export function DeleteDialog(props: { open: boolean; onClose: () => void; kind: DeletableKind; id: string; name: string; after: string; onDeleted: (m: Message) => void; onArchiveInstead?: () => void }) {
  const location = useLocation();
  const [blockers, setBlockers] = useState<string[] | null>(null);
  useEffect(() => {
    if (!props.open) return;
    setBlockers(null);
    deletionBlockers(notebook, props.kind, props.id).then(setBlockers, (e) => setBlockers([errorText(e)]));
  }, [props.open, props.id]);
  const can = blockers !== null && blockers.length === 0;
  const refused = blockers !== null && !can;
  // Refused (W7b): what can be done leads (archiving), not a Delete that can't be pressed.
  return (
    <ActionDialog
      id="delete"
      open={props.open}
      onClose={props.onClose}
      title={refused ? `${props.name} is still in use` : `Delete ${props.name}?`}
      confirm={refused ? null : 'Delete'}
      disabled={!can}
      actions={
        refused && props.onArchiveInstead ? (
          <button
            type="button"
            class="button"
            data-variant="primary"
            onClick={() => {
              props.onClose();
              props.onArchiveInstead!();
            }}
          >
            Archive instead…
          </button>
        ) : undefined
      }
      onConfirm={async () => {
        const deleted: Deleted = await deleteRecord(notebook, props.kind, props.id);
        props.onClose();
        props.onDeleted({ text: `${props.name} deleted.`, undo: () => undoDelete(notebook, deleted) });
        location.route(props.after);
      }}
    >
      {blockers === null ? (
        <p>Checking what relates to it…</p>
      ) : can ? (
        <p>Nothing relates to it, so it can be deleted. You can undo straight afterwards.</p>
      ) : (
        <>
          <p>It can’t be deleted while anything relates to it:</p>
          <ul>
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <p>{props.onArchiveInstead ? 'Archive it instead: it’s kept, nothing that uses it changes, and it stops being offered for new work.' : 'It’s archived already, so it’s kept and no longer offered.'}</p>
        </>
      )}
    </ActionDialog>
  );
}

/** Where the message about a deletion lands: the Library list, after the page has gone. */
let pending: Message | null = null;
export function leaveMessage(m: Message): void {
  pending = m;
}
export function takeMessage(): Message | null {
  const m = pending;
  pending = null;
  return m;
}
