/**
 * A capture's page (F3.2): what was kept, exactly as kept, with its photos,
 * recordings and files, what it's linked to, and what can be done with it.
 * Reading only; changes happen in dialogs. The original words and files are
 * never rewritten by anything here except the chef's own edit.
 */

import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { notebook } from '../../app/notebook';
import { deleteCapture, editCapture, link, setCaptureRestriction, setCaptureStatus, undoCaptureChange, unlink } from '../../data/captures';
import { captureView, otherEvidenceFor, uncertaintiesFor, type CaptureMedia, type CaptureView, type LinkedRecord } from '../../data/captureViews';
import { deleteUncertainty, recordUncertainty } from '../../data/uncertainties';
import { recordDisagreement, uncertaintyActions } from '../../app/capture/uncertain';
import { assertionNow } from '../../data/dishes';
import { getBlob } from '../../data/mediaStore';
import { searchNotebook, type SearchResult } from '../../data/search';
import type { RecordKind, RecordRef } from '../../domain/capture/types';
import type { GusDatabase } from '../../data/schema';
import { isAtLeastAsStrict, isRestricted, type Restriction } from '../../domain/restriction/restriction';
import { readQuery } from '../../domain/search/rank';
import { readStored } from '../../platform/storage';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { ActionDialog, errorText, type Message } from '../../ui/primitives/Actions';
import { Notice } from '../../ui/primitives/Page';
import { RestrictionField } from '../../ui/primitives/RestrictionField';
import { MediaItem } from '../../ui/primitives/MediaItem';
import { DisagreeDialog, RecordUncertaintyDialog, UncertaintyList } from '../../ui/compositions/Uncertainties';
import { capturedText, evidenceNowText, mediaName, OUTCOME_TEXT, RESTRICTION_TEXT, sizeText } from '../../ui/words';
import { EvidenceDialog, NewRecipeDialog, OutcomeDialog } from './Interpret';

type Open = 'edit' | 'link' | 'evidence' | 'recipe' | 'restriction' | 'delete' | 'uncertain' | { outcome: LinkedRecord } | { disagree: LinkedRecord } | null;

const ROLE_TEXT: Record<string, string> = { about: 'About', related: 'Related', mentions: 'Mentions', evidence: 'Evidence for' };
const KIND_TEXT: Record<RecordKind, string> = { capture: 'Capture', preparation: 'Preparation', formulation: 'Formulation', dish: 'Dish', ingredient: 'Ingredient', menu: 'Menu', product: 'Product', supplier: 'Supplier' };

/** A photo, recording or file of this capture, read from the notebook (or the capture store: `db`) only when shown. */
export function CaptureMediaItem({ media, db = notebook }: { media: CaptureMedia; db?: GusDatabase }) {
  const about = [media.capturedAt ? `taken ${capturedText(media.capturedAt)}` : null, sizeText(media.size)].filter(Boolean).join(' · ');
  const load = async () => {
    const row = await db.mediaRecords.get(media.id);
    return row ? getBlob(db, row.blobHash) : undefined;
  };
  return <MediaItem id={media.id} name={mediaName(media)} type={media.type} about={about} load={load} />;
}

/** A phrase as a sentence: its first letter a capital. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function linkKey(r: LinkedRecord): string {
  return r.associationId;
}

/** Search results the chef can link to: records search finds, never this capture itself. */
function refOf(r: SearchResult): RecordRef | null {
  const kind = r.kind as RecordKind;
  return { kind, id: r.recordId };
}

