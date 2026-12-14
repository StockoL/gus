/**
 * Dishes, edited (W5.5): what a dish is made of, per portion, and how it is
 * plated. A line names exactly one ingredient or preparation (Mep's five
 * rules hold in the data layer); a preparation line follows the formulation
 * in force unless pinned to one. Removing a line takes its section
 * assignments with it, in one change, and Undo brings both back.
 *
 * Tap counts: new dish = 1 + name + 1; add a line = 1 + find + 1 (+ quantity)
 * + 1; change a line = 1 + changes + 1; remove a line = 1 + 1 (+1 to undo).
 */

import { useLocation } from 'preact-iso';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Classification } from '../../app/formulations/create';
import { notebook } from '../../app/notebook';
import { undoDelete } from '../../data/deletion';
import { addDishLine, assertionNow, createDish, lineAssignments, moveDishLine, removeDishLine, setDishRestriction, updateDish, updateDishLine } from '../../data/dishes';
import { kitchensList, lineChoices, pickable, type DishLineView } from '../../data/library';
import type { Dish } from '../../data/schema';
import { displayQuantity } from '../../domain/quantity/format';
import { isAtLeastAsStrict, type Restriction } from '../../domain/restriction/restriction';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';
import { RestrictionField, TagsField } from './Fields';
import { WorkplaceQuestion } from './FormulationDialogs';
import { ActionDialog, errorText, type Message } from './RecordActions';

export const quantityText = (q: DishLineView['quantityPerPortion']) => (q ? displayQuantity({ name: '', state: null, basis: null, quantity: q, reference: null, uncertainties: [] }) : '');

export function NewDishDialog({ open, onClose, kitchenId, kitchenName, onDone }: { open: boolean; onClose: () => void; kitchenId: string | null; kitchenName: string | null; onDone: (m: Message) => void }) {
  const location = useLocation();
  const [name, setName] = useState('');
  const [classification, setClassification] = useState<Classification>('unknown');
  useEffect(() => {
    if (open) {
      setName('');
      setClassification('unknown');
    }
  }, [open]);
  return (
    <ActionDialog
      id="new-dish"
      open={open}
      onClose={onClose}
      title="New dish"
      confirm="Add dish"
      disabled={!name.trim()}
      onConfirm={async () => {
        const id = await createDish(notebook, { name, classification, kitchenId });
        onClose();
        onDone({ text: 'Dish added. Put what goes on it with “Add to the dish…”.' });
        location.route(`/library/dish/${id}`);
      }}
    >
      <label for="new-dish-name">Name</label>
      <input id="new-dish-name" class="input" value={name} placeholder="Roast hake, mussels, leeks" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <WorkplaceQuestion value={classification} onChange={setClassification} kitchenName={kitchenName} what="dish" />
    </ActionDialog>
  );
}

/** Name, description, plating, kitchen, tags and workplace status: each saved as it is, nothing else changes. */
export function DishDetailsDialog({ open, onClose, dish, onDone }: { open: boolean; onClose: () => void; dish: Dish; onDone: (m: Message) => void }) {
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [plating, setPlating] = useState('');
  const [kitchen, setKitchen] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [restriction, setRestriction] = useState<Restriction>('unknown');
  const [asserted, setAsserted] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(dish.name);
    setDescription(dish.description);
    setPlating(dish.platingSpec);
    setKitchen(dish.kitchenId ?? '');
    setTags(dish.tagIds);
    setRestriction(dish.restriction);
    setAsserted(false);
  }, [open]);
  return (
    <ActionDialog
      id="dish-details"
      open={open}
      onClose={onClose}
      title={dish.name}
      confirm="Save"
      // Loosening is the chef's assertion: nothing is saved until it is made.
      disabled={!name.trim() || (!isAtLeastAsStrict(restriction, dish.restriction) && !asserted)}
      onConfirm={async () => {
        await updateDish(notebook, dish.id, { name, description, platingSpec: plating, kitchenId: kitchen || null, tagIds: tags });
        if (restriction !== dish.restriction) await setDishRestriction(notebook, dish.id, restriction, asserted ? await assertionNow(notebook) : null);
        onClose();
        onDone({ text: 'Dish saved.' });
      }}
    >
      <label for="dish-name">Name</label>
      <input id="dish-name" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="dish-description">Description</label>
      <textarea id="dish-description" class="input" rows={2} value={description} onInput={(e) => setDescription((e.currentTarget as HTMLTextAreaElement).value)} />
      <label for="dish-plating">Plating</label>
      <textarea id="dish-plating" class="input" rows={3} value={plating} placeholder="How it goes on the plate" onInput={(e) => setPlating((e.currentTarget as HTMLTextAreaElement).value)} />
      <label for="dish-kitchen">Kitchen</label>
      <select id="dish-kitchen" class="select" value={kitchen} onChange={(e) => setKitchen((e.currentTarget as HTMLSelectElement).value)}>
        <option value="">No kitchen</option>
        {(kitchens ?? []).map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      <TagsField id="dish-tags" value={tags} onChange={setTags} />
      <RestrictionField id="dish-restriction" current={dish.restriction} value={restriction} onChange={setRestriction} asserted={asserted} onAsserted={setAsserted} what="dish" />
    </ActionDialog>
  );
}

