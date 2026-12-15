/**
 * From a capture to a recipe, on the capture's page (F3.4; GUS §39–§43):
 * keep it as evidence for a recipe's current version (a line or step, and
 * which part of the capture, if the chef says), start a new recipe from it,
 * or say what was done with a piece of evidence. Nothing here reads the
 * photo or the words for the chef, and nothing is merged: a probable repeat
 * is pointed out, never combined.
 */

import { useEffect, useState } from 'preact/hooks';
import { classificationsFrom, newRecipeFromCapture, recordOutcomeWithUndo, useAsEvidence } from '../../app/capture/interpret';
import { notebook } from '../../app/notebook';
import { unlink } from '../../data/captures';
import { currentElements, formulationsOf, type LinkedRecord } from '../../data/captureViews';
import { searchNotebook, type SearchResult } from '../../data/search';
import type { EvidenceOutcome } from '../../domain/capture/types';
import type { Restriction } from '../../domain/restriction/restriction';
import { readQuery } from '../../domain/search/rank';
import { readStored } from '../../platform/storage';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { ActionDialog, type Message } from '../../ui/primitives/Actions';
import { OUTCOME_CHOICES, outcomeDoneText, RESTRICTION_TEXT } from '../../ui/words';
import type { Capture } from '../../data/schema';

const kitchen = () => readStored<string | null>('kitchen', null);

/** Recipes search finds: preparations, and formulations (named with their preparation). */
async function findRecipes(text: string): Promise<SearchResult[]> {
  if (!readQuery(text)) return [];
  const view = await searchNotebook(notebook, text, { archived: false, kitchenId: kitchen() });
  if (!view) return [];
  const found = [...view.best, ...view.groups.flatMap((g) => g.results)].filter((r) => r.kind === 'preparation' || r.kind === 'formulation');
  // A formulation whose preparation was found too is chosen through it (the chef picks which recipe after).
  const preparations = new Set(found.filter((r) => r.kind === 'preparation').map((r) => `preparation:${r.recordId}`));
  return found.filter((r) => r.kind === 'preparation' || !preparations.has(r.opens)).slice(0, 10);
}

function recipeName(r: SearchResult): string {
  return r.kind === 'formulation' ? `${r.of ?? 'A preparation'}${r.name ? ` (${r.name})` : ''}` : r.name || 'Unnamed';
}

