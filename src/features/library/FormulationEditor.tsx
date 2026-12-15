/**
 * Developing a formulation (S2; GUS §40, §45; GUS_ARCHITECTURE §4.3, §4.6).
 *
 * Reading stays the default: this is a separate screen, opened from the recipe
 * ("Edit", or a section's own "Edit"). Purpose-built section editors keep the
 * recipe's order: ingredients (rows, groups, bulk paste), method (steps, cues),
 * guidance, yield. A live preview shows the draft as it will read once adopted:
 * beside the editor on the desk, a tab away on narrow screens (both keep their
 * place and work, ParallelWorkspace).
 *
 * Three separate acts, always told apart:
 * - editing changes what's on screen;
 * - the draft is saved automatically (useDraft), and that never adopts;
 * - adopting is deliberate ("Adopt…"), with the chef's answer to "a correction
 *   or a revision?" (D128), in one transaction (src/app/formulations/adopt.ts).
 * Escape never discards: it closes a dialog at most. Discarding is its own
 * confirmed action, with Undo.
 *
 * Identity (§4.6): rows commit as the chef types; whether a line or step is the
 * same element is judged against the draft's base revision (editing.ts).
 *
 * Desk keys: Enter in an ingredient row moves to the next (a new row at the
 * end); ↑/↓ move between rows; Ctrl+S saves now; Ctrl+Enter opens Adopt.
 *
 * Tap counts (phone): recipe → Edit = 1; a small correction = type, then
 * Adopt = 1, choose correction = 1, confirm = 1 (4 taps besides typing).
 */

import { READ_ONLY_TEXT, useReadOnly } from '../../ui/readOnly';
import { useRoute } from 'preact-iso';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { AdoptionError, adoptDraft, type AdoptionRefusal } from '../../app/formulations/adopt';
import { contentReferences, loadCulinaryDataFor } from '../../data/culinary';
import { editorView, type EditorView } from '../../data/development';
import { beginDraft, discardDraft, draftOf, draftSnapshot, keptAlternatives, rebaseDraft, removeAlternative, removedAlternatives, restoreAlternative, switchToAlternative, undoDiscard, type DraftSnapshot } from '../../data/drafts';
import type { FormulationContent, FormulationRevision, MethodStep, RevisionYield } from '../../domain/culinary/types';
import {
  addCue,
  addGuidance,
  addStep,
  blankContent,
  editCue,
  editGuidance,
  editStep,
  moveStep,
  newStep,
  removeCue,
  removeGuidance,
  removeStep,
  splitStep,
  type GuidanceSection,
} from '../../domain/formulations/editing';
import { readStepParts, splitMethod, type Known } from '../../domain/formulations/reading';
import { culinaryData, walkFormulation } from '../../domain/formulations/walk';
import { displayQuantity } from '../../domain/quantity/format';
import { readLine } from '../../domain/quantity/read';
import type { CueKind } from '../../domain/culinary/types';
import { ParallelWorkspace } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { useStored } from '../../ui/hooks/useStored';
import { Icon } from '../../ui/primitives/Icon';
import { ConfirmDialog, Dialog } from '../../ui/primitives/Dialog';
import { Notice, PageHeading } from '../../ui/primitives/Page';
import { LineRows } from './PreparationPage';
import { baseIndex, useRowKeys } from './editorRows';
import { IngredientsEditor } from './IngredientEditor';
import { GuidanceSections, MethodSteps } from './Reading';
import { useDraft, type SaveStatus, type Working } from './useDraft';
import { WorkingFromPanel } from './WorkingFrom';
import { CUE_TEXT } from './words';

export function FormulationEditorScreen() {
  const { params, query } = useRoute();
  const id = params.id!;
  const view = useLiveQuery(() => editorView(notebook, id), [id]);
  const readOnly = useReadOnly();
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This formulation isn’t in the notebook.</Notice>;
  // On a read-only device nothing here could be saved: say so before anything is typed (F9; D178).
  if (readOnly)
    return (
      <div class="flow">
        <PageHeading title={`Editing ${view.preparation.name}`}>{view.preparation.name}</PageHeading>
        <Notice tone="warning">{READ_ONLY_TEXT}</Notice>
        <p>
          <a href={`/library/preparation/${view.preparation.id}`}>Back to {view.preparation.name}</a>
        </p>
      </div>
    );
  // ?from=<link>: a capture the chef is working from, shown beside the draft (F3.4).
  return <Editor key={id} view={view} from={query.from ?? null} />;
}

/** What the editor starts from: the draft, else the head, else nothing yet. */
function startingPoint(view: EditorView): Working & { baseRevisionId: string | null } {
  if (view.draft) return { content: view.draft.content, yield: view.draft.yield, baseRevisionId: view.draft.baseRevisionId };
  if (view.head) return { content: structuredClone(view.head.content), yield: view.head.yield ? structuredClone(view.head.yield) : null, baseRevisionId: view.head.id };
  return { content: blankContent(), yield: null, baseRevisionId: null };
}

