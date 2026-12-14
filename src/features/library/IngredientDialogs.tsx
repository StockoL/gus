/**
 * Ingredients, products and suppliers, edited (W5.3, W5.4).
 *
 * - New ingredient: a name; an existing one with that name is opened instead,
 *   and an archived one is never brought back silently. Tap count: 3.
 * - Ingredient details: name, other names, basic or bought in, allergens
 *   ("not recorded" and "none of the 14" are separate answers, never
 *   confused), density, unit weights, what's lost in preparation. Tap count:
 *   Edit… 1, changes, Save 1.
 * - Product: always workplace material, so it belongs to a kitchen; brand,
 *   pack, allergens on the label, whether the label was checked, supplier.
 *   Prices are kept and never shown. Tap count: 3.
 * - Supplier: name, how to reach them, kitchen. No ordering administration.
 */

import type { ComponentChildren } from 'preact';
import { useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { addIngredient, updateIngredient } from '../../data/culinary';
import { kitchensList, pickable } from '../../data/library';
import { createProduct, createSupplier, updateProduct, updateSupplier } from '../../data/products';
import type { Ingredient, Product, Supplier } from '../../data/schema';
import type { AllergenCode } from '../../domain/allergens/allergens';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';
import { AllergenChoices, splitNames } from './Fields';
import { errorText, type Message } from './RecordActions';

function Buttons({ onClose, confirm, disabled, onConfirm }: { onClose: () => void; confirm: string; disabled?: boolean; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div class="cluster">
      <button type="button" class="button" onClick={onClose}>
        Cancel
      </button>
      <button
        type="button"
        class="button"
        data-variant="primary"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
          }
        }}
      >
        {confirm}
      </button>
    </div>
  );
}

export function NewIngredientDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (m: Message) => void }) {
  const location = useLocation();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName('');
      setError(null);
    }
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-ingredient-title">
      <h2 id="new-ingredient-title">New ingredient</h2>
      <label for="new-ingredient-name">Name</label>
      <input id="new-ingredient-name" class="input" value={name} placeholder="Banana shallots" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      {error && <Notice tone="warning">{error}</Notice>}
      <Buttons
        onClose={onClose}
        confirm="Add"
        disabled={!name.trim()}
        onConfirm={async () => {
          try {
            const { id, existed } = await addIngredient(notebook, name);
            onClose();
            onDone({ text: existed ? 'There’s already an ingredient by that name: here it is.' : 'Ingredient added. Its allergens aren’t recorded yet.' });
            location.route(`/library/ingredient/${id}`);
          } catch (e) {
            setError(errorText(e));
          }
        }}
      />
    </Dialog>
  );
}

const num = (text: string): number | null => (text.trim() === '' ? null : Number(text.replace(',', '.')));

