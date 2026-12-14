/**
 * Creating, deriving and describing formulations (S2; GUS §14; D123, D130).
 *
 * - New preparation, and new formulation: one name, then D130's single question,
 *   "Does this formulation contain workplace material?", with "Not sure yet"
 *   already chosen. Nothing else is asked before editing.
 * - Derive: a copy or an adaptation of the formulation being read, as another
 *   formulation of this preparation or as a new, related but independent one.
 *   It keeps the restriction of what it came from (it can only be made stricter).
 * - Edit details: the independent dimensions of "About this formulation". None
 *   of them changes another, and none makes a revision. Loosening the workplace
 *   status is the chef's recorded assertion, and says so.
 * Dialogs hold the inputs; reading pages hold none.
 */

import { useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { assertionNow, createFormulation, createPreparation, deriveFormulation, type Classification } from '../../app/formulations/create';
import { setFormulationRestriction, updateFormulationAbout } from '../../data/culinary';
import { kitchensList } from '../../data/library';
import type { Formulation } from '../../data/schema';
import { isAtLeastAsStrict, type Restriction } from '../../domain/restriction/restriction';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice } from '../../ui/primitives/Page';
import { Dialog } from '../../ui/primitives/Dialog';
import { RESTRICTION_TEXT } from './words';

const CLASSIFICATION: [Classification, string, string][] = [
  ['workplace', 'Workplace material', 'A house recipe, or anything from a workplace.'],
  ['personal', 'Not workplace material', 'Says only that it isn’t workplace material: not who owns it, and not that it’s your own practice.'],
  ['unknown', 'Not sure yet', 'Treated as workplace material for anything leaving this device. You can decide later.'],
];

