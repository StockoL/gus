/**
 * Uncertainty and disagreeing evidence on a recipe (F3-C; GUS §43–44, D176):
 * every one recorded about any of the preparation's formulations, with the
 * pieces of evidence that disagree shown together. The chef can note what
 * isn't certain about the recipe, or a line or step of its current version.
 *
 * Recorded by hand only. A line with no amount and a yield not recorded
 * already show on the recipe itself, so they aren't offered again here.
 */

import { useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { uncertaintyActions } from '../../app/capture/uncertain';
import { currentElements, formulationsOf, uncertaintiesFor } from '../../data/captureViews';
import { deleteUncertainty, recordUncertainty } from '../../data/uncertainties';
import type { UncertaintyKind } from '../../domain/capture/types';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { RecordUncertaintyDialog, UncertaintyList } from '../../ui/compositions/Uncertainties';
import type { Message } from '../../ui/primitives/Actions';
import { UNCERTAINTY_CHOICES } from '../../ui/words';

/** What a recipe already shows by itself is not recorded twice. */
const RECIPE_KINDS: UncertaintyKind[] = UNCERTAINTY_CHOICES.map((c) => c.value).filter((k) => k !== 'missing-quantity' && k !== 'unknown-yield');

export function RecipeUncertainties({ preparationId, formulationId, onDone }: { preparationId: string; formulationId: string | null; onDone: (m: Message) => void }) {
  const items = useLiveQuery(() => uncertaintiesFor(notebook, { kind: 'preparation', id: preparationId }), [preparationId]);
  const formulations = useLiveQuery(async () => (await formulationsOf(notebook, preparationId)).filter((f) => f.hasVersion), [preparationId]);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const target = formulations?.find((f) => f.id === chosen)?.id ?? formulations?.find((f) => f.id === formulationId)?.id ?? formulations?.[0]?.id ?? null;
  const elements = useLiveQuery(async () => (target ? currentElements(notebook, target) : null), [target]);

  return (
    <div class="flow">
      <UncertaintyList items={items ?? []} id={`recipe-${preparationId}`} actions={uncertaintyActions(notebook)} onDone={onDone} />
      {target && (
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setOpen(true)}>
            Not sure about…<span class="visually-hidden"> this recipe</span>
          </button>
        </p>
      )}
      <RecordUncertaintyDialog
        open={open}
        onClose={() => setOpen(false)}
        kinds={RECIPE_KINDS}
        elements={elements}
        intro="Note what you aren’t sure of. It’s kept against the current version and asks nothing of you. A line with no amount, or a yield not recorded, already shows on the recipe."
        onRecord={async ({ kind, note, elementId }) => {
          // Against the version the choices were shown from: if it changed meanwhile, a line or step is refused.
          const shown = elements ?? (await currentElements(notebook, target!));
          if (!shown) throw new Error('That recipe has no version to note against.');
          const made = await recordUncertainty(notebook, { kind, about: { kind: 'formulation', id: target!, revisionId: shown.revisionId, elementId }, note });
          onDone({ text: `Noted as uncertain, against version ${shown.revisionNumber}. The recipe is as it was.`, undo: async () => void (await deleteUncertainty(notebook, made)) });
          setOpen(false);
        }}
      >
        {formulations && formulations.length > 1 && (
          <label for="record-uncertainty-formulation">
            Which formulation
            <select id="record-uncertainty-formulation" class="input" value={target ?? ''} onChange={(e) => setChosen((e.currentTarget as HTMLSelectElement).value)}>
              {formulations.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </RecordUncertaintyDialog>
    </div>
  );
}