const STATUS_TEXT: Record<SaveStatus, string> = {
  unchanged: 'No changes yet',
  saving: 'Saving…',
  saved: 'Draft saved · not adopted yet',
  failed: 'Save failed: your changes are still here',
  gone: 'This draft was adopted or discarded elsewhere',
  elsewhere: 'Saved as this window’s version · not adopted yet',
};

function Editor({ view, from }: { view: EditorView; from: string | null }) {
  const [kitchenId] = useStored<string | null>('kitchen', null);
  const start = useMemo(() => startingPoint(view), []);
  const draft = useDraft(view.formulation.id, { content: start.content, yield: start.yield }, { baseRevisionId: start.baseRevisionId, hasDraft: Boolean(view.draft), contentVersion: view.draft?.contentVersion ?? 0 });
  // The revision identity is judged against: the draft's base (or what the editor opened from).
  const [baseId, setBaseId] = useState(start.baseRevisionId);
  const base = view.draft ? view.base : baseId && view.head?.id === baseId ? view.head : null;
  const [adopting, setAdopting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [message, setMessage] = useState<{ text: string; undo?: () => Promise<void>; href?: string } | null>(null);
  const [active, setActive] = useState('edit');
  // Beside the draft: the capture being worked from, or how the draft reads. The chef switches.
  const [beside, setBeside] = useState<'from' | 'preview'>(from ? 'from' : 'preview');
  // D135: the draft as the chef sees it when the Adopt dialog opens (saved first).
  const [snapshot, setSnapshot] = useState<DraftSnapshot | null>(null);
  useEffect(() => {
    if (!adopting) return;
    void (async () => {
      await draft.flush();
      const now = await draftOf(notebook, view.formulation.id);
      setSnapshot(now ? draftSnapshot(now) : null);
    })();
  }, [adopting]);

  const content = draft.working.content;
  const known: Known = { ingredients: view.ingredients, preparations: view.preparations };
  const change = (fn: (c: FormulationContent) => FormulationContent) => draft.update({ ...draft.latest.current, content: fn(draft.latest.current.content) });
  const recipeHref = `/library/preparation/${view.preparation.id}?f=${view.formulation.id}`;
  const baseMoved = Boolean(view.draft && (view.head?.id ?? null) !== view.draft.baseRevisionId);

  // Desk keys for the whole editor.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.isComposing) return;
      if (event.key === 's') {
        event.preventDefault();
        void draft.flush();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        setAdopting(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const afterAdopt = async (number: number) => {
    const head = (await editorView(notebook, view.formulation.id))?.head ?? null;
    if (head) draft.reset({ content: structuredClone(head.content), yield: head.yield }, { exists: false, baseRevisionId: head.id });
    setAlternativeMessage(null);
    setBaseId(head?.id ?? null);
    setAdopting(false);
    setMessage({ text: `Adopted as revision ${number}.`, href: recipeHref });
  };

  const discard = async () => {
    await draft.flush();
    await discardDraft(notebook, view.formulation.id);
    const head = view.head;
    draft.reset(head ? { content: structuredClone(head.content), yield: head.yield } : { content: blankContent(), yield: null }, { exists: false, baseRevisionId: head?.id ?? null });
    setBaseId(head?.id ?? null);
    setDiscarding(false);
    setMessage({
      text: 'Draft discarded. The recipe is as adopted.',
      undo: () =>
        attempt('The draft couldn’t be brought back', async () => {
          await undoDiscard(notebook, view.formulation.id);
          const back = await draftOf(notebook, view.formulation.id);
          if (!back) throw new Error('a new draft was started since, so the discarded one stays discarded');
          draft.reset({ content: back.content, yield: back.yield }, { exists: true, baseRevisionId: back.baseRevisionId, contentVersion: back.contentVersion ?? 0 });
          setBaseId(back.baseRevisionId);
          setMessage({ text: 'Draft brought back.' });
        }),
    });
  };

  // D133: other windows' versions of this draft, kept; adoption waits until one remains.
  const [alternativeMessage, setAlternativeMessage] = useState<{ text: string; undo?: () => Promise<void> } | null>(null);
  // D135: a recovery action that fails always says so.
  const [failure, setFailure] = useState<string | null>(null);
  async function attempt(what: string, action: () => Promise<void>) {
    setFailure(null);
    try {
      await action();
    } catch (e) {
      setFailure(`${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const kept = keptAlternatives(view.draft);
  const removed = removedAlternatives(view.draft);
  const [showRemoved, setShowRemoved] = useState(false);
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const mineIsAlternative = kept.some((a) => a.sessionId === draft.sessionId);
  const useVersion = (sessionId: string | null) =>
    attempt('That version couldn’t be opened', async () => {
    await draft.flush();
    // Make `sessionId`'s version the draft (null: the draft as it is); this window then edits it.
    let version = view.draft?.contentVersion ?? 0;
    if (sessionId) version = await switchToAlternative(notebook, view.formulation.id, sessionId, draft.sessionId);
    const now = await draftOf(notebook, view.formulation.id);
    if (now) draft.reset({ content: now.content, yield: now.yield }, { exists: true, baseRevisionId: now.baseRevisionId, contentVersion: sessionId ? version : (now.contentVersion ?? 0) });
    setAlternativeMessage({ text: 'You’re now editing that version. The other one is still kept.' });
    });
  const versions = (view.draft && (kept.length > 0 || removed.length > 0 || draft.status === 'elsewhere')) ? (
    <section class="flow editor-versions" aria-labelledby="versions-heading">
      {kept.length > 0 || draft.status === 'elsewhere' ? (
        <Notice tone="warning">
          <strong id="versions-heading">This draft was also changed in another window.</strong> Every version is kept. Choose which to go on with; adopting waits until only one remains.
        </Notice>
      ) : (
        <h2 id="versions-heading" class="section-label">
          Versions of this draft
        </h2>
      )}
      <ul class="link-list editor-versions__list" role="list">
        <li class="cluster">
          <span>
            The draft{view.draft.contentSession === draft.sessionId && !mineIsAlternative ? ' (this window)' : ''} · saved {time(view.draft.updatedAt)}
          </span>
          {mineIsAlternative && (
            <button type="button" class="button" data-variant="ghost" onClick={() => void useVersion(null)}>
              Go on with this one instead
            </button>
          )}
        </li>
        {kept.map((alt) => (
          <li key={alt.sessionId} class="cluster">
            <span>
              {alt.sessionId === draft.sessionId ? 'This window’s version' : 'Another window’s version'} · saved {time(alt.savedAt)}
            </span>
            <button type="button" class="button" data-variant="ghost" onClick={() => void useVersion(alt.sessionId)}>
              Make it the draft
            </button>
            <button
              type="button"
              class="button"
              data-variant="ghost"
              onClick={() =>
                attempt('That version couldn’t be removed', async () => {
                  await removeAlternative(notebook, view.formulation.id, alt.sessionId);
                  setAlternativeMessage({ text: 'Version removed. It stays under “Removed versions” until the draft is adopted or discarded.', undo: () => restoreAlternative(notebook, view.formulation.id, alt.sessionId) });
                })
              }
            >
              Remove<span class="visually-hidden"> {alt.sessionId === draft.sessionId ? 'this window’s version' : 'the other window’s version'}</span>
            </button>
          </li>
        ))}
      </ul>
      {removed.length > 0 && (
        <details class="editor-removed" id="removed-versions" open={showRemoved} onToggle={(e) => setShowRemoved((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>Removed versions · {removed.length}</summary>
          <p class="text-muted">Kept until this draft is adopted or discarded, so you can bring one back.</p>
          <ul class="link-list editor-versions__list" role="list">
            {removed.map((alt) => (
              <li key={alt.sessionId} class="cluster">
                <span>
                  {alt.sessionId === draft.sessionId ? 'This window’s version' : 'Another window’s version'} · saved {time(alt.savedAt)} · removed {time(alt.removedAt!)}
                </span>
                <button
                  type="button"
                  class="button"
                  data-variant="ghost"
                  onClick={() =>
                    attempt('That version couldn’t be brought back', async () => {
                      await restoreAlternative(notebook, view.formulation.id, alt.sessionId);
                      setAlternativeMessage({ text: 'Version brought back.' });
                    })
                  }
                >
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  ) : null;

  const editor = (
    <div class="flow editor">
      {failure && (
        <Notice tone="danger">
          {failure}. Nothing else was changed.
        </Notice>
      )}
      {versions}
      {alternativeMessage && (
        <Notice tone="success">
          {alternativeMessage.text}{' '}
          {alternativeMessage.undo && (
            <button
              type="button"
              class="button"
              data-variant="ghost"
              onClick={() =>
                attempt('Undo didn’t work', async () => {
                  await alternativeMessage.undo!();
                  setAlternativeMessage({ text: 'Version brought back.' });
                })
              }
            >
              Undo
            </button>
          )}
        </Notice>
      )}
      {baseMoved && (
        <Notice tone="warning">
          <strong>The recipe changed since this draft began.</strong> Compare them before adopting; nothing will be merged.{' '}
          <a href={`/library/compare?a=f:${view.formulation.id}&b=d:${view.formulation.id}`}>Compare</a>{' '}
          <button
            type="button"
            class="button"
            data-variant="ghost"
            onClick={async () => {
              await draft.flush();
              await rebaseDraft(notebook, view.formulation.id);
              setMessage({ text: 'Your draft now builds on the current recipe. Nothing was merged.' });
            }}
          >
            Build on the current recipe
          </button>
        </Notice>
      )}
      <IngredientsEditor content={content} change={change} view={view} known={known} base={base} />
      <MethodEditor content={content} change={change} view={view} base={base} />
      <GuidanceEditor content={content} change={change} />
      <YieldEditor value={draft.working.yield} onChange={(y) => draft.update({ ...draft.latest.current, yield: y })} />
    </div>
  );

  const preview = <Preview view={view} working={draft.working} kitchenId={kitchenId} />;

  return (
    <div class="flow editor-screen">
      <p>
        <a class="button editor-screen__back" data-variant="ghost" href={recipeHref}>
          <Icon name="back" />
          <span>Back to the recipe</span>
        </a>
      </p>
      <header class="record__header">
        <p class="record__kind">Developing · {view.label}</p>
        <PageHeading title={`Editing ${view.preparation.name}`}>{view.preparation.name}</PageHeading>
      </header>
      {message && (
        <Notice tone="success">
          {message.text}{' '}
          {message.href && <a href={message.href}>Read the recipe</a>}
          {message.undo && (
            <button type="button" class="button" data-variant="ghost" onClick={() => void message.undo!()}>
              Undo
            </button>
          )}
        </Notice>
      )}
      <ParallelWorkspace
        name="develop"
        active={active}
        onActiveChange={setActive}
        regions={[
          { id: 'edit', label: 'Edit', content: editor },
          from && beside === 'from'
            ? { id: 'preview', label: 'Working from', content: <WorkingFromPanel associationId={from} onShowPreview={() => setBeside('preview')} onMessage={setMessage} /> }
            : {
                id: 'preview',
                label: 'How it reads',
                content: from ? (
                  <div class="flow">
                    <p>
                      <button type="button" class="button" data-variant="ghost" onClick={() => setBeside('from')}>
                        Show what you’re working from
                      </button>
                    </p>
                    {preview}
                  </div>
                ) : (
                  preview
                ),
              },
        ]}
      />
      <div class="editor-bar" role="group" aria-label="Draft">
        <p class="editor-bar__status" role="status" data-status={draft.status}>
          {STATUS_TEXT[draft.status]}
          {draft.status === 'failed' && (
            <button type="button" class="button" data-variant="ghost" onClick={draft.retry}>
              Try again
            </button>
          )}
          {draft.status === 'gone' && (
            <button type="button" class="button" data-variant="ghost" onClick={() => draft.restart(view.head?.id ?? null)}>
              Keep these changes as a new draft
            </button>
          )}
        </p>
        <div class="editor-bar__actions cluster">
          {view.draft && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDiscarding(true)}>
              Discard…<span class="visually-hidden"> the draft</span>
            </button>
          )}
          {view.draft && view.draft.baseRevisionId && (
            <a class="button" href={`/library/compare?a=r:${view.draft.baseRevisionId}&b=d:${view.formulation.id}`}>
              Compare
            </a>
          )}
          <button type="button" class="button" data-variant="primary" disabled={draft.status === 'unchanged' && !view.draft && !(view.head && !view.formulation.adoptedRevisionId)} onClick={() => setAdopting(true)}>
            Adopt…
          </button>
        </div>
      </div>
      <AdoptDialog
        open={adopting}
        first={view.revisionCount === 0}
        removedCount={snapshot?.removed.length ?? 0}
        onReviewRemoved={() => {
          setAdopting(false);
          setShowRemoved(true);
          requestAnimationFrame(() => document.getElementById('removed-versions')?.scrollIntoView({ block: 'center' }));
        }}
        onClose={() => setAdopting(false)}
        onAdopt={async (kind, note) => {
          await draft.flush();
          // Adopting as it stands (a Mep recipe with nothing adopted): the draft is what's shown.
          if (!(await draftOf(notebook, view.formulation.id))) await beginDraft(notebook, view.formulation.id, baseId, draft.latest.current.content, draft.latest.current.yield);
          // D135: what the chef saw when the dialog opened is checked again, atomically, by adoption.
          const id = await adoptDraft(notebook, view.formulation.id, { kind, note, ...(snapshot ? { expect: snapshot } : {}) });
          const number = (await notebook.formulationRevisions.get(id))?.number ?? 0;
          await afterAdopt(number);
        }}
        compareHref={`/library/compare?a=f:${view.formulation.id}&b=d:${view.formulation.id}`}
        onRebase={async () => {
          await rebaseDraft(notebook, view.formulation.id);
          setAdopting(false);
          setMessage({ text: 'Your draft now builds on the current recipe. Review it, then adopt.' });
        }}
      />
      <ConfirmDialog open={discarding} title="Discard this draft?" confirm="Discard draft" onClose={() => setDiscarding(false)} onConfirm={discard}>
        <p>Your changes since the recipe was last adopted will be removed. The adopted recipe doesn’t change. You can undo this straight afterwards.</p>
      </ConfirmDialog>
    </div>
  );
}

// ─── Shared ──────────────────────────────────────────────────────────────

interface SectionProps {
  content: FormulationContent;
  change: (fn: (c: FormulationContent) => FormulationContent) => void;
  view: EditorView;
  base: FormulationRevision | null;
}

// ─── Method ───────────────────────────────────────────────────────────────

/** What the step reader took from a step, in a few words. */
function readingText(step: MethodStep, names: Record<string, string>): string {
  const bits: string[] = [];
  for (const part of step.parts as Record<string, unknown>[]) {
    const minutes = part.minutes as { min: number; max: number } | null;
    if (minutes) bits.push(minutes.min === minutes.max ? `${minutes.min} min` : `${minutes.min}–${minutes.max} min`);
    if (part.setting) bits.push(String(part.setting));
    if (part.equipment) bits.push(String(part.equipment));
    for (const id of (part.dependsOnPreparationIds as string[] | undefined) ?? []) bits.push(`uses ${names[id] ?? 'a preparation'}`);
  }
  return [...new Set(bits)].join(' · ');
}

function MethodEditor({ content, change, view, base }: SectionProps) {
  const rows = useRowKeys();
  const [adding, setAdding] = useState('');
  const [paste, setPaste] = useState('');
  const index = baseIndex(base);

  const edit = (step: MethodStep, text: string) => {
    const against = index.steps.get(step.id)?.text ?? null;
    change((c) => {
      const position = c.steps.findIndex((s) => s.id === step.id);
      const next = editStep(c, step.id, text, readStepParts(text, view.preparations), undefined, against);
      const after = next.steps[position];
      if (after) rows.carry(step.id, after.id);
      return next;
    });
  };

  const add = (texts: string[]) => {
    change((c) => texts.reduce((acc, text) => addStep(acc, newStep(text, readStepParts(text, view.preparations))), c));
  };

  return (
    <section class="flow editor-section" id="method" aria-labelledby="edit-method">
      <h2 id="edit-method" class="section-label">
        Method
      </h2>
      <ol class="editor-steps" role="list">
        {content.steps.map((step, i) => (
          <StepEditor
            key={rows.key(step.id)}
            step={step}
            number={i + 1}
            reading={readingText(step, view.names)}
            onText={(text) => edit(step, text)}
            onSplit={(at) => {
              const first = step.text.slice(0, at).trim();
              const second = step.text.slice(at).trim();
              if (!first || !second) return;
              change((c) => splitStep(c, step.id, { text: first, parts: readStepParts(first, view.preparations) }, { text: second, parts: readStepParts(second, view.preparations) }));
            }}
            onMove={(delta) => change((c) => moveStep(c, step.id, i + delta))}
            onRemove={() => {
              // The focus goes to the step that takes its place (else the one before, else "Add a step"), not the page.
              const next = content.steps[i + 1]?.id ?? content.steps[i - 1]?.id;
              change((c) => removeStep(c, step.id));
              setTimeout(() => document.getElementById(next ? `step-${next}` : 'new-step')?.focus(), 0);
            }}
            canMoveUp={i > 0}
            canMoveDown={i < content.steps.length - 1}
            onAddCue={(kind, text) => change((c) => addCue(c, step.id, kind, text))}
            onEditCue={(cueId, changes) => change((c) => editCue(c, step.id, cueId, changes))}
            onRemoveCue={(cueId) => change((c) => removeCue(c, step.id, cueId))}
          />
        ))}
      </ol>
      <div class="flow editor-add-step">
        <label for="new-step">Add a step</label>
        <textarea
          id="new-step"
          class="input"
          rows={2}
          value={adding}
          placeholder="Roast the peppers at 220°C for 25 min, until blackened"
          onInput={(e) => setAdding((e.currentTarget as HTMLTextAreaElement).value)}
          onKeyDown={(e) => {
            // Enter while an IME composition is open only ends it (W8).
            if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !(e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (adding.trim()) add([adding.trim()]);
              setAdding('');
            }
          }}
        />
        <p>
          <button
            type="button"
            class="button"
            disabled={!adding.trim()}
            onClick={() => {
              add([adding.trim()]);
              setAdding('');
            }}
          >
            Add step
          </button>
        </p>
      </div>
      <details class="editor-paste">
        <summary>Paste several steps</summary>
        <div class="flow">
          <label for="paste-steps">One step per line; numbering is removed.</label>
          <textarea id="paste-steps" class="input" rows={5} value={paste} onInput={(e) => setPaste((e.currentTarget as HTMLTextAreaElement).value)} />
          <p>
            <button
              type="button"
              class="button"
              disabled={!paste.trim()}
              onClick={() => {
                add(splitMethod(paste));
                setPaste('');
              }}
            >
              Add these steps
            </button>
          </p>
        </div>
      </details>
    </section>
  );
}

function StepEditor(props: {
  step: MethodStep;
  number: number;
  reading: string;
  onText: (text: string) => void;
  onSplit: (at: number) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAddCue: (kind: CueKind, text: string) => void;
  onEditCue: (cueId: string, changes: { kind?: CueKind; text?: string }) => void;
  onRemoveCue: (cueId: string) => void;
}) {
  const { step } = props;
  const area = useRef<HTMLTextAreaElement>(null);
  const [cueKind, setCueKind] = useState<CueKind>('ready');
  const [cueText, setCueText] = useState('');
  const id = `step-${step.id}`;
  return (
    <li class="editor-step flow">
      <label for={id} class="editor-step__number">
        Step {props.number}
      </label>
      <textarea id={id} ref={area} class="input" rows={2} value={step.text} onInput={(e) => props.onText((e.currentTarget as HTMLTextAreaElement).value)} />
      {props.reading && <p class="editor-line__reading">Read as: {props.reading}</p>}
      {(step.cues ?? []).map((cue) => (
        <div key={cue.id} class="editor-cue cluster">
          <label class="visually-hidden" for={`cue-kind-${cue.id}`}>
            Kind of cue
          </label>
          <select id={`cue-kind-${cue.id}`} class="select" value={cue.kind} onChange={(e) => props.onEditCue(cue.id, { kind: (e.currentTarget as HTMLSelectElement).value as CueKind })}>
            {(Object.keys(CUE_TEXT) as CueKind[]).map((k) => (
              <option key={k} value={k}>
                {CUE_TEXT[k]}
              </option>
            ))}
          </select>
          <label class="visually-hidden" for={`cue-${cue.id}`}>
            {CUE_TEXT[cue.kind]}
          </label>
          <input id={`cue-${cue.id}`} class="input" value={cue.text} onInput={(e) => props.onEditCue(cue.id, { text: (e.currentTarget as HTMLInputElement).value })} />
          <button type="button" class="button" data-variant="ghost" onClick={() => props.onRemoveCue(cue.id)}>
            Remove<span class="visually-hidden"> cue</span>
          </button>
        </div>
      ))}
      <details class="editor-line__more">
        <summary>
          Cues, move or split<span class="visually-hidden"> step {props.number}</span>
        </summary>
        <div class="flow editor-line__options">
          <p class="text-muted">What to look for while doing it. Personal observations and hypotheses belong in the Journal.</p>
          <div class="editor-cue cluster">
            <label class="visually-hidden" for={`new-cue-kind-${step.id}`}>
              Kind of cue
            </label>
            <select id={`new-cue-kind-${step.id}`} class="select" value={cueKind} onChange={(e) => setCueKind((e.currentTarget as HTMLSelectElement).value as CueKind)}>
              {(Object.keys(CUE_TEXT) as CueKind[]).map((k) => (
                <option key={k} value={k}>
                  {CUE_TEXT[k]}
                </option>
              ))}
            </select>
            <label class="visually-hidden" for={`new-cue-${step.id}`}>
              The cue
            </label>
            <input id={`new-cue-${step.id}`} class="input" value={cueText} placeholder="Skins blistered all over" onInput={(e) => setCueText((e.currentTarget as HTMLInputElement).value)} />
            <button
              type="button"
              class="button"
              disabled={!cueText.trim()}
              onClick={() => {
                props.onAddCue(cueKind, cueText);
                setCueText('');
              }}
            >
              Add cue
            </button>
          </div>
          <div class="cluster">
            <button type="button" class="button" data-variant="ghost" disabled={!props.canMoveUp} onClick={() => props.onMove(-1)}>
              Up
            </button>
            <button type="button" class="button" data-variant="ghost" disabled={!props.canMoveDown} onClick={() => props.onMove(1)}>
              Down
            </button>
            <button type="button" class="button" data-variant="ghost" onClick={() => props.onSplit(area.current?.selectionStart ?? 0)}>
              Split at the cursor
            </button>
            <button type="button" class="button" data-variant="ghost" onClick={props.onRemove}>
              Remove step<span class="visually-hidden"> {props.number}</span>
            </button>
          </div>
        </div>
      </details>
    </li>
  );
}

// ─── Guidance and yield ───────────────────────────────────────────────────

function GuidanceEditor({ content, change }: Omit<SectionProps, 'view' | 'base'>) {
  const [adding, setAdding] = useState<Record<GuidanceSection, string>>({ doneWhen: '', storageAndUse: '' });
  const sections: [GuidanceSection, string, string][] = [
    ['doneWhen', 'Done when', 'Coats the back of a spoon'],
    ['storageAndUse', 'Storage and use', 'Keeps 3 days chilled, covered'],
  ];
  return (
    <section class="flow editor-section" id="guidance" aria-labelledby="edit-guidance">
      <h2 id="edit-guidance" class="section-label">
        Guidance
      </h2>
      {sections.map(([section, heading, example]) => (
        <div key={section} class="flow">
          <h3 class="recipe__label">{heading}</h3>
          {content[section].map((g, i) => (
            <div key={g.id} class="editor-cue cluster">
              <label class="visually-hidden" for={`g-${g.id}`}>
                {heading} {i + 1}
              </label>
              <input id={`g-${g.id}`} class="input" value={g.text} onInput={(e) => change((c) => editGuidance(c, section, g.id, (e.currentTarget as HTMLInputElement).value))} />
              <button type="button" class="button" data-variant="ghost" onClick={() => change((c) => removeGuidance(c, section, g.id))}>
                Remove<span class="visually-hidden"> {heading.toLowerCase()} {i + 1}</span>
              </button>
            </div>
          ))}
          <div class="editor-cue cluster">
            <label class="visually-hidden" for={`add-${section}`}>
              Add to {heading.toLowerCase()}
            </label>
            <input
              id={`add-${section}`}
              class="input"
              value={adding[section]}
              placeholder={example}
              onInput={(e) => setAdding({ ...adding, [section]: (e.currentTarget as HTMLInputElement).value })}
              onKeyDown={(e) => {
                // Enter while an IME composition is open only ends it (W8).
                if (e.key === 'Enter' && !e.isComposing && adding[section].trim()) {
                  e.preventDefault();
                  change((c) => addGuidance(c, section, adding[section]));
                  setAdding({ ...adding, [section]: '' });
                }
              }}
            />
            <button
              type="button"
              class="button"
              disabled={!adding[section].trim()}
              onClick={() => {
                change((c) => addGuidance(c, section, adding[section]));
                setAdding({ ...adding, [section]: '' });
              }}
            >
              Add<span class="visually-hidden"> to {heading.toLowerCase()}</span>
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

function YieldEditor({ value, onChange }: { value: RevisionYield | null; onChange: (y: RevisionYield | null) => void }) {
  const shown = value ? displayQuantity({ name: '', state: null, basis: null, quantity: value.quantity, reference: null, uncertainties: [] }) : '';
  const [typing, setTyping] = useState<string | null>(null);
  const v = value?.quantity.value;
  return (
    <section class="flow editor-section" id="yield" aria-labelledby="edit-yield">
      <h2 id="edit-yield" class="section-label">
        Yield
      </h2>
      <label for="yield-input">Makes</label>
      <input
        id="yield-input"
        class="input editor-yield"
        value={typing ?? (value?.quantity.text || shown)}
        placeholder="2 l"
        onFocus={() => setTyping(value?.quantity.text || shown)}
        onBlur={() => setTyping(null)}
        onInput={(e) => {
          const text = (e.currentTarget as HTMLInputElement).value;
          setTyping(text);
          onChange(text.trim() ? { quantity: readLine(`yield ${text}`).quantity, provenance: 'chef', note: value?.note ?? '' } : null);
        }}
      />
      <p class="editor-line__reading">
        {!value
          ? 'Not recorded: nested working quantities will say “yield not recorded”.'
          : v && (v.kind === 'exact' || v.kind === 'approximate' || v.kind === 'range')
            ? `Read as ${shown}.`
            : 'Kept as written: Gus can’t calculate with it.'}
      </p>
    </section>
  );
}

// ─── Preview ──────────────────────────────────────────────────────────────

function Preview({ view, working, kitchenId }: { view: EditorView; working: Working; kitchenId: string | null }) {
  const previewOf = (content: FormulationContent) => ({ ...(view.head ?? {}), id: 'draft-preview', formulationId: view.formulation.id, number: 0, parentRevisionId: null, changeKind: 'revision', changeNote: '', adoptedAt: '', adoptedBy: null, uncertainties: [], content, yield: working.yield }) as FormulationRevision;
  // Read only what the draft reaches (its preparation, and what its lines name),
  // not the whole notebook: reloaded when the set of things it names changes,
  // not on every keystroke.
  const reaches = JSON.stringify(contentReferences(working.content));
  const data = useLiveQuery(
    () => loadCulinaryDataFor(notebook, { preparationIds: [view.formulation.preparationId], revisions: [previewOf(working.content)] }, kitchenId ? [kitchenId] : []),
    [reaches, view.formulation.id, kitchenId],
  );
  const walk = useMemo(() => {
    if (!data) return null;
    const preview = previewOf(working.content);
    const withPreview = culinaryData({
      preparations: [...data.preparations.values()],
      formulations: data.formulations,
      revisions: [...[...data.revisions.values()].filter((r) => r.id !== preview.id), preview],
      choices: data.choices,
      ingredients: [...data.ingredients.values()],
      products: data.products,
    });
    return walkFormulation(view.formulation.id, [kitchenId], withPreview, { revisionId: 'draft-preview' });
  }, [data, working, kitchenId]);
  const makes = working.yield ? displayQuantity({ name: '', state: null, basis: null, quantity: working.yield.quantity, reference: null, uncertainties: [] }) : null;
  return (
    <article class="flow record record--preview" aria-label="The draft as it will read">
      <p class="record__kind">Draft · not adopted yet</p>
      <h2 class="record__name">{view.preparation.name}</h2>
      {makes && <p class="record__summary">Makes {makes}</p>}
      <div class="recipe__body">
        <div class="recipe__ingredients">
          <h3 class="recipe__label">Ingredients</h3>
          {walk && walk.lines.length > 0 ? (
            <ul class="recipe-lines" role="list" aria-label="Ingredients">
              <LineRows lines={walk.lines} names={Object.fromEntries(Object.entries(view.names).map(([id, n]) => [id, view.archived.includes(id) ? `${n} (archived)` : n]))} />
            </ul>
          ) : (
            <p>No ingredients yet.</p>
          )}
        </div>
        <div class="recipe__method">
          <h3 class="recipe__label">Method</h3>
          {working.content.steps.length > 0 ? <MethodSteps steps={working.content.steps} /> : <p>No steps yet.</p>}
          <GuidanceSections content={working.content} level={3} />
        </div>
      </div>
    </article>
  );
}

// ─── Dialogs ──────────────────────────────────────────────────────────────

function AdoptDialog(props: { open: boolean; first: boolean; removedCount: number; onReviewRemoved: () => void; onClose: () => void; onAdopt: (kind: 'correction' | 'revision', note: string) => Promise<void>; compareHref: string; onRebase: () => Promise<void> }) {
  const [kind, setKind] = useState<'correction' | 'revision' | null>(null);
  const [note, setNote] = useState('');
  const [refusal, setRefusal] = useState<{ refusal: AdoptionRefusal | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (props.open) {
      setKind(null);
      setRefusal(null);
    }
  }, [props.open]);
  const ready = props.first || kind !== null;
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy="adopt-title">
      <h2 id="adopt-title">Adopt this draft?</h2>
      <p>Adopting makes the draft the recipe. The revisions before it stay in the history, unchanged.</p>
      {props.removedCount > 0 && (
        <Notice tone="warning">
          <strong>
            {props.removedCount === 1 ? '1 removed version' : `${props.removedCount} removed versions`} of this draft will be deleted for good when you adopt.
          </strong>{' '}
          <button type="button" class="button" data-variant="ghost" onClick={props.onReviewRemoved}>
            Review removed versions
          </button>
        </Notice>
      )}
      {props.first ? (
        <p>This will be the first revision of this formulation.</p>
      ) : (
        <fieldset class="flow adopt-kind">
          <legend>What is this change?</legend>
          <label class="choice">
            <input type="radio" name="adopt-kind" checked={kind === 'correction'} onChange={() => setKind('correction')} />
            <span>
              <strong>A correction</strong>
              <span class="choice__hint">It was recorded wrongly, for example 50 g written instead of 500 g.</span>
            </span>
          </label>
          <label class="choice">
            <input type="radio" name="adopt-kind" checked={kind === 'revision'} onChange={() => setKind('revision')} />
            <span>
              <strong>A revision</strong>
              <span class="choice__hint">The recipe itself changes.</span>
            </span>
          </label>
        </fieldset>
      )}
      <label for="adopt-note">Note (optional)</label>
      <input id="adopt-note" class="input" value={note} placeholder="Less vinegar after tasting" onInput={(e) => setNote((e.currentTarget as HTMLInputElement).value)} />
      {refusal && (
        <Notice tone="warning">
          {refusal.text}
          {refusal.refusal?.reason === 'base-moved' && (
            <>
              {' '}
              <a href={props.compareHref}>Compare</a>{' '}
              <button type="button" class="button" data-variant="ghost" onClick={() => void props.onRebase()}>
                Build on the current recipe
              </button>
            </>
          )}
        </Notice>
      )}
      <div class="cluster">
        <button type="button" class="button" onClick={props.onClose}>
          Not now
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={!ready || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await props.onAdopt(kind ?? 'revision', note);
              setNote('');
            } catch (e) {
              setRefusal(e instanceof AdoptionError ? { refusal: e.refusal, text: e.message } : { refusal: null, text: `Nothing was adopted: ${e instanceof Error ? e.message : String(e)}` });
            } finally {
              setBusy(false);
            }
          }}
        >
          {props.removedCount > 0 ? 'Adopt and delete removed versions' : 'Adopt'}
        </button>
      </div>
    </Dialog>
  );
}
