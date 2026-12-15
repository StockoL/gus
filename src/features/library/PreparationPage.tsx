/**
 * A preparation, read (S1; composition approved at S1.1, D125):
 * - identity first: name, then one summary line (yield, what's in force here);
 * - formulations as a compact chooser: the name, then only what tells it apart,
 *   beneath it; the one in force carries a badge and the one being read is the
 *   selected row; the full metadata is in one "About this formulation" disclosure;
 * - an unresolved formulation in force is stated plainly; a choice the v7
 *   upgrade made (D169) says so, and is never shown as the chef's;
 * - the recipe as ingredients and method, side by side where the record is wide
 *   enough (a container query in library.css), quantities set apart from units.
 * Reading pages hold no inputs.
 *
 * S2 adds the ways into development, all leading off the page (reading pages
 * hold no inputs): Edit (the whole formulation, or one section), a "Draft not
 * adopted" notice, restore and compare in the history, new and derived
 * formulations, and editing "About this formulation".
 *
 * W5: the preparation's details (name, other names, type, tags), archiving
 * and restoring the preparation and the formulation being read (with the
 * in-force decision, PreparationDialogs.tsx), and deleting either when nothing
 * relates to it. Archived ones say so first, and still read in full.
 *
 * Working quantities (F2-S): shortcuts, Scale… and the kept scale, in Scaling.tsx.
 *
 * Tap counts: open a preparation from the Library list = 1; scale ×2 = +1;
 * see what's in a nested preparation = +1; choose the formulation in force = +1;
 * "About this formulation" = +1 when wanted; Edit = +1; details = 1 + changes + 1;
 * archive a formulation = 2 (+1 per kitchen decided otherwise than "keep");
 * archive the preparation = 2 (3 with its formulations); restore = 1 or 2; delete = 2.
 */

import { useState } from 'preact/hooks';
import { restorePreparation } from '../../data/archive';
import { notebook } from '../../app/notebook';
import { restoreRevision } from '../../app/formulations/adopt';
import { chooseFormulation, clearFormulationChoice } from '../../data/culinary';
import { preparationView, type FormulationSummary } from '../../data/library';
import { isOperational } from '../../domain/formulations/inForce';
import { displayQuantity, scaleLine } from '../../domain/quantity/format';
import { formulationScale, useScaleChanges } from '../../app/scaling/workingQuantities';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Icon } from '../../ui/primitives/Icon';
import { Notice } from '../../ui/primitives/Page';
import { AllergenSummary } from './AllergenSummary';
import { AboutDialog, NewFormulationDialog } from './FormulationDialogs';
import { FormulationArchiveDialog, FormulationRestoreDialog, PreparationArchiveDialog, PreparationDetailsDialog } from './PreparationDialogs';
import { ArchivedNotice, DeleteDialog, leaveMessage, MessageNotice, SectionHead, useSectionEditing, type Message } from './RecordActions';
import { GuidanceSections, MethodSteps } from './Reading';
import { allLines, lineReading, type WalkedLine } from '../../domain/formulations/walk';
import { ScaleControls, ScaleStatus } from './Scaling';
import { CHANGE_KIND_LONG, CHANGE_KIND_TEXT, formatDate, PERSONAL_PRACTICE_TEXT, RESTRICTION_TEXT, SCALE_NOTE_TEXT, UNSCALED_TEXT } from './words';

/**
 * "200g" → 200 and g; "1½ l" → 1½ and l; "6 cloves" → 6 and cloves. For typography only:
 * the text read aloud and copied stays the stored expression.
 */
export function splitQuantity(display: string): { amount: string; unit: string } | null {
  const m = /^((?:approx\s+)?[\d½¼¾⅓⅔⅛.,–-]+(?:\s*[–-]\s*[\d½¼¾⅓⅔⅛.,]+)?)\s*(.*)$/.exec(display);
  return m ? { amount: m[1]!, unit: m[2] ?? '' } : null;
}

function Quantity({ display }: { display: string }) {
  const text = display === 'not recorded' ? '—' : display;
  const parts = splitQuantity(text);
  if (!parts || !parts.unit) return <>{text}</>;
  return (
    <>
      <span class="quantity__amount">{parts.amount}</span>
      <span class="quantity__unit">{parts.unit}</span>
    </>
  );
}

/**
 * Ingredient lines with their working quantities. `scaled`: the recipe is at
 * working quantities, so each line also says what was written where it differs.
 */