export function EvidenceDialog({ open, onClose, captureId, onDone }: { open: boolean; onClose: () => void; captureId: string; onDone: (m: Message) => void }) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [formulationId, setFormulationId] = useState<string | null>(null);
  const [elementId, setElementId] = useState('');
  const [part, setPart] = useState('');
  useEffect(() => {
    if (open) {
      setText('');
      setChosen(null);
      setFormulationId(null);
      setElementId('');
      setPart('');
    }
  }, [open]);
  const results = useLiveQuery(() => findRecipes(text), [text]);
  const pick = (results ?? []).find((r) => r.key === chosen) ?? null;
  // A preparation may have several formulations: the chef says which; one is chosen for them.
  const formulations = useLiveQuery(async () => {
    if (!pick) return [];
    if (pick.kind === 'formulation') return [{ id: pick.recordId, name: pick.name || 'Main recipe', hasVersion: true }];
    return formulationsOf(notebook, pick.recordId);
  }, [pick?.key]);
  useEffect(() => {
    if (formulations && formulations.length > 0 && !formulations.some((f) => f.id === formulationId)) setFormulationId(formulations[0]!.id);
    setElementId('');
  }, [formulations?.map((f) => f.id).join(',')]);
  const elements = useLiveQuery(async () => (formulationId ? currentElements(notebook, formulationId) : null), [formulationId]);
  const ready = Boolean(pick && formulationId && elements);
  return (
    <ActionDialog
      id="capture-evidence"
      open={open}
      title="Use as evidence for…"
      confirm="Keep as evidence"
      disabled={!ready}
      onClose={onClose}
      onConfirm={async () => {
        const id = await useAsEvidence(notebook, captureId, { formulationId: formulationId!, elementId: elementId || null, part: part.trim() || null });
        onDone({ text: `Kept as evidence for ${recipeName(pick!)}, version ${elements!.revisionNumber}. The recipe hasn’t changed.`, undo: async () => void (await unlink(notebook, id)) });
        onClose();
      }}
    >
      <p>Evidence is kept against the recipe’s current version, until you work it in, keep it separate or set it aside. The recipe doesn’t change.</p>
      <label for="evidence-search">
        Find the recipe
        <input id="evidence-search" class="input" type="search" value={text} autofocus onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} />
      </label>
      {(results ?? []).length > 0 && (
        <fieldset class="link-choices">
          <legend class="visually-hidden">Recipes found</legend>
          {(results ?? []).map((r) => (
            <label key={r.key} class="choice link-choices__option">
              <input type="radio" name="evidence-for" checked={chosen === r.key} onChange={() => setChosen(r.key)} />
              <span>{recipeName(r)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {readQuery(text) && results && results.length === 0 && <p class="text-muted">No recipe found with those words.</p>}
      {pick && formulations && formulations.length > 1 && (
        <label for="evidence-formulation">
          Which recipe for it
          <select id="evidence-formulation" class="input" value={formulationId ?? ''} onChange={(e) => setFormulationId((e.currentTarget as HTMLSelectElement).value)}>
            {formulations.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {pick && formulationId && elements === null && <p class="text-muted">That recipe has no version yet to keep evidence against. Link the capture to it instead.</p>}
      {elements && (
        <label for="evidence-element">
          About a line or step <span class="text-muted">(optional)</span>
          <select id="evidence-element" class="input" value={elementId} onChange={(e) => setElementId((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">The whole recipe</option>
            {elements.elements.map((el) => (
              <option key={el.id} value={el.id}>
                {el.kind === 'line' ? 'Ingredient: ' : 'Step '}
                {el.text}
              </option>
            ))}
          </select>
        </label>
      )}
      {pick && (
        <label for="evidence-part">
          Which part of this capture <span class="text-muted">(optional)</span>
          <input id="evidence-part" class="input" value={part} placeholder="For example: the second paragraph" onInput={(e) => setPart((e.currentTarget as HTMLInputElement).value)} />
        </label>
      )}
    </ActionDialog>
  );
}

/** The name a new recipe starts with: the capture's title, or its first line. */
function startingName(capture: Capture, label: string): string {
  return capture.title.trim() || (capture.body.trim() ? label : '');
}

export function NewRecipeDialog({ open, onClose, capture, label, onMade }: { open: boolean; onClose: () => void; capture: Capture; label: string; onMade: (made: { formulationId: string; associationId: string }) => void }) {
  const allowed = classificationsFrom(capture.restriction);
  const [name, setName] = useState('');
  const [classification, setClassification] = useState<Restriction>(capture.restriction);
  const [part, setPart] = useState('');
  useEffect(() => {
    if (open) {
      setName(startingName(capture, label));
      setClassification(capture.restriction);
      setPart('');
    }
  }, [open]);
  // Probable repeats: recipes already called something like this. Pointed out, never merged.
  // Matched by name or another name, not by what's in them: a recipe that uses shallots isn't a repeat of one called that.
  const repeats = useLiveQuery(async () => (await findRecipes(name)).filter((r) => r.kind === 'preparation' && r.reasons.some((x) => x.kind === 'name' || x.kind === 'alias')).slice(0, 3), [name]);
  return (
    <ActionDialog
      id="capture-new-recipe"
      open={open}
      title="New recipe from this"
      confirm="Make the recipe"
      disabled={!name.trim()}
      onClose={onClose}
      onConfirm={async () => {
        const made = await newRecipeFromCapture(notebook, capture.id, { name: name.trim(), classification, kitchenId: kitchen(), part: part.trim() || null });
        onClose();
        onMade(made);
      }}
    >
      <p>A new recipe with an empty draft, linked to this capture. You write it beside the capture; nothing is read from it for you.</p>
      <label for="new-recipe-name">
        Name
        <input id="new-recipe-name" class="input" value={name} autofocus onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
      </label>
      {repeats && repeats.length > 0 && (
        <div class="flow new-recipe__repeats" role="note">
          <p>Already in the notebook:</p>
          <ul role="list">
            {repeats.map((r) => (
              <li key={r.key}>
                <a href={r.href}>{recipeName(r)}</a>
              </li>
            ))}
          </ul>
          <p class="text-muted">If this is the same recipe, use the capture as evidence for it instead. A new recipe stays separate; nothing is merged.</p>
        </div>
      )}
      <fieldset class="flow">
        <legend>Workplace status</legend>
        <p class="text-muted">A recipe made from this capture is never less restricted than the capture ({RESTRICTION_TEXT[capture.restriction].toLowerCase()}).</p>
        {allowed.map((c) => (
          <label key={c} class="choice">
            <input type="radio" name="new-recipe-classification" checked={classification === c} onChange={() => setClassification(c)} />
            <span>{RESTRICTION_TEXT[c]}</span>
          </label>
        ))}
      </fieldset>
      <label for="new-recipe-part">
        Which part of this capture <span class="text-muted">(optional)</span>
        <input id="new-recipe-part" class="input" value={part} placeholder="For example: the left-hand page" onInput={(e) => setPart((e.currentTarget as HTMLInputElement).value)} />
      </label>
    </ActionDialog>
  );
}


export function OutcomeDialog({ open, onClose, link, onDone }: { open: boolean; onClose: () => void; link: LinkedRecord | null; onDone: (m: Message) => void }) {
  const [value, setValue] = useState<Exclude<EvidenceOutcome, 'pending'> | null>(null);
  useEffect(() => {
    if (open) setValue(link?.outcome && link.outcome !== 'pending' ? link.outcome : null);
  }, [open]);
  return (
    <ActionDialog
      id="capture-outcome"
      open={open}
      title="What happened with it?"
      confirm="Save"
      disabled={!value || !link || value === link.outcome}
      onClose={onClose}
      onConfirm={async () => {
        const done = await recordOutcomeWithUndo(notebook, link!.associationId, value!);
        onDone({ text: outcomeDoneText(value!, done.tightenedTo), undo: done.undo });
        onClose();
      }}
    >
      {link && <p>Evidence for {link.name}.</p>}
      <fieldset class="flow">
        <legend class="visually-hidden">Outcome</legend>
        {OUTCOME_CHOICES.map((o) => (
          <label key={o.value} class="choice">
            <input type="radio" name="capture-outcome" checked={value === o.value} onChange={() => setValue(o.value)} />
            <span>
              {o.label}
              <span class="choice__hint">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </ActionDialog>
  );
}