/** Find an ingredient or a preparation (archived ones aren't offered), then how much per portion. */
export function AddDishLineDialog({ open, onClose, dishId, onDone }: { open: boolean; onClose: () => void; dishId: string; onDone: (m: Message) => void }) {
  const ingredients = useLiveQuery(() => (open ? pickable(notebook, 'ingredients') : Promise.resolve([])), [open]);
  const preparations = useLiveQuery(() => (open ? pickable(notebook, 'preparations') : Promise.resolve([])), [open]);
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState<{ kind: 'ingredient' | 'preparation'; id: string; name: string } | null>(null);
  const [quantity, setQuantity] = useState('');
  const [state, setState] = useState('');
  useEffect(() => {
    if (open) {
      setFind('');
      setChosen(null);
      setQuantity('');
      setState('');
    }
  }, [open]);
  const matches = useMemo(() => {
    const words = find.trim().toLowerCase();
    if (!words) return [];
    const all = [...(preparations ?? []).map((p) => ({ ...p, kind: 'preparation' as const })), ...(ingredients ?? []).map((i) => ({ ...i, kind: 'ingredient' as const }))];
    return all.filter((r) => !r.archived && r.name.toLowerCase().includes(words)).slice(0, 12);
  }, [find, ingredients, preparations]);
  return (
    <ActionDialog
      id="add-line"
      open={open}
      onClose={onClose}
      title="Add to the dish"
      confirm="Add"
      disabled={!chosen}
      onConfirm={async () => {
        const target = chosen!.kind === 'ingredient' ? { kind: 'ingredient' as const, ingredientId: chosen!.id, productId: null } : { kind: 'preparation' as const, preparationId: chosen!.id, formulationId: null };
        await addDishLine(notebook, dishId, target, { quantityText: quantity, state });
        onClose();
        onDone({ text: `${chosen!.name} added.` });
      }}
    >
      {chosen ? (
        <>
          <p>
            <strong>{chosen.name}</strong> <span class="text-muted">({chosen.kind})</span>{' '}
            <button type="button" class="button" data-variant="ghost" onClick={() => setChosen(null)}>
              Choose another
            </button>
          </p>
          <label for="add-line-quantity">Per portion</label>
          <input id="add-line-quantity" class="input" value={quantity} placeholder="60 g" onInput={(e) => setQuantity((e.currentTarget as HTMLInputElement).value)} autofocus />
          <label for="add-line-state">How (optional)</label>
          <input id="add-line-state" class="input" value={state} placeholder="finely sliced" onInput={(e) => setState((e.currentTarget as HTMLInputElement).value)} />
        </>
      ) : (
        <>
          <label for="add-line-find">Ingredient or preparation</label>
          <input id="add-line-find" class="input" type="search" value={find} autocomplete="off" placeholder="Start typing a name" onInput={(e) => setFind((e.currentTarget as HTMLInputElement).value)} autofocus />
          {find.trim() && matches.length === 0 && <p class="text-muted">Nothing by that name. Add it to the Library first.</p>}
          <ul class="record-list" role="list" aria-label="Matches">
            {matches.map((m) => (
              <li key={`${m.kind}-${m.id}`}>
                <button type="button" class="record-row" onClick={() => setChosen(m)}>
                  <span class="record-row__name">{m.name}</span>
                  <span class="record-row__detail">{m.kind}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </ActionDialog>
  );
}

/** One line: quantity, how, prepped ahead, product or pinned formulation; move; remove (with its assignments). */
export function DishLineDialog({ open, onClose, line, first, last, onDone }: { open: boolean; onClose: () => void; line: DishLineView; first: boolean; last: boolean; onDone: (m: Message) => void }) {
  const choices = useLiveQuery(() => (open ? lineChoices(notebook, line.target) : Promise.resolve([])), [open, line.id, JSON.stringify(line.target)]);
  const [quantity, setQuantity] = useState('');
  const [state, setState] = useState('');
  const [inPrep, setInPrep] = useState(false);
  const [named, setNamed] = useState('');
  const [assignments, setAssignments] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = line.target;
  useEffect(() => {
    if (!open) return;
    setQuantity(quantityText(line.quantityPerPortion));
    setState(line.state);
    setInPrep(Boolean(line.inPrep));
    setNamed((t.kind === 'ingredient' ? t.productId : t.formulationId) ?? '');
    setAssignments(null);
    setError(null);
    void lineAssignments(notebook, line.id).then(setAssignments);
  }, [open, line.id]);
  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Dialog open={open} onClose={onClose} labelledBy="line-title">
      <h2 id="line-title">{line.name}</h2>
      <label for="line-quantity">Per portion</label>
      <input id="line-quantity" class="input" value={quantity} placeholder="60 g" onInput={(e) => setQuantity((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="line-state">How</label>
      <input id="line-state" class="input" value={state} placeholder="finely sliced" onInput={(e) => setState((e.currentTarget as HTMLInputElement).value)} />
      {t.kind === 'ingredient' ? (
        <>
          <fieldset class="flow field-group">
            <legend>Before service</legend>
            <label class="choice">
              <input type="radio" name="line-in-prep" checked={inPrep} onChange={() => setInPrep(true)} />
              <span>Prepped ahead</span>
            </label>
            <label class="choice">
              <input type="radio" name="line-in-prep" checked={!inPrep} onChange={() => setInPrep(false)} />
              <span>Added to the order as it is</span>
            </label>
          </fieldset>
          <label for="line-product">Product</label>
          <select id="line-product" class="select" value={named} onChange={(e) => setNamed((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">The kitchen’s usual one</option>
            {(choices ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
                {c.archived ? ' (archived)' : ''}
              </option>
            ))}
          </select>
        </>
      ) : (
        <>
          <label for="line-formulation">Formulation</label>
          <select id="line-formulation" class="select" value={named} onChange={(e) => setNamed((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">The one in force</option>
            {(choices ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                Always {c.label}
                {c.archived ? ' (archived)' : ''}
              </option>
            ))}
          </select>
        </>
      )}
      {error && <Notice tone="warning">{error}</Notice>}
      <div class="cluster">
        <button type="button" class="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button"
          data-variant="primary"
          onClick={() =>
            act(async () => {
              await updateDishLine(notebook, line.id, {
                quantityText: quantity,
                state,
                ...(t.kind === 'ingredient' ? { inPrep, productId: named || null } : { formulationId: named || null }),
              });
              onClose();
              onDone({ text: `${line.name} saved.` });
            })
          }
        >
          Save
        </button>
      </div>
      <div class="cluster">
        <button type="button" class="button" data-variant="ghost" disabled={first} onClick={() => act(() => moveDishLine(notebook, line.id, -1))}>
          Move up
        </button>
        <button type="button" class="button" data-variant="ghost" disabled={last} onClick={() => act(() => moveDishLine(notebook, line.id, 1))}>
          Move down
        </button>
        <button
          type="button"
          class="button"
          data-variant="ghost"
          onClick={() =>
            act(async () => {
              const removed = await removeDishLine(notebook, line.id);
              onClose();
              onDone({
                text: removed.assignments ? `${line.name} taken off, with its ${removed.assignments} section assignment${removed.assignments === 1 ? '' : 's'}.` : `${line.name} taken off.`,
                undo: () => undoDelete(notebook, removed),
              });
            })
          }
        >
          Take off the dish
        </button>
      </div>
      {assignments ? <p class="text-muted">Menus give this line to {assignments === 1 ? 'a section' : `${assignments} sections`}; taking it off removes that too (Undo brings it back).</p> : null}
    </Dialog>
  );
}