export function LineRows({ lines, names, depth = 0, scaled = false }: { lines: readonly WalkedLine[]; names: Record<string, string>; depth?: number; scaled?: boolean }) {
  return (
    <>
      {lines.map((walked) => {
        const t = walked.line.target;
        const name = t.kind === 'unresolved' ? t.text || 'Not linked to an ingredient' : (names[t.kind === 'ingredient' ? t.ingredientId : t.preparationId] ?? 'Missing');
        const href = t.kind === 'ingredient' ? `/library/ingredient/${t.ingredientId}` : t.kind === 'preparation' ? `/library/preparation/${t.preparationId}` : null;
        const note = walked.unscaled ? UNSCALED_TEXT[walked.unscaled] : walked.working.note ? SCALE_NOTE_TEXT[walked.working.note] : '';
        // Asked only while open: a chosen "amount measured" answers it (S2.1).
        const uncertain = walked.line.basis === null && walked.line.uncertainties.some((u) => u.kind === 'ambiguous-basis') ? 'measured before or after preparing? not recorded' : '';
        const nested = walked.nested;
        const asWritten = scaled ? displayQuantity(lineReading(walked.line)) : '';
        const writtenNote = scaled && asWritten !== walked.working.display && asWritten !== 'not recorded' ? `${asWritten} as written` : '';
        return (
          <li key={walked.path.join('/')} class="recipe-line" data-depth={depth}>
            <span class="recipe-line__quantity">
              <Quantity display={walked.working.display} />
            </span>
            <span class="recipe-line__what">
              {href ? <a href={href}>{name}</a> : <span>{name}</span>}
              {walked.line.qualifier && <span class="recipe-line__qualifier">, {walked.line.qualifier}</span>}
              {walked.line.state && <span class="recipe-line__state">, {walked.line.state}</span>}
              {[writtenNote, note, uncertain].filter(Boolean).map((n) => (
                <span key={n} class="recipe-line__note">
                  {n}
                </span>
              ))}
              {nested && nested.status !== 'resolved' && (
                <span class="recipe-line__note recipe-line__note--limit">
                  {nested.status === 'unresolved' ? 'formulation not chosen for this kitchen' : nested.status === 'cycle' ? `uses itself (${nested.trail.join(' → ')})` : nested.status === 'none' ? 'no formulation recorded' : 'nothing recorded'}
                </span>
              )}
              {nested && nested.status === 'resolved' && nested.lines.length > 0 && (
                <details class="recipe-line__nested">
                  <summary>What goes in{nested.factor !== null ? '' : ` (${UNSCALED_TEXT[nested.unscaled ?? 'quantity-not-calculable']})`}</summary>
                  <ul class="recipe-lines" role="list">
                    <LineRows lines={nested.lines} names={names} depth={depth + 1} />
                  </ul>
                </details>
              )}
            </span>
          </li>
        );
      })}
    </>
  );
}

/** The name a formulation goes by. */
function labelOf(s: FormulationSummary): string {
  return s.formulation.name || s.kitchenName || (s.formulation.personalPractice === true ? 'Your practice' : 'Formulation');
}

/** Only what tells this formulation apart from the others, in a few words. */
function distinguishing(s: FormulationSummary, all: FormulationSummary[]): string {
  const f = s.formulation;
  const parts: string[] = [];
  if (s.kitchenName && labelOf(s) !== s.kitchenName) parts.push(s.kitchenName);
  if (!s.kitchenName && all.some((o) => o.kitchenName)) parts.push('No kitchen');
  if (f.personalPractice === true && labelOf(s) !== 'Your practice') parts.push('your practice');
  if (f.development === 'experimental') parts.push('experimental');
  if (!f.adoptedRevisionId) parts.push('no adopted revision');
  if (f.derivedFrom) parts.push('a copy');
  if (f.archivedAt) parts.push('archived');
  return parts.join(' · ');
}