export function IngredientDialog({ open, onClose, ingredient, onDone }: { open: boolean; onClose: () => void; ingredient: Ingredient; onDone: (m: Message) => void }) {
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [kind, setKind] = useState<Ingredient['kind']>('basic');
  const [recorded, setRecorded] = useState<'no' | 'none' | 'some'>('no');
  const [allergens, setAllergens] = useState<AllergenCode[]>([]);
  const [density, setDensity] = useState('');
  const [weights, setWeights] = useState<{ unit: string; grams: string }[]>([]);
  const [loss, setLoss] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const i = ingredient;
    setName(i.name);
    setAliases(i.aliases.join(', '));
    setKind(i.kind);
    setRecorded(i.allergens === null ? 'no' : i.allergens.length === 0 ? 'none' : 'some');
    setAllergens(i.allergens ?? []);
    setDensity(i.density === null ? '' : String(i.density));
    setWeights(Object.entries(i.unitWeights).map(([unit, grams]) => ({ unit, grams: String(grams) })));
    setLoss(i.yieldLossPercent === null ? '' : String(i.yieldLossPercent));
    setError(null);
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="ingredient-title">
      <h2 id="ingredient-title">{ingredient.name}</h2>
      <label for="ingredient-name">Name</label>
      <input id="ingredient-name" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="ingredient-aliases">Also called</label>
      <input id="ingredient-aliases" class="input" value={aliases} placeholder="Other names, separated by commas" onInput={(e) => setAliases((e.currentTarget as HTMLInputElement).value)} />
      <fieldset class="flow field-group">
        <legend>What it is</legend>
        <label class="choice">
          <input type="radio" name="ingredient-kind" checked={kind === 'basic'} onChange={() => setKind('basic')} />
          <span>Basic: its allergens are recorded here</span>
        </label>
        <label class="choice">
          <input type="radio" name="ingredient-kind" checked={kind === 'bought-in'} onChange={() => setKind('bought-in')} />
          <span>Bought in: its allergens come from the product’s label</span>
        </label>
      </fieldset>
      <fieldset class="flow field-group">
        <legend>Allergens</legend>
        <label class="choice">
          <input type="radio" name="ingredient-recorded" checked={recorded === 'no'} onChange={() => setRecorded('no')} />
          <span>
            Not recorded yet<span class="choice__hint">Anything using it can’t be called complete.</span>
          </span>
        </label>
        <label class="choice">
          <input type="radio" name="ingredient-recorded" checked={recorded === 'none'} onChange={() => setRecorded('none')} />
          <span>None of the 14</span>
        </label>
        <label class="choice">
          <input type="radio" name="ingredient-recorded" checked={recorded === 'some'} onChange={() => setRecorded('some')} />
          <span>Contains some</span>
        </label>
      </fieldset>
      {recorded === 'some' && <AllergenChoices legend="Contains" value={allergens} onChange={setAllergens} />}
      <label for="ingredient-density">Density (g per ml)</label>
      <input id="ingredient-density" class="input" inputMode="decimal" value={density} placeholder="Not recorded" onInput={(e) => setDensity((e.currentTarget as HTMLInputElement).value)} />
      <fieldset class="flow field-group">
        <legend>Weight of one</legend>
        {weights.map((w, i) => (
          <div key={i} class="cluster">
            <label class="visually-hidden" for={`unit-${i}`}>
              Unit
            </label>
            <input id={`unit-${i}`} class="input" value={w.unit} placeholder="clove" onInput={(e) => setWeights(weights.map((x, j) => (j === i ? { ...x, unit: (e.currentTarget as HTMLInputElement).value } : x)))} />
            <label class="visually-hidden" for={`grams-${i}`}>
              Grams
            </label>
            <input id={`grams-${i}`} class="input" inputMode="decimal" value={w.grams} placeholder="g" onInput={(e) => setWeights(weights.map((x, j) => (j === i ? { ...x, grams: (e.currentTarget as HTMLInputElement).value } : x)))} />
            <button type="button" class="button" data-variant="ghost" onClick={() => setWeights(weights.filter((_, j) => j !== i))}>
              Remove<span class="visually-hidden"> {w.unit}</span>
            </button>
          </div>
        ))}
        <p>
          <button type="button" class="button" data-variant="ghost" onClick={() => setWeights([...weights, { unit: '', grams: '' }])}>
            Add a unit
          </button>
        </p>
      </fieldset>
      <label for="ingredient-loss">Lost in preparation (%)</label>
      <input id="ingredient-loss" class="input" inputMode="decimal" value={loss} placeholder="Not recorded" onInput={(e) => setLoss((e.currentTarget as HTMLInputElement).value)} />
      {error && <Notice tone="warning">{error}</Notice>}
      <Buttons
        onClose={onClose}
        confirm="Save"
        disabled={!name.trim()}
        onConfirm={async () => {
          try {
            const unitWeights = Object.fromEntries(weights.filter((w) => w.unit.trim() || w.grams.trim()).map((w) => [w.unit.trim(), num(w.grams) ?? Number.NaN]));
            await updateIngredient(notebook, ingredient.id, {
              name,
              aliases: splitNames(aliases),
              kind,
              allergens: recorded === 'no' ? null : recorded === 'none' ? [] : allergens,
              density: num(density),
              unitWeights,
              yieldLossPercent: num(loss),
            });
            onClose();
            onDone({ text: 'Ingredient saved.' });
          } catch (e) {
            setError(errorText(e));
          }
        }}
      />
    </Dialog>
  );
}