function LinkDialog({ open, onClose, captureId, onDone }: { open: boolean; onClose: () => void; captureId: string; onDone: (m: Message) => void }) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setText('');
      setChosen(null);
    }
  }, [open]);
  const results = useLiveQuery(async () => {
    if (!readQuery(text)) return [];
    const view = await searchNotebook(notebook, text, { archived: false, kitchenId: readStored<string | null>('kitchen', null) });
    return view ? [...view.best, ...view.groups.flatMap((g) => g.results)].filter((r) => !(r.kind === 'capture' && r.recordId === captureId)).slice(0, 12) : [];
  }, [text]);
  const pick = (results ?? []).find((r) => r.key === chosen) ?? null;
  return (
    <ActionDialog
      id="link-capture"
      open={open}
      title="Link to…"
      confirm="Link"
      disabled={!pick}
      onClose={onClose}
      onConfirm={async () => {
        const to = pick && refOf(pick);
        if (!to) return;
        const id = await link(notebook, { kind: 'capture', id: captureId }, to, { role: 'about', createdBy: 'chef' });
        onDone({ text: `Linked to ${pick!.kind === 'formulation' ? (pick!.of ?? pick!.name) : pick!.name}.`, undo: async () => void (await unlink(notebook, id)) });
        onClose();
      }}
    >
      <p>Linking says what this is about. It doesn’t change either record, and doesn’t say who it belongs to.</p>
      <label for="link-search">
        Find a recipe, dish, ingredient or other capture
        <input id="link-search" class="input" type="search" value={text} autofocus onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} />
      </label>
      {(results ?? []).length > 0 && (
        <fieldset class="link-choices">
          <legend class="visually-hidden">Found</legend>
          {(results ?? []).map((r) => (
            <label key={r.key} class="choice link-choices__option">
              <input type="radio" name="link-to" checked={chosen === r.key} onChange={() => setChosen(r.key)} />
              <span>
                {r.kind === 'formulation' ? (r.of ?? 'A preparation') : r.name || 'Unnamed'}
                <span class="choice__hint">
                  {r.kind === 'formulation' && r.name ? `Formulation “${r.name}”` : KIND_TEXT[r.kind as RecordKind]}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {readQuery(text) && results && results.length === 0 && <p class="text-muted">Nothing found with those words.</p>}
    </ActionDialog>
  );
}

/** Edits a capture's words: in the notebook, or (`db`) in the capture store, where a capture waits on a device without editing authority. */
export function EditDialog({ open, onClose, view, onDone, db = notebook }: { open: boolean; onClose: () => void; view: CaptureView; onDone: (m: Message) => void; db?: GusDatabase }) {
  const c = view.capture;
  const [title, setTitle] = useState(c.title);
  const [body, setBody] = useState(c.body);
  const [description, setDescription] = useState(c.description);
  useEffect(() => {
    if (open) {
      setTitle(c.title);
      setBody(c.body);
      setDescription(c.description);
    }
  }, [open]);
  return (
    <ActionDialog
      id="edit-capture"
      local={db !== notebook}
      open={open}
      title="Edit capture"
      confirm="Save"
      onClose={onClose}
      onConfirm={async () => {
        const before = { title: c.title, body: c.body, description: c.description };
        await editCapture(db, c.id, { title, body, description });
        onDone({ text: 'Saved.', undo: async () => void (await editCapture(db, c.id, before)) });
        onClose();
      }}
    >
      <label for="edit-capture-title">
        Title <span class="text-muted">(optional)</span>
        <input id="edit-capture-title" class="input" value={title} onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <label for="edit-capture-body">
        What was kept
        <textarea id="edit-capture-body" class="textarea" rows={6} value={body} onInput={(e) => setBody((e.currentTarget as HTMLTextAreaElement).value)} />
      </label>
      <label for="edit-capture-description">
        About its photos and files <span class="text-muted">(optional)</span>
        <input id="edit-capture-description" class="input" value={description} onInput={(e) => setDescription((e.currentTarget as HTMLInputElement).value)} />
      </label>
    </ActionDialog>
  );
}

function RestrictionDialog({ open, onClose, view, onDone }: { open: boolean; onClose: () => void; view: CaptureView; onDone: (m: Message) => void }) {
  const current = view.capture.restriction;
  const [value, setValue] = useState<Restriction>(current);
  const [asserted, setAsserted] = useState(false);
  useEffect(() => {
    if (open) {
      setValue(current);
      setAsserted(false);
    }
  }, [open]);
  // Loosening needs the chef's recorded choice (§7.4 rule 5): Save waits for it.
  const needsAssertion = !isAtLeastAsStrict(value, current) && !asserted;
  return (
    <ActionDialog
      id="capture-restriction"
      open={open}
      title="Workplace status"
      confirm="Save"
      disabled={value === current || needsAssertion}
      onClose={onClose}
      onConfirm={async () => {
        await setCaptureRestriction(notebook, view.capture.id, value, asserted ? await assertionNow(notebook) : null);
        onDone({ text: `${RESTRICTION_TEXT[value]}.` });
        onClose();
      }}
    >
      <p>Whether this is workplace material. Its photos and files are always kept at least as restricted as the capture.</p>
      <RestrictionField id="capture-restriction-value" current={current} value={value} onChange={setValue} asserted={asserted} onAsserted={setAsserted} what="capture" />
    </ActionDialog>
  );
}

export function CapturePage({ id, onDone }: { id: string; onDone: (m: Message, leave?: boolean) => void }) {
  const view = useLiveQuery(() => captureView(notebook, id), [id]);
  const location = useLocation();
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const uncertain = useLiveQuery(() => uncertaintiesFor(notebook, { kind: 'capture', id }), [id]);
  const disagreeFrom = typeof open === 'object' && open !== null && 'disagree' in open ? open.disagree : null;
  const others = useLiveQuery(async () => (disagreeFrom ? otherEvidenceFor(notebook, disagreeFrom.associationId) : []), [disagreeFrom?.associationId]);
  if (view === undefined) return null;
  if (view === null) return <p>This capture no longer exists.</p>;
  const c = view.capture;
  const setAside = c.status === 'set-aside';

  const act = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <article class="flow capture-page" aria-labelledby="capture-title">
      <header class="flow capture-page__head">
        <h2 id="capture-title" class="capture-page__title">
          {view.label}
        </h2>
        <p class="capture-page__meta text-muted">
          {c.origin === 'import' ? (
            <>
              Imported from <span class="capture-page__path">{c.sourcePath}</span>
              {c.capturedAt ? ` · captured ${capturedText(c.capturedAt)}` : ' · when it was captured isn’t known'}
              {c.fileModifiedAt ? ` · file last changed ${capturedText(c.fileModifiedAt)}` : ''}
            </>
          ) : (
            <>Captured {capturedText(c.capturedAt)}</>
          )}
          {setAside ? ' · set aside' : ''}
        </p>
        {isRestricted(c.restriction) && <p class="capture-page__mark">{RESTRICTION_TEXT[c.restriction]}</p>}
      </header>

      {c.body.trim() && <div class="capture-page__words">{c.body}</div>}
      {c.description.trim() && <p class="capture-page__description">{c.description}</p>}

      {view.media.length > 0 && (
        <section class="flow" aria-labelledby="capture-media-heading">
          <h3 class="section-label" id="capture-media-heading">
            Photos, recordings and files
          </h3>
          <div class="capture-media-list">
            {view.media.map((m) => (
              <CaptureMediaItem key={m.id} media={m} />
            ))}
          </div>
          <p class="text-muted">Kept as captured. Nothing reads or changes them.</p>
        </section>
      )}

      <section class="flow" aria-labelledby="capture-links-heading">
        <h3 class="section-label" id="capture-links-heading">
          Linked to
        </h3>
        {view.links.length === 0 ? (
          <p class="text-muted">Not linked to anything yet. That’s fine: it can stay as it is.</p>
        ) : (
          <ul class="capture-links" role="list">
            {view.links.map((l) => (
              <li key={linkKey(l)} class="capture-links__item">
                <span class="capture-links__what">
                  <span class="text-muted">{ROLE_TEXT[l.role]} </span>
                  {l.href ? <a href={l.href}>{l.name}</a> : <span>{l.name}</span>}
                  {l.revisionNumber !== null && <span class="text-muted"> · version {l.revisionNumber}</span>}
                  {l.element && <span class="text-muted"> · “{l.element}”</span>}
                  {l.part && <span class="text-muted"> · {l.part}</span>}
                  {l.now && <span class="capture-links__now text-muted">{sentence(evidenceNowText(l.now))}.</span>}
                  {l.outcome && <span class="capture-links__now">{sentence(OUTCOME_TEXT[l.outcome])}.</span>}
                </span>
                {l.role === 'evidence' && l.href && l.now?.state !== 'gone' && (
                  <span class="cluster capture-links__evidence">
                    <a class="button" href={`/library/edit/${l.id}?from=${l.associationId}`}>
                      Work from this<span class="visually-hidden"> in {l.name}</span>
                    </a>
                    <button type="button" class="button" data-variant="ghost" onClick={() => setOpen({ outcome: l })}>
                      Outcome…<span class="visually-hidden"> for {l.name}</span>
                    </button>
                    <button type="button" class="button" data-variant="ghost" onClick={() => setOpen({ disagree: l })}>
                      Disagrees with…<span class="visually-hidden"> other evidence for {l.name}</span>
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  class="button"
                  data-variant="ghost"
                  aria-label={`Unlink ${l.name}`}
                  onClick={() =>
                    void act(async () => {
                      const undo = await unlink(notebook, l.associationId);
                      onDone({ text: `Unlinked ${l.name}.`, undo: () => undoCaptureChange(notebook, undo) });
                    })
                  }
                >
                  Unlink
                </button>
              </li>
            ))}
          </ul>
        )}
        {view.linkedFrom.length > 0 && (
          <p class="text-muted">
            Other captures link here:{' '}
            {view.linkedFrom.map((l, i) => (
              <span key={l.associationId}>
                {i > 0 ? ', ' : ''}
                {l.href ? <a href={l.href}>{l.name}</a> : l.name}
              </span>
            ))}
          </p>
        )}
      </section>

      <UncertaintyList items={uncertain ?? []} id={`capture-${c.id}`} actions={uncertaintyActions(notebook)} onDone={onDone} showAbout />

      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster capture-page__actions">
        <button type="button" class="button" onClick={() => setOpen('evidence')}>
          Use as evidence for…
        </button>
        <button type="button" class="button" onClick={() => setOpen('recipe')}>
          New recipe from this…
        </button>
        <button type="button" class="button" onClick={() => setOpen('link')}>
          Link to…
        </button>
        <button type="button" class="button" onClick={() => setOpen('edit')}>
          Edit…
        </button>
        <button type="button" class="button" onClick={() => setOpen('uncertain')}>
          Not sure about…
        </button>
        <button type="button" class="button" onClick={() => setOpen('restriction')}>
          Workplace status…
        </button>
        <button
          type="button"
          class="button"
          onClick={() =>
            void act(async () => {
              await setCaptureStatus(notebook, c.id, setAside ? 'open' : 'set-aside');
              onDone({ text: setAside ? 'Back in the Inbox.' : 'Set aside. It’s kept, and can be brought back.', undo: () => setCaptureStatus(notebook, c.id, c.status) }, !setAside);
            })
          }
        >
          {setAside ? 'Bring back' : 'Set aside'}
        </button>
        <button type="button" class="button" data-variant="ghost" onClick={() => setOpen('delete')}>
          Delete…
        </button>
      </div>

      <LinkDialog open={open === 'link'} onClose={() => setOpen(null)} captureId={c.id} onDone={onDone} />
      <EvidenceDialog open={open === 'evidence'} onClose={() => setOpen(null)} captureId={c.id} onDone={onDone} />
      <NewRecipeDialog
        open={open === 'recipe'}
        onClose={() => setOpen(null)}
        capture={c}
        label={view.label}
        onMade={(made) => location.route(`/library/edit/${made.formulationId}?from=${made.associationId}`)}
      />
      <OutcomeDialog open={typeof open === 'object' && open !== null && 'outcome' in open} onClose={() => setOpen(null)} link={typeof open === 'object' && open !== null && 'outcome' in open ? open.outcome : null} onDone={onDone} />
      <DisagreeDialog
        open={disagreeFrom !== null}
        onClose={() => setOpen(null)}
        recipe={disagreeFrom?.name ?? ''}
        others={others}
        onRecord={async ({ associationIds, note }) => {
          const made = await recordDisagreement(notebook, { associationId: disagreeFrom!.associationId, formulationId: disagreeFrom!.id }, associationIds, note);
          onDone({ text: `Recorded: the evidence disagrees. It’s shown together here and on ${disagreeFrom!.name}, not settled.`, undo: async () => void (await deleteUncertainty(notebook, made)) });
          setOpen(null);
        }}
      />
      <RecordUncertaintyDialog
        open={open === 'uncertain'}
        onClose={() => setOpen(null)}
        intro="Note what you aren’t sure of in this capture. It’s kept with it, and asks nothing of you."
        onRecord={async ({ kind, note }) => {
          const made = await recordUncertainty(notebook, { kind, about: { kind: 'capture', id: c.id }, note });
          onDone({ text: 'Noted as uncertain. The capture is as it was.', undo: async () => void (await deleteUncertainty(notebook, made)) });
          setOpen(null);
        }}
      />
      <EditDialog open={open === 'edit'} onClose={() => setOpen(null)} view={view} onDone={onDone} />
      <RestrictionDialog open={open === 'restriction'} onClose={() => setOpen(null)} view={view} onDone={onDone} />
      <ActionDialog
        id="delete-capture"
        open={open === 'delete'}
        title="Delete this capture?"
        confirm="Delete"
        onClose={() => setOpen(null)}
        onConfirm={async () => {
          const undo = await deleteCapture(notebook, c.id);
          setOpen(null);
          onDone({ text: `Deleted “${view.label}”.`, undo: () => undoCaptureChange(notebook, undo) }, true);
        }}
      >
        <p>
          It goes with its {view.media.length ? 'photos, recordings and files, its ' : ''}links{uncertain?.some((u) => u.about.kind === 'capture') ? ' and what you noted as uncertain about it' : ''}. The recipes it was linked to don’t change. You can undo this straight away.
        </p>
      </ActionDialog>
    </article>
  );
}