export function PreparationPage({ id, kitchenId, kitchenName, query }: { id: string; kitchenId: string | null; kitchenName: string | null; query: Record<string, string> }) {
  // The kept working-quantity intention (F2-S): re-read when it changes here or in another window.
  const scaleVersion = useScaleChanges();
  const view = useLiveQuery(() => preparationView(notebook, id, kitchenId, { formulationId: query.f ?? null, revisionId: query.r ?? null, scaleOf: formulationScale }), [id, kitchenId, query.f, query.r, scaleVersion]);
  const [message, setMessage] = useState<Message | null>(null);
  const setStatus = (text: string) => setMessage({ text });
  const [dialog, setDialog] = useState<'new' | 'about' | 'details' | 'archive' | 'archive-formulation' | 'restore-formulation' | 'delete' | 'delete-formulation' | null>(null);
  const [editingFormulations, setEditingFormulations] = useSectionEditing(id);
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This preparation isn’t in the notebook.</Notice>;

  const reading = view.reading;
  const here = (params: Record<string, string | number | null>) => {
    const next = { f: query.f ?? null, r: query.r ?? null, ...params };
    const search = Object.entries(next)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
    return `/library/preparation/${id}${search ? `?${search}` : ''}`;
  };
  const inForceId = view.inForce.status === 'resolved' ? view.inForce.formulationId : null;
  const inForce = view.formulations.find((s) => s.formulation.id === inForceId) ?? null;
  const choose = async () => {
    if (!kitchenId || !reading) return;
    await chooseFormulation(notebook, kitchenId, id, reading.formulation.id);
    setStatus(`In force in ${kitchenName} from now on.`);
  };
  const yieldReading = view.revision?.yield ? { name: '', state: null, basis: null, quantity: view.revision.yield.quantity, reference: null, uncertainties: [] } : null;
  const applied = view.scale?.status === 'applied' ? view.scale : null;
  const yieldWritten = yieldReading ? displayQuantity(yieldReading) : null;
  // At working quantities the yield is worked out too, beside what was written.
  const yieldWorking = yieldReading && applied ? scaleLine(yieldReading, applied.factor).display : null;
  const yieldText = yieldWorking && yieldWorking !== yieldWritten ? `${yieldWorking} at working quantities (${yieldWritten} as written)` : yieldWritten;
  const several = view.formulations.length > 1;
  // An archived formulation kept in force says so here too: archived, not retired (W7b §10), and,
  // after review, in words that say it's still in use rather than relying on the archive mark.
  const archivedInForce = inForce?.formulation.archivedAt ? ' (archived, still in use)' : '';
  const summary = [
    yieldText ? `Makes ${yieldText}` : null,
    kitchenName
      ? inForce
        ? several
          ? `In force in ${kitchenName}: ${labelOf(inForce) === kitchenName ? 'its own formulation' : labelOf(inForce)}${archivedInForce}`
          : `In force in ${kitchenName}${archivedInForce}`
        : `Nothing in force in ${kitchenName} yet`
      : null,
  ].filter(Boolean);
  const f = reading?.formulation;
  const formulationNames = Object.fromEntries(view.formulations.map((s) => [s.formulation.id, labelOf(s)]));
  const editHref = (section?: string) => (f ? `/library/edit/${f.id}${section ? `#${section}` : ''}` : '#');
  const chosenHere = view.inForce.status === 'resolved' && view.inForce.via === 'choice' && inForceId === f?.id;
  const directLines = view.revision?.content.groups.flatMap((g) => g.lines) ?? [];
  // Lines whose working quantity is a matter of judgement: adjusted, fixed, not scalable, to taste, or not worked out.
  const needJudgement = applied && view.walk ? [...allLines(view.walk.lines)].filter((l) => l.unscaled || (l.working.note && l.working.note !== 'follows-reference')).length : 0;
  const restore = async () => {
    if (!f || !view.revision) return;
    await restoreRevision(notebook, f.id, view.revision.id);
    setStatus(`Revision ${view.revision.number} restored as a new revision. The history is unchanged.`);
  };

  return (
    <article class="flow record" aria-labelledby="record-name">
      <header class="record__header">
        <p class="record__kind">Preparation{view.preparation.type ? ` · ${view.preparation.type}` : ''}</p>
        <h2 id="record-name" class="record__name">
          {view.preparation.name}
        </h2>
        {view.preparation.aliases.length > 0 && <p class="text-muted">Also called {view.preparation.aliases.join(', ')}</p>}
        {view.preparation.tags.length > 0 && <p class="text-muted">Tags: {view.preparation.tags.map((t) => t.value).join(', ')}</p>}
        {summary.length > 0 && <p class="record__summary">{summary.join(' · ')}</p>}
        {f && (
          <p class="record__actions cluster">
            <a class="button" href={editHref()}>
              {view.draft ? 'Continue editing' : 'Edit'}
            </a>
          </p>
        )}
      </header>
      {view.preparation.archivedAt && (
        <ArchivedNotice
          what="preparation"
          archivedAt={view.preparation.archivedAt}
          onRestore={async () => {
            const { formulationsRestored } = await restorePreparation(notebook, id);
            setStatus(`Restored${formulationsRestored ? `, with the ${formulationsRestored === 1 ? 'formulation' : `${formulationsRestored} formulations`} archived with it` : ''}.`);
          }}
        />
      )}
      {f?.archivedAt && !view.preparation.archivedAt && (
        <Notice tone="info">
          <strong>This formulation is archived.</strong> It still reads in full{inForceId === f.id && kitchenName ? `, and stays in force in ${kitchenName} by your choice` : ''}.{' '}
          <button type="button" class="button" onClick={() => setDialog('restore-formulation')}>
            Restore…
          </button>
        </Notice>
      )}
      {view.draft && f && (
        <Notice tone="info">
          <strong>Draft in progress.</strong> Changes saved {formatDate(view.draft.updatedAt)} aren’t part of the recipe until you adopt them. <a href={editHref()}>Continue editing</a>
          {view.draft.baseRevisionId && (
            <>
              {' · '}
              <a href={`/library/compare?a=r:${view.draft.baseRevisionId}&b=d:${f.id}`}>Compare with the recipe</a>
            </>
          )}
        </Notice>
      )}

      <section class="flow formulations" aria-labelledby="formulations">
        <SectionHead id="formulations" title={several ? `Formulations · ${view.formulations.length}` : 'Formulation'} what={several ? 'the formulations' : 'the formulation'} editing={editingFormulations} onEditing={setEditingFormulations} />
        {view.formulations.length === 0 && <p>No formulation recorded yet.</p>}
        <ul class="formulation-list" role="list">
          {view.formulations.map((s) => {
            const isReading = reading?.formulation.id === s.formulation.id;
            const facts = distinguishing(s, view.formulations);
            return (
              <li key={s.formulation.id}>
                <a class="formulation-card" href={here({ f: s.formulation.id, r: null })} aria-current={isReading ? 'true' : undefined}>
                  <span class="formulation-card__name">{labelOf(s)}</span>
                  {facts && <span class="formulation-card__facts">{facts}</span>}
                  {several && inForceId === s.formulation.id && kitchenName && (
                    <span class="formulation-card__badge">
                      <Icon name="check" />
                      In force in {kitchenName}
                      {s.formulation.archivedAt ? ' · archived, still in use' : ''}
                    </span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
        {view.inForce.status === 'unresolved' && (
          <Notice tone="warning">
            {!kitchenName ? (
              'Choose a kitchen to see which formulation is in force.'
            ) : (
              <>
                <strong>Not in force in {kitchenName}.</strong>{' '}
                {view.inForce.reason === 'several'
                  ? 'More than one could be: choose one.'
                  : view.inForce.candidates.length > 0
                    ? 'None can be used here automatically: choose one to use it here.'
                    : 'None has an adopted revision yet.'}
              </>
            )}
          </Notice>
        )}
        {kitchenId && reading && inForceId !== reading.formulation.id && isOperational(reading.formulation) && (
          <p class="formulations__action">
            <button type="button" class="button" data-variant="primary" onClick={() => void choose()}>
              Use this one in {kitchenName}
            </button>
          </p>
        )}
        {kitchenId && reading && !isOperational(reading.formulation) && !reading.formulation.archivedAt && (
          <p class="text-muted">This formulation can be read, but it can’t be used in {kitchenName} until a revision of it is adopted.</p>
        )}
        {chosenHere && kitchenId && view.choiceMadeBy === 'upgrade' && (
          <div class="flow">
            <p class="text-muted">
              Kept in force in {kitchenName} by an update to Gus, so it stayed as it was when an older rule was retired. You haven’t chosen it.
            </p>
            <p>
              <button type="button" class="button" data-variant="ghost" onClick={() => void choose()}>
                Choose this one for {kitchenName}
              </button>
            </p>
          </div>
        )}
        {chosenHere && kitchenId && (
          <p>
            <button
              type="button"
              class="button"
              data-variant="ghost"
              onClick={async () => {
                await clearFormulationChoice(notebook, kitchenId, id);
                setStatus(`No longer chosen for ${kitchenName}. The usual rules apply again.`);
              }}
            >
              {view.choiceMadeBy === 'upgrade' ? `Stop using this one in ${kitchenName}` : `Stop choosing this one in ${kitchenName}`}
            </button>
          </p>
        )}
        {/* Managing formulations is authoring: shown by the section's Edit, so reading stays clear (W7b);
            with none yet, making one is offered straight away. */}
        {(editingFormulations || view.formulations.length === 0) && (
          <p class="cluster">
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('new')}>
              New formulation…
            </button>
            {f && (
              <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('about')}>
                Edit details…
              </button>
            )}
            {f && !f.archivedAt && (
              <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive-formulation')}>
                Archive this formulation…
              </button>
            )}
            {f && (
              <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete-formulation')}>
                Delete this formulation…
              </button>
            )}
          </p>
        )}
        <MessageNotice message={message} onDone={() => setMessage(null)} />
        {reading && f && (
          <details class="formulation-about">
            <summary>About this formulation</summary>
            <dl class="formulation-about__list">
              <dt>Kitchen</dt>
              <dd>{reading.kitchenName ?? 'No kitchen'}</dd>
              <dt>Workplace status</dt>
              <dd>{RESTRICTION_TEXT[f.restriction]}</dd>
              <dt>Personal practice</dt>
              <dd>{f.personalPractice === true ? PERSONAL_PRACTICE_TEXT.yes : f.personalPractice === false ? PERSONAL_PRACTICE_TEXT.no : 'Not recorded'}</dd>
              <dt>Development</dt>
              <dd>{f.development === 'experimental' ? 'Experimental' : f.development === 'established' ? 'Established' : 'Not recorded'}</dd>
              {reading.sources.length > 0 && (
                <>
                  <dt>Source</dt>
                  <dd>{reading.sources.map((src) => (src.note ? `${src.title}. ${src.note}` : src.title)).join('; ')}</dd>
                </>
              )}
              {reading.labels.length > 0 && (
                <>
                  <dt>Labels</dt>
                  <dd>{reading.labels.join(', ')}</dd>
                </>
              )}
              {f.derivedFrom && (
                <>
                  <dt>Derivation</dt>
                  <dd>A copy of another formulation</dd>
                </>
              )}
            </dl>
          </details>
        )}
      </section>

      {reading && view.revision && (
        <section class="flow recipe" aria-labelledby="recipe">
          <div class="recipe__head">
            <h3 id="recipe" class="section-label">
              Recipe
            </h3>
            {f && (
              <ScaleControls formulationId={f.id} revisionId={view.revision.id} scale={view.scale} lines={directLines} names={view.names} recipeYield={view.revision.yield} weights={view.weights} />
            )}
          </div>
          {f && (
            <ScaleStatus
              formulationId={f.id}
              revisionId={view.revision.id}
              scale={view.scale}
              lines={directLines}
              names={view.names}
              revisionNumber={(rid) => reading.revisions.find((r) => r.id === rid)?.number ?? null}
              needJudgement={needJudgement}
              recipeYield={view.revision.yield}
              weights={view.weights}
            />
          )}
          {!view.isAdoptedRevision &&
            (reading.formulation.adoptedRevisionId ? (
              <Notice tone="info">
                You’re reading revision {view.revision.number}, an earlier one. <a href={here({ r: null })}>Read the current one</a> ·{' '}
                <a href={`/library/compare?a=r:${view.revision.id}&b=r:${reading.formulation.adoptedRevisionId}`}>Compare with the current one</a>{' '}
                <button type="button" class="button" data-variant="ghost" onClick={() => void restore()}>
                  Restore this revision
                </button>
              </Notice>
            ) : (
              <Notice tone="info">No revision of this formulation is adopted. You’re reading revision {view.revision.number}, as saved.</Notice>
            ))}
          {view.revision.yield?.provenance === 'mep-variation-level' && <p class="recipe__note">Yield recorded for the recipe as a whole rather than this revision.</p>}
          <div class="recipe__body">
            <div class="recipe__ingredients">
              <h4 class="recipe__label">
                Ingredients{' '}
                <a class="recipe__edit" href={editHref('ingredients')}>
                  Edit<span class="visually-hidden"> ingredients</span>
                </a>
              </h4>
              {view.walk && view.walk.lines.length > 0 ? (
                <ul class="recipe-lines" role="list" aria-label="Ingredients">
                  <LineRows lines={view.walk.lines} names={view.names} scaled={Boolean(applied)} />
                </ul>
              ) : (
                <p>No ingredients recorded.</p>
              )}
            </div>
            <div class="recipe__method">
              <h4 class="recipe__label">
                Method{' '}
                <a class="recipe__edit" href={editHref('method')}>
                  Edit<span class="visually-hidden"> method</span>
                </a>
              </h4>
              {view.revision.content.steps.length > 0 ? <MethodSteps steps={view.revision.content.steps} /> : <p>No method recorded.</p>}
              <GuidanceSections content={view.revision.content} />
            </div>
          </div>
        </section>
      )}

      {reading && !view.revision && (
        <section class="flow" aria-labelledby="recipe">
          <h3 id="recipe" class="section-label">
            Recipe
          </h3>
          <p>Nothing has been recorded for this formulation yet.</p>
          {f && (
            <p>
              <a class="button" href={editHref()}>
                Start writing it
              </a>
            </p>
          )}
        </section>
      )}

      {view.allergens && (
        <section class="flow" aria-labelledby="allergens">
          <h3 id="allergens" class="section-label">
            Allergens{kitchenName ? ` in ${kitchenName}` : ''}
          </h3>
          <AllergenSummary allergens={view.allergens} />
        </section>
      )}

      {reading && reading.revisions.length > 0 && (
        <section class="flow" aria-labelledby="history">
          <h3 id="history" class="section-label">
            Revisions
          </h3>
          <ul class="history-list" role="list">
            {reading.revisions.map((r) => (
              <li key={r.id}>
                <a href={here({ r: r.id === reading.formulation.adoptedRevisionId ? null : r.id })} aria-current={view.revision?.id === r.id ? 'true' : undefined}>
                  Revision {r.number}
                </a>{' '}
                · <span title={CHANGE_KIND_LONG[r.changeKind]}>{CHANGE_KIND_TEXT[r.changeKind]}</span> · {formatDate(r.adoptedAt)}
                {r.id === reading.formulation.adoptedRevisionId ? ' · current' : ''}
                {r.changeNote ? ` · ${r.changeNote}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.usedIn.length > 0 && (
        <section class="flow" aria-labelledby="used-in">
          <h3 id="used-in" class="section-label">
            Used in
          </h3>
          <ul class="link-list" role="list">
            {view.usedIn.map((u) => (
              <li key={`${u.kind}-${u.id}`}>
                <a href={u.kind === 'dish' ? `/library/dish/${u.id}` : `/library/preparation/${u.preparationId}`}>{u.name}</a>
                {u.archived && <span class="recipe-line__note">archived</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="flow" aria-labelledby="this-preparation">
        <h3 id="this-preparation" class="section-label">
          This preparation
        </h3>
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('details')}>
            Name, type and tags…
          </button>
          {!view.preparation.archivedAt && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive')}>
              Archive…
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete')}>
            Delete…
          </button>
        </p>
      </section>

      {view.formulations.length > 1 && reading && (
        <p>
          <a href={`/library/compare?a=f:${view.formulations.find((x) => x.formulation.id !== reading.formulation.id)!.formulation.id}&b=f:${reading.formulation.id}`}>Compare formulations</a>
        </p>
      )}

      <NewFormulationDialog open={dialog === 'new'} onClose={() => setDialog(null)} preparationId={id} preparationName={view.preparation.name} source={f ?? null} kitchenId={kitchenId} kitchenName={kitchenName} />
      {f && <AboutDialog open={dialog === 'about'} onClose={() => setDialog(null)} formulation={f} />}
      <PreparationDetailsDialog open={dialog === 'details'} onClose={() => setDialog(null)} preparation={view.preparation} onDone={setMessage} />
      <PreparationArchiveDialog open={dialog === 'archive'} onClose={() => setDialog(null)} preparationId={id} name={view.preparation.name} onDone={setMessage} />
      <DeleteDialog open={dialog === 'delete'} onClose={() => setDialog(null)} kind="preparations" id={id} name={view.preparation.name} after="/library" onDeleted={leaveMessage} onArchiveInstead={view.preparation.archivedAt ? undefined : () => setDialog('archive')} />
      {f && reading && (
        <>
          <FormulationArchiveDialog open={dialog === 'archive-formulation'} onClose={() => setDialog(null)} formulationId={f.id} label={labelOf(reading)} names={formulationNames} onDone={setMessage} />
          <FormulationRestoreDialog open={dialog === 'restore-formulation'} onClose={() => setDialog(null)} formulationId={f.id} label={labelOf(reading)} names={formulationNames} onDone={setMessage} />
          <DeleteDialog
            open={dialog === 'delete-formulation'}
            onClose={() => setDialog(null)}
            kind="formulations"
            id={f.id}
            name={labelOf(reading)}
            after={`/library/preparation/${id}`}
            onDeleted={setMessage}
            onArchiveInstead={f.archivedAt ? undefined : () => setDialog('archive-formulation')}
          />
        </>
      )}

    </article>
  );
}
