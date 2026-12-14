/**
 * A preparation's own details, and archiving preparations and formulations
 * (W5.1, W5.2, W5.7).
 *
 * - Details…: name, other names, type and tags (types and tags are the chef's
 *   lists). Tap count: Details… 1, change, Save 1.
 * - Archive this formulation…: the plan first (where it is in force and by
 *   what, what the rules would give there without it, what else would change,
 *   which formulations and dishes follow it, any open draft). For each kitchen
 *   where it is in force the chef decides: keep it in force while archived,
 *   choose another, or leave it to the rules (whose outcome is shown, even
 *   "nothing in force"). Nothing is selected silently. Tap count: 2, plus one
 *   per kitchen where it is in force and the chef wants other than "keep".
 * - Archive preparation…: names its formulations (and open drafts) and asks
 *   whether to archive them too; if so, what is in force in each kitchen stays
 *   in force there, as the chef's choice. Tap count: 2 (3 with formulations).
 * - Restoring a formulation shows what it would change in force first.
 */

import { useEffect, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { archiveFormulation, archivePreparation, formulationArchivePlan, formulationRestorePlan, preparationArchivePlan, restoreFormulation, type FormulationArchivePlan, type InForceDecision, type PreparationArchivePlan, type RestorePlan } from '../../data/archive';
import { updatePreparation } from '../../data/culinary';
import type { InForce } from '../../domain/formulations/inForce';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';
import { ListValueField, splitNames, TagsField } from './Fields';
import { ActionDialog, errorText, type Message } from './RecordActions';

export function PreparationDetailsDialog(props: { open: boolean; onClose: () => void; preparation: { id: string; name: string; aliases: string[]; typeId: string | null; tags: { id: string }[] }; onDone: (m: Message) => void }) {
  const p = props.preparation;
  const [name, setName] = useState(p.name);
  const [aliases, setAliases] = useState(p.aliases.join(', '));
  const [typeId, setTypeId] = useState<string | null>(p.typeId);
  const [tagIds, setTagIds] = useState<string[]>(p.tags.map((t) => t.id));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!props.open) return;
    setName(p.name);
    setAliases(p.aliases.join(', '));
    setTypeId(p.typeId);
    setTagIds(p.tags.map((t) => t.id));
    setError(null);
  }, [props.open]);
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy="preparation-details-title">
      <h2 id="preparation-details-title">About {p.name}</h2>
      <label for="preparation-name">Name</label>
      <input id="preparation-name" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="preparation-aliases">Also called</label>
      <input id="preparation-aliases" class="input" value={aliases} placeholder="Other names, separated by commas" onInput={(e) => setAliases((e.currentTarget as HTMLInputElement).value)} />
      <ListValueField id="preparation-type" label="Type" list="preparation-types" value={typeId} onChange={setTypeId} />
      <TagsField id="preparation-tags" value={tagIds} onChange={setTagIds} />
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={props.onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          disabled={!name.trim()}
          onClick={async () => {
            try {
              await updatePreparation(notebook, p.id, { name, aliases: splitNames(aliases), typeId, tagIds });
              props.onClose();
              props.onDone({ text: 'Details saved.' });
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

/** What the rules give, in words. */
export function outcomeText(r: InForce, names: Record<string, string>): string {
  if (r.status === 'resolved') return `${names[r.formulationId] ?? 'another formulation'} would be in force${r.via === 'choice' ? ' (chosen)' : ' (the only one that can be)'}`;
  if (r.status === 'unresolved') return r.reason === 'several' ? 'nothing would be in force until you choose (more than one could be)' : 'nothing would be in force: none can be used automatically';
  return 'nothing would be in force: no formulation is left';
}

type Choice = 'keep' | 'rules' | string;

export function FormulationArchiveDialog(props: { open: boolean; onClose: () => void; formulationId: string; label: string; names: Record<string, string>; onDone: (m: Message) => void }) {
  const [plan, setPlan] = useState<FormulationArchivePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  useEffect(() => {
    if (!props.open) return;
    setPlan(null);
    setError(null);
    formulationArchivePlan(notebook, props.formulationId).then(
      (p) => {
        setPlan(p);
        setChoices(Object.fromEntries(p.servesIn.flatMap((s) => (s.contextId ? [[s.contextId, 'keep']] : []))));
      },
      (e) => setError(errorText(e)),
    );
  }, [props.open, props.formulationId]);
  const names = { ...props.names, ...Object.fromEntries((plan?.alternatives ?? []).map((a) => [a.id, a.name])) };
  return (
    <ActionDialog
      id="archive-formulation"
      open={props.open}
      onClose={props.onClose}
      title={`Archive the formulation “${props.label}”?`}
      confirm="Archive"
      disabled={!plan}
      onConfirm={async () => {
        if (!plan) return;
        const decisions: Record<string, InForceDecision> = {};
        for (const [k, c] of Object.entries(choices)) decisions[k] = c === 'keep' ? { keep: true } : c === 'rules' ? { rules: true } : { choose: c };
        await archiveFormulation(notebook, props.formulationId, decisions, plan.signature);
        props.onClose();
        props.onDone({ text: `${props.label} archived. Its revisions and history are kept.`, undo: () => restoreFormulation(notebook, props.formulationId) });
      }}
    >
      {error && <Notice tone="warning">{error}</Notice>}
      {!plan && !error && <p>Checking where it is used…</p>}
      {plan && (
        <>
          <p>Its revisions, history and sources are kept. It won’t be offered for new choices or references.</p>
          {(plan.draft.open || plan.draft.keptAlternatives > 0) && (
            <Notice tone="warning">
              {plan.draft.open ? 'It has a draft that isn’t adopted. ' : ''}
              {plan.draft.keptAlternatives > 0 ? `Another window kept ${plan.draft.keptAlternatives === 1 ? 'a version' : `${plan.draft.keptAlternatives} versions`} of the draft. ` : ''}
              They are kept with it, and come back if you restore it.
            </Notice>
          )}
          {plan.servesIn.length === 0 ? (
            <p>It isn’t in force anywhere, so nothing else changes.</p>
          ) : (
            <fieldset class="flow">
              <legend>It is in force {plan.servesIn.length === 1 ? 'here' : 'in these places'}. Archiving it never picks another on its own: decide for each.</legend>
              {plan.servesIn.map((s) =>
                s.contextId ? (
                  <div key={s.contextId} class="flow field-group">
                    <label for={`decide-${s.contextId}`}>
                      <strong>{s.kitchenName}</strong> ({s.via === 'choice' ? 'chosen' : 'the only one that can be'})
                    </label>
                    <select id={`decide-${s.contextId}`} class="select" value={choices[s.contextId] ?? 'keep'} onChange={(e) => setChoices({ ...choices, [s.contextId!]: (e.currentTarget as HTMLSelectElement).value })}>
                      <option value="keep">Keep it in force here while archived</option>
                      {plan.alternatives.map((a) => (
                        <option key={a.id} value={a.id}>
                          Use {a.name} here instead
                        </option>
                      ))}
                      <option value="rules">Leave it to the rules: {outcomeText(s.afterRules, names)}</option>
                    </select>
                  </div>
                ) : (
                  <p key="none">
                    <strong>With no kitchen chosen</strong> (your practice): that can’t hold a choice, so afterwards {outcomeText(s.afterRules, names)}.
                  </p>
                ),
              )}
            </fieldset>
          )}
          {plan.otherChanges.length > 0 && (
            <>
              <p>Elsewhere, without it:</p>
              <ul>
                {plan.otherChanges.map((c) => (
                  <li key={c.contextId ?? 'none'}>
                    {c.kitchenName ?? 'With no kitchen chosen'}: {outcomeText(c.after, names)}.
                  </li>
                ))}
              </ul>
            </>
          )}
          {plan.references.length > 0 && (
            <>
              <p>These use {plan.references.some((r) => !r.pinned) ? 'the preparation through the one in force' : 'it'}:</p>
              <ul>
                {plan.references.map((r) => (
                  <li key={`${r.kind}-${r.id}`}>
                    {r.name} ({r.kind === 'dish' ? 'dish' : 'preparation'}){r.pinned ? ', which names this formulation itself and keeps it' : ''}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </ActionDialog>
  );
}

export function FormulationRestoreDialog(props: { open: boolean; onClose: () => void; formulationId: string; label: string; names: Record<string, string>; onDone: (m: Message) => void }) {
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  useEffect(() => {
    if (props.open) formulationRestorePlan(notebook, props.formulationId).then(setPlan, () => setPlan({ changes: [] }));
  }, [props.open, props.formulationId]);
  return (
    <ActionDialog
      id="restore-formulation"
      open={props.open}
      onClose={props.onClose}
      title={`Restore the formulation “${props.label}”?`}
      confirm="Restore"
      disabled={!plan}
      onConfirm={async () => {
        await restoreFormulation(notebook, props.formulationId);
        props.onClose();
        props.onDone({ text: `${props.label} restored.` });
      }}
    >
      {!plan ? (
        <p>Checking…</p>
      ) : plan.changes.length === 0 ? (
        <p>Nothing in force changes.</p>
      ) : (
        <>
          <p>Restoring it changes what is in force:</p>
          <ul>
            {plan.changes.map((c) => (
              <li key={c.contextId ?? 'none'}>
                {c.kitchenName ?? 'With no kitchen chosen'}: {outcomeText(c.after, { ...props.names, [props.formulationId]: props.label })}.
              </li>
            ))}
          </ul>
        </>
      )}
    </ActionDialog>
  );
}

export function PreparationArchiveDialog(props: { open: boolean; onClose: () => void; preparationId: string; name: string; onDone: (m: Message) => void }) {
  const [plan, setPlan] = useState<PreparationArchivePlan | null>(null);
  const [withFormulations, setWithFormulations] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!props.open) return;
    setPlan(null);
    setError(null);
    setWithFormulations(false);
    preparationArchivePlan(notebook, props.preparationId).then(setPlan, (e) => setError(errorText(e)));
  }, [props.open, props.preparationId]);
  return (
    <ActionDialog
      id="archive-preparation"
      open={props.open}
      onClose={props.onClose}
      title={`Archive ${props.name}?`}
      confirm="Archive"
      disabled={!plan}
      onConfirm={async () => {
        if (!plan) return;
        await archivePreparation(notebook, props.preparationId, { withFormulations, signature: plan.signature });
        props.onClose();
        props.onDone({ text: `${props.name} archived${withFormulations ? ', with its formulations' : ''}.` });
      }}
    >
      {error && <Notice tone="warning">{error}</Notice>}
      {!plan && !error && <p>Checking where it is used…</p>}
      {plan && (
        <>
          <ul class="flow" role="list">
            <li>It stays in the notebook and reads in full, marked archived.</li>
            {plan.references.length > 0 && (
              <li>
                {plan.references.length === 1 ? plan.references[0]!.name : `The ${plan.references.length} formulations and dishes that use it`} keep{plan.references.length === 1 ? 's' : ''} it as it is.
              </li>
            )}
            <li>It won’t be offered for anything new.</li>
            <li>Restore brings it back whenever you need it.</li>
          </ul>
          {plan.formulations.length > 0 && (
            <label class="choice">
              <input type="checkbox" checked={withFormulations} onChange={(e) => setWithFormulations((e.currentTarget as HTMLInputElement).checked)} />
              <span>
                Archive its {plan.formulations.length === 1 ? 'formulation' : `${plan.formulations.length} formulations`} too ({plan.formulations.map((f) => f.name).join(', ')})
                <span class="choice__hint">
                  {plan.formulations.some((f) => f.draftOpen) ? 'Their drafts in progress are kept with them. ' : ''}
                  {plan.inForce.length > 0 ? `What is in force stays in force, recorded as your choice: ${plan.inForce.map((i) => `${i.formulationName} in ${i.kitchenName}`).join('; ')}. ` : ''}
                  {plan.endsWithoutKitchen ? `With no kitchen chosen, ${plan.endsWithoutKitchen} would no longer be in force (that can’t hold a choice).` : ''}
                </span>
              </span>
            </label>
          )}
        </>
      )}
    </ActionDialog>
  );
}