/** D130's question. "Not sure yet" is chosen until the chef chooses otherwise. */
export function WorkplaceQuestion({ value, onChange, kitchenName, what = 'formulation' }: { value: Classification; onChange: (c: Classification) => void; kitchenName: string | null; what?: string }) {
  return (
    <fieldset class="flow adopt-kind">
      <legend>Does this {what} contain workplace material?</legend>
      {CLASSIFICATION.map(([c, label, hint]) => (
        <label key={c} class="choice">
          <input type="radio" name="classification" checked={value === c} onChange={() => onChange(c)} />
          <span>
            <strong>{label}</strong>
            <span class="choice__hint">
              {hint}
              {c === 'workplace' && kitchenName ? ` It will be associated with ${kitchenName}; you can change that.` : ''}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function NewPreparationDialog({ open, onClose, kitchenId, kitchenName }: { open: boolean; onClose: () => void; kitchenId: string | null; kitchenName: string | null }) {
  const location = useLocation();
  const [name, setName] = useState('');
  const [classification, setClassification] = useState<Classification>('unknown');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName('');
      setClassification('unknown');
      setError(null);
    }
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-preparation-title">
      <h2 id="new-preparation-title">New preparation</h2>
      <label for="new-preparation-name">Name</label>
      <input id="new-preparation-name" class="input" value={name} placeholder="Burnt onion oil" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <WorkplaceQuestion value={classification} onChange={setClassification} kitchenName={kitchenName} />
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={!name.trim()}
          onClick={async () => {
            try {
              const { formulationId } = await createPreparation(notebook, { name, classification, kitchenId });
              onClose();
              location.route(`/library/edit/${formulationId}`);
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          Create and edit
        </button>
      </div>
    </Dialog>
  );
}

type NewKind = 'blank' | 'copy' | 'adaptation' | 'new-preparation';

/** Another formulation: blank, or derived from the one being read. */
export function NewFormulationDialog(props: { open: boolean; onClose: () => void; preparationId: string; preparationName: string; source: Formulation | null; kitchenId: string | null; kitchenName: string | null }) {
  const location = useLocation();
  const [kind, setKind] = useState<NewKind>(props.source ? 'adaptation' : 'blank');
  const [name, setName] = useState('');
  const [classification, setClassification] = useState<Classification>('unknown');
  const [stricter, setStricter] = useState<Restriction | ''>('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (props.open) {
      setKind(props.source ? 'adaptation' : 'blank');
      setName('');
      setClassification('unknown');
      setStricter('');
      setError(null);
    }
  }, [props.open]);
  const derived = kind !== 'blank';
  const inherited = props.source?.restriction ?? 'unknown';
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy="new-formulation-title">
      <h2 id="new-formulation-title">New formulation</h2>
      <fieldset class="flow adopt-kind">
        <legend>Start from</legend>
        {(
          [
            ['blank', 'Nothing: a blank formulation of ' + props.preparationName],
            ...(props.source
              ? ([
                  ['adaptation', 'An adaptation of the one you’re reading'],
                  ['copy', 'A copy of the one you’re reading'],
                  ['new-preparation', 'A new preparation based on this one (for example béarnaise from hollandaise)'],
                ] as [NewKind, string][])
              : []),
          ] as [NewKind, string][]
        ).map(([k, label]) => (
          <label key={k} class="choice">
            <input type="radio" name="new-kind" checked={kind === k} onChange={() => setKind(k)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <label for="new-formulation-name">{kind === 'new-preparation' ? 'Name of the new preparation' : 'Name (optional)'}</label>
      <input id="new-formulation-name" class="input" value={name} placeholder={kind === 'new-preparation' ? 'Béarnaise' : 'Lighter, for the bistro'} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
      {derived ? (
        <>
          <p>
            It keeps the workplace status of what it comes from: <strong>{RESTRICTION_TEXT[inherited]}</strong>. You can make it stricter, never looser.
          </p>
          {inherited !== 'workplace' && (
            <label>
              Workplace status
              <select class="select" value={stricter} onChange={(e) => setStricter((e.currentTarget as HTMLSelectElement).value as Restriction | '')}>
                <option value="">Keep: {RESTRICTION_TEXT[inherited]}</option>
                {(['unknown', 'workplace'] as Restriction[])
                  .filter((r) => r !== inherited && isAtLeastAsStrict(r, inherited))
                  .map((r) => (
                    <option key={r} value={r}>
                      {RESTRICTION_TEXT[r]}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <WorkplaceQuestion value={classification} onChange={setClassification} kitchenName={props.kitchenName} />
      )}
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={props.onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={kind === 'new-preparation' && !name.trim()}
          onClick={async () => {
            try {
              let formulationId: string;
              if (!derived || !props.source) formulationId = await createFormulation(notebook, props.preparationId, { name, classification, kitchenId: props.kitchenId });
              else
                formulationId = (
                  await deriveFormulation(notebook, props.source.id, {
                    relation: kind === 'copy' ? 'copy' : 'adaptation',
                    name: kind === 'new-preparation' ? '' : name,
                    ...(kind === 'new-preparation' ? { asPreparation: name } : {}),
                    ...(stricter ? { stricter } : {}),
                  })
                ).formulationId;
              props.onClose();
              location.route(`/library/edit/${formulationId}`);
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          Create and edit
        </button>
      </div>
    </Dialog>
  );
}

const TRI: [string, boolean | null, string][] = [
  ['', null, 'Not recorded'],
  ['yes', true, 'Yes'],
  ['no', false, 'No'],
];

/** "About this formulation", edited. Each dimension on its own; none makes a revision. */
export function AboutDialog({ open, onClose, formulation }: { open: boolean; onClose: () => void; formulation: Formulation }) {
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const [name, setName] = useState(formulation.name);
  const [note, setNote] = useState(formulation.note);
  const [kitchenId, setKitchenId] = useState(formulation.kitchenId ?? '');
  const [development, setDevelopment] = useState(formulation.development ?? '');
  const [practice, setPractice] = useState(formulation.personalPractice === true ? 'yes' : formulation.personalPractice === false ? 'no' : '');
  const [restriction, setRestriction] = useState<Restriction>(formulation.restriction);
  const [asserted, setAsserted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(formulation.name);
    setNote(formulation.note);
    setKitchenId(formulation.kitchenId ?? '');
    setDevelopment(formulation.development ?? '');
    setPractice(formulation.personalPractice === true ? 'yes' : formulation.personalPractice === false ? 'no' : '');
    setRestriction(formulation.restriction);
    setAsserted(false);
    setError(null);
  }, [open]);
  const loosening = !isAtLeastAsStrict(restriction, formulation.restriction);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="about-title">
      <h2 id="about-title">About this formulation</h2>
      <p class="text-muted">These describe the formulation. Changing them makes no new revision, and none of them changes another.</p>
      <label for="about-name">Name</label>
      <input id="about-name" class="input" value={name} placeholder="Leave empty to go by its kitchen" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
      <label>
        Kitchen
        <select class="select" value={kitchenId} onChange={(e) => setKitchenId((e.currentTarget as HTMLSelectElement).value)}>
          <option value="">No kitchen</option>
          {(kitchens ?? []).map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Workplace status
        <select class="select" value={restriction} onChange={(e) => setRestriction((e.currentTarget as HTMLSelectElement).value as Restriction)}>
          {(['workplace', 'unknown', 'personal'] as Restriction[]).map((r) => (
            <option key={r} value={r}>
              {RESTRICTION_TEXT[r]}
            </option>
          ))}
        </select>
      </label>
      {loosening && (
        <label class="choice">
          <input type="checkbox" checked={asserted} onChange={(e) => setAsserted((e.currentTarget as HTMLInputElement).checked)} />
          <span>
            I’m recording that this is {RESTRICTION_TEXT[restriction].toLowerCase()}.
            <span class="choice__hint">This is your assertion, kept with the formulation. It doesn’t establish ownership or rights.</span>
          </span>
        </label>
      )}
      <label>
        Your personal practice
        <select class="select" value={practice} onChange={(e) => setPractice((e.currentTarget as HTMLSelectElement).value)}>
          {TRI.map(([value, , label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Development
        <select class="select" value={development} onChange={(e) => setDevelopment((e.currentTarget as HTMLSelectElement).value)}>
          <option value="">Not recorded</option>
          <option value="established">Established</option>
          <option value="experimental">Experimental</option>
        </select>
      </label>
      <label for="about-note">Note</label>
      <textarea id="about-note" class="input" rows={3} value={note} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={loosening && !asserted}
          onClick={async () => {
            try {
              await updateFormulationAbout(notebook, formulation.id, {
                name,
                note,
                kitchenId: kitchenId || null,
                development: (development || null) as Formulation['development'],
                personalPractice: TRI.find(([v]) => v === practice)![1],
              });
              if (restriction !== formulation.restriction) await setFormulationRestriction(notebook, formulation.id, restriction, loosening ? await assertionNow(notebook) : null);
              onClose();
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          Save details
        </button>
      </div>
    </Dialog>
  );
}