/** New (no `product`) or edit. The supplier list leaves archived ones out, except the one already named. */
export function ProductDialog({ open, onClose, ingredientId, product, kitchenId, onDone, extra }: { open: boolean; onClose: () => void; ingredientId: string; product: Product | null; kitchenId: string | null; onDone: (m: Message) => void; extra?: ComponentChildren }) {
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const suppliers = useLiveQuery(() => pickable(notebook, 'suppliers'), []);
  const [brand, setBrand] = useState('');
  const [kitchen, setKitchen] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [packAmount, setPackAmount] = useState('');
  const [packUnit, setPackUnit] = useState('');
  const [contains, setContains] = useState<AllergenCode[]>([]);
  const [mayContain, setMayContain] = useState<AllergenCode[]>([]);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setBrand(product?.brand ?? '');
    setKitchen(product ? (product.kitchenId ?? '') : (kitchenId ?? ''));
    setSupplierId(product?.supplierId ?? '');
    setPackAmount(product?.pack ? String(product.pack.amount) : '');
    setPackUnit(product?.pack?.unit ?? '');
    setContains(product?.contains ?? []);
    setMayContain(product?.mayContain ?? []);
    setChecked(Boolean(product?.checkedOn));
    setError(null);
  }, [open]);
  const supplierChoices = (suppliers ?? []).filter((sp) => !sp.archived || sp.id === product?.supplierId);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="product-title">
      <h2 id="product-title">{product ? 'Product' : 'New product'}</h2>
      <p class="text-muted">Products are always workplace material: what a kitchen buys.</p>
      <label for="product-brand">Brand or description</label>
      <input id="product-brand" class="input" value={brand} placeholder="Example Dairy, unsalted" onInput={(e) => setBrand((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="product-kitchen">Kitchen</label>
      <select id="product-kitchen" class="select" value={kitchen} onChange={(e) => setKitchen((e.currentTarget as HTMLSelectElement).value)}>
        <option value="">No kitchen</option>
        {(kitchens ?? []).map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      <label for="product-supplier">Supplier</label>
      <select id="product-supplier" class="select" value={supplierId} onChange={(e) => setSupplierId((e.currentTarget as HTMLSelectElement).value)}>
        <option value="">Not recorded</option>
        {supplierChoices.map((sp) => (
          <option key={sp.id} value={sp.id}>
            {sp.name}
            {sp.archived ? ' (archived)' : ''}
          </option>
        ))}
      </select>
      <div class="cluster">
        <span>
          <label for="product-pack">Pack</label>
          <input id="product-pack" class="input" inputMode="decimal" value={packAmount} placeholder="2" onInput={(e) => setPackAmount((e.currentTarget as HTMLInputElement).value)} />
        </span>
        <span>
          <label for="product-unit">Unit</label>
          <input id="product-unit" class="input" value={packUnit} placeholder="kg" onInput={(e) => setPackUnit((e.currentTarget as HTMLInputElement).value)} />
        </span>
      </div>
      <AllergenChoices legend="The label says it contains" value={contains} onChange={setContains} />
      <AllergenChoices legend="The label says it may contain" value={mayContain} onChange={setMayContain} />
      <label class="choice">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked((e.currentTarget as HTMLInputElement).checked)} />
        <span>
          Label checked{product?.checkedOn ? ` (on ${product.checkedOn})` : ''}
          <span class="choice__hint">Until it is, allergens that come from this product aren’t confirmed.</span>
        </span>
      </label>
      {error && <Notice tone="warning">{error}</Notice>}
      {extra}
      <Buttons
        onClose={onClose}
        confirm={product ? 'Save' : 'Add product'}
        onConfirm={async () => {
          try {
            const amount = num(packAmount);
            const fields = {
              brand,
              kitchenId: kitchen || null,
              supplierId: supplierId || null,
              pack: amount === null && !packUnit.trim() ? null : { amount: amount ?? Number.NaN, unit: packUnit },
              contains,
              mayContain,
              checkedOn: checked ? (product?.checkedOn ?? new Date().toISOString().slice(0, 10)) : null,
            };
            if (product) await updateProduct(notebook, product.id, fields);
            else await createProduct(notebook, ingredientId, fields);
            onClose();
            onDone({ text: product ? 'Product saved.' : 'Product added.' });
          } catch (e) {
            setError(errorText(e));
          }
        }}
      />
    </Dialog>
  );
}

/** New (no `supplier`) or edit. */
export function SupplierDialog({ open, onClose, supplier, kitchenId, onDone }: { open: boolean; onClose: () => void; supplier: Supplier | null; kitchenId: string | null; onDone: (m: Message, id: string) => void }) {
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [kitchen, setKitchen] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName(supplier?.name ?? '');
    setContact(supplier?.contact ?? '');
    setKitchen(supplier ? (supplier.kitchenId ?? '') : (kitchenId ?? ''));
    setError(null);
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} labelledBy="supplier-title">
      <h2 id="supplier-title">{supplier ? supplier.name : 'New supplier'}</h2>
      <label for="supplier-name">Name</label>
      <input id="supplier-name" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <label for="supplier-contact">How to reach them</label>
      <textarea id="supplier-contact" class="input" rows={2} value={contact} placeholder="Phone, email, rep, cut-off" onInput={(e) => setContact((e.currentTarget as HTMLTextAreaElement).value)} />
      <label for="supplier-kitchen">Kitchen</label>
      <select id="supplier-kitchen" class="select" value={kitchen} onChange={(e) => setKitchen((e.currentTarget as HTMLSelectElement).value)}>
        <option value="">No kitchen</option>
        {(kitchens ?? []).map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      {error && <Notice tone="warning">{error}</Notice>}
      <Buttons
        onClose={onClose}
        confirm={supplier ? 'Save' : 'Add supplier'}
        disabled={!name.trim()}
        onConfirm={async () => {
          try {
            const fields = { name, contact, kitchenId: kitchen || null };
            let id = supplier?.id;
            if (supplier) await updateSupplier(notebook, supplier.id, fields);
            else id = await createSupplier(notebook, fields);
            onClose();
            onDone({ text: supplier ? 'Supplier saved.' : 'Supplier added.' }, id!);
          } catch (e) {
            setError(errorText(e));
          }
        }}
      />
    </Dialog>
  );
}
