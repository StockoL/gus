/**
 * Uncertainty and disagreeing evidence (F3-C; GUS §43–44, D176), shown and
 * recorded the same way on a capture's page and on a recipe. Presentation
 * only: the feature passes in what to show and what each action does.
 *
 * Nothing here is a task: no counts, no badges, no reminders. Disagreeing
 * evidence is shown together, in the order it was captured, with neither
 * piece marked as the right one; a resolution is the chef's own record.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { DisagreeingPiece, ResolutionKind, UncertaintyKind, UncertaintyView } from '../../domain/capture/types';
import { isRestricted } from '../../domain/restriction/restriction';
import { ActionDialog, errorText, type Message } from '../primitives/Actions';
import { Notice } from '../primitives/Page';
import { evidenceNowText, formatDate, OUTCOME_TEXT, RESOLUTION_CHOICES, RESOLUTION_TEXT, RESTRICTION_TEXT, UNCERTAINTY_CHOICES, UNCERTAINTY_TEXT } from '../words';

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A piece of evidence, in words: version, line or step, part, outcome and how it compares now. */
function pieceDetail(p: DisagreeingPiece): string {
  return [
    p.capturedAt ? formatDate(p.capturedAt) : 'date not known',
    p.revisionNumber !== null ? `version ${p.revisionNumber}` : null,
    p.element ? `“${p.element}”` : null,
    p.part,
    p.outcome ? OUTCOME_TEXT[p.outcome] : null,
    p.now && p.now.state !== 'current' ? `kept against ${evidenceNowText(p.now)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface UncertaintyActions {
  /** Resolves it as shown (`u.dot`): refused if it changed since. */
  resolve: (u: UncertaintyView, resolution: { kind: ResolutionKind; note: string }) => Promise<void>;
  reopen: (u: UncertaintyView) => Promise<void>;
  /** Deletes it; the message carries Undo. */
  remove: (u: UncertaintyView) => Promise<Message>;
}

/**
 * The uncertainties and disagreements for a record. `showAbout` names what
 * each is about (on a capture's page, a disagreement is about a recipe).
 */
export function UncertaintyList({
  items,
  id,
  actions,
  onDone,
  showAbout = false,
}: {
  items: UncertaintyView[];
  id: string;
  actions: UncertaintyActions;
  onDone: (m: Message) => void;
  showAbout?: boolean;
}) {
  const [resolving, setResolving] = useState<UncertaintyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  if (!items.length) return null;
  return (
    <section class="flow uncertainties" aria-labelledby={`uncertain-${id}`}>
      <h3 class="section-label" id={`uncertain-${id}`}>
        Uncertain
      </h3>
      {error && <Notice tone="warning">{error}</Notice>}
      <ul class="uncertainties__list" role="list">
        {items.map((u) => {
          const name = UNCERTAINTY_TEXT[u.kind];
          return (
            <li key={u.id} class="flow uncertainties__item" data-status={u.status}>
              <p class="uncertainties__what">
                <strong>{name}</strong>
                <span class="text-muted"> · {u.status === 'open' ? 'not settled' : `settled ${formatDate(u.resolution!.at)}`}</span>
                {isRestricted(u.restriction) && <span class="text-muted"> · {RESTRICTION_TEXT[u.restriction]}</span>}
              </p>
              {showAbout && u.about.kind !== 'capture' && (
                <p class="text-muted">
                  About {u.about.href ? <a href={u.about.href}>{u.about.name}</a> : u.about.name}
                </p>
              )}
              {u.revisionNumber !== null && (
                <p class="text-muted">
                  Version {u.revisionNumber}
                  {u.element ? ` · “${u.element}”` : ''}
                  {u.now ? ` · ${evidenceNowText(u.now)}` : ''}
                </p>
              )}
              {u.note && <p class="uncertainties__note">{u.note}</p>}
              {u.pieces.length > 0 && (
                <ul class="record-list uncertainties__pieces" role="list" aria-label={`Evidence that disagrees: ${u.pieces.length} pieces`}>
                  {u.pieces.map((p) => (
                    <li key={p.associationId}>
                      {p.captureId ? (
                        <a class="record-row" href={`/inbox/${p.captureId}`}>
                          <span class="record-row__name">{p.label}</span>
                          <span class="record-row__detail">{pieceDetail(p)}</span>
                        </a>
                      ) : (
                        <span class="record-row">
                          <span class="record-row__name">{p.label}</span>
                          <span class="record-row__detail">Deleted since. The disagreement is kept.</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {u.resolution && (
                <p class="uncertainties__resolution">
                  {RESOLUTION_TEXT[u.resolution.kind]}.{u.resolution.note ? ` ${sentence(u.resolution.note)}` : ''}
                </p>
              )}
              {u.earlierResolutions.length > 0 && (
                <p class="text-muted">
                  Settled before, then reopened:{' '}
                  {u.earlierResolutions.map((r, i) => `${i ? '; ' : ''}${RESOLUTION_TEXT[r.kind]}${r.note ? ` (${r.note})` : ''}, ${formatDate(r.at)}`).join('')}
                </p>
              )}
              <div class="cluster">
                {u.status === 'open' ? (
                  <button type="button" class="button" onClick={() => setResolving(u)}>
                    Resolve…<span class="visually-hidden"> {name}</span>
                  </button>
                ) : (
                  <button type="button" class="button" onClick={() => void act(async () => {
                    await actions.reopen(u);
                    onDone({ text: 'Reopened. The earlier resolution is kept.' });
                  })}>
                    Reopen<span class="visually-hidden"> {name}</span>
                  </button>
                )}
                <button type="button" class="button" data-variant="ghost" onClick={() => void act(async () => onDone(await actions.remove(u)))}>
                  Delete<span class="visually-hidden"> {name}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <ResolveDialog
        item={resolving}
        onClose={() => setResolving(null)}
        onResolve={async (r) => {
          await actions.resolve(resolving!, r);
          onDone({ text: `Settled: ${RESOLUTION_TEXT[r.kind].toLowerCase()}. The evidence is kept as it was.` });
          setResolving(null);
        }}
      />
    </section>
  );
}

function ResolveDialog({ item, onClose, onResolve }: { item: UncertaintyView | null; onClose: () => void; onResolve: (r: { kind: ResolutionKind; note: string }) => Promise<void> }) {
  const [kind, setKind] = useState<ResolutionKind | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (item) {
      setKind(null);
      setNote('');
    }
  }, [item]);
  const needsNote = kind === 'context' && !note.trim();
  return (
    <ActionDialog id="resolve-uncertainty" open={item !== null} title="How was it settled?" confirm="Save" disabled={!kind || needsNote} onClose={onClose} onConfirm={() => onResolve({ kind: kind!, note })}>
      {item && <p>{UNCERTAINTY_TEXT[item.kind]}.{item.pieces.length ? ' The evidence stays as it is, whichever you choose.' : ''}</p>}
      <fieldset class="flow">
        <legend class="visually-hidden">Resolution</legend>
        {RESOLUTION_CHOICES.map((c) => (
          <label key={c.value} class="choice">
            <input type="radio" name="resolve-uncertainty" checked={kind === c.value} onChange={() => setKind(c.value)} />
            <span>
              {c.label}
              <span class="choice__hint">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label for="resolve-uncertainty-note">
        {kind === 'context' ? 'When each one holds' : 'Note'} {kind !== 'context' && <span class="text-muted">(optional)</span>}
        <textarea id="resolve-uncertainty-note" class="textarea" rows={3} value={note} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
      </label>
    </ActionDialog>
  );
}

/** A line or step a recipe's uncertainty can be about. */
export interface ElementChoice {
  id: string;
  text: string;
}

/**
 * Records an uncertainty by hand. On a recipe, `elements` are the current
 * version's lines and steps, and `kinds` leaves out what the recipe already
 * shows on its own (a line with no amount, a yield not recorded).
 */
export function RecordUncertaintyDialog({
  open,
  onClose,
  onRecord,
  elements,
  kinds = UNCERTAINTY_CHOICES.map((c) => c.value),
  intro,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onRecord: (r: { kind: UncertaintyKind; note: string; elementId: string | null }) => Promise<void>;
  elements?: { revisionNumber: number; elements: ElementChoice[] } | null;
  kinds?: UncertaintyKind[];
  intro: string;
  /** Shown before the choices: a recipe's choice of formulation, for example. */
  children?: ComponentChildren;
}) {
  const [kind, setKind] = useState<UncertaintyKind | null>(null);
  const [note, setNote] = useState('');
  const [elementId, setElementId] = useState('');
  useEffect(() => {
    if (open) {
      setKind(null);
      setNote('');
      setElementId('');
    }
  }, [open]);
  // A line or step of another formulation (chosen before) is never carried over.
  const element = elements?.elements.some((e) => e.id === elementId) ? elementId : '';
  return (
    <ActionDialog
      id="record-uncertainty"
      open={open}
      title="What isn’t certain?"
      confirm="Save"
      disabled={!kind || (kind === 'other' && !note.trim())}
      onClose={onClose}
      onConfirm={() => onRecord({ kind: kind!, note, elementId: element || null })}
    >
      <p>{intro}</p>
      {children}
      <fieldset class="flow">
        <legend class="visually-hidden">What isn’t certain</legend>
        {UNCERTAINTY_CHOICES.filter((c) => kinds.includes(c.value)).map((c) => (
          <label key={c.value} class="choice">
            <input type="radio" name="record-uncertainty" checked={kind === c.value} onChange={() => setKind(c.value)} />
            <span>
              {UNCERTAINTY_TEXT[c.value]}
              <span class="choice__hint">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {elements && (
        <label for="record-uncertainty-element">
          Which line or step of version {elements.revisionNumber} <span class="text-muted">(optional)</span>
          <select id="record-uncertainty-element" class="input" value={element} onChange={(e) => setElementId((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">The whole recipe</option>
            {elements.elements.map((el) => (
              <option key={el.id} value={el.id}>
                {el.text}
              </option>
            ))}
          </select>
        </label>
      )}
      <label for="record-uncertainty-note">
        Note {kind !== 'other' && <span class="text-muted">(optional)</span>}
        <textarea id="record-uncertainty-note" class="textarea" rows={3} value={note} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
      </label>
    </ActionDialog>
  );
}

/**
 * Says that one piece of evidence disagrees with others for the same recipe.
 * The chef chooses which; nothing is detected or compared automatically.
 */
export function DisagreeDialog({
  open,
  onClose,
  recipe,
  others,
  onRecord,
}: {
  open: boolean;
  onClose: () => void;
  recipe: string;
  others: DisagreeingPiece[] | undefined;
  onRecord: (r: { associationIds: string[]; note: string }) => Promise<void>;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setChosen([]);
      setNote('');
    }
  }, [open]);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  return (
    <ActionDialog id="disagree" open={open} title="Disagrees with…" confirm="Save" disabled={!chosen.length} onClose={onClose} onConfirm={() => onRecord({ associationIds: chosen, note })}>
      <p>Other evidence for {recipe}. They’ll be shown together, as not settled, until you record what was decided. Neither is taken as right.</p>
      {others && others.length === 0 && <p class="text-muted">There’s no other evidence for this recipe yet.</p>}
      {others && others.length > 0 && (
        <fieldset class="flow">
          <legend class="visually-hidden">Evidence it disagrees with</legend>
          {others.map((p) => (
            <label key={p.associationId} class="choice">
              <input type="checkbox" checked={chosen.includes(p.associationId)} onChange={() => toggle(p.associationId)} />
              <span>
                {p.label}
                <span class="choice__hint">{pieceDetail(p)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label for="disagree-note">
        What differs <span class="text-muted">(optional)</span>
        <textarea id="disagree-note" class="textarea" rows={3} value={note} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
      </label>
    </ActionDialog>
  );
}
