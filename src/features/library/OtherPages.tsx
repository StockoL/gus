/**
 * A dish and an ingredient (S1 reading; W5 editing). No costs on reading
 * pages (DECISION 54). Reading pages hold no inputs: every change is made in
 * a dialog, and confirmed on the page where the chef acted.
 *
 * W7b: read, a dish's lines and an ingredient's products are shown and nothing
 * else; the section's Edit shows each one's Change and the section's Add.
 *
 * F2-S: a dish's working quantities for a number of portions (Portions…),
 * worked out from what goes on one; theoretical, not production amounts.
 *
 * Tap counts: portions = 1 + number + Enter; reset = 1; change a dish's details = 1 + changes + 1; change a line = 1 + 1 +
 * changes + 1 (Edit first); add a line = 1 + 1 + find + 1; edit an ingredient =
 * 1 + changes + 1; new product = 1 + 1 + fields + 1.
 */

import { useEffect, useState } from 'preact/hooks';
import { clearDishPortions, useDishPortions } from '../../app/scaling/workingQuantities';
import { scaleLine } from '../../domain/quantity/format';
import { PortionsDialog } from './Scaling';
import { notebook } from '../../app/notebook';
import { dishView, ingredientView, type DishLineView } from '../../data/library';
import { getBlob } from '../../data/mediaStore';
import type { Product } from '../../data/schema';
import { allergenLabel } from '../../domain/allergens/allergens';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice } from '../../ui/primitives/Page';
import { AllergenSummary } from './AllergenSummary';
import { AddDishLineDialog, DishDetailsDialog, DishLineDialog, quantityText } from './DishDialogs';
import { IngredientDialog, ProductDialog } from './IngredientDialogs';
import { ArchiveDialog, ArchivedNotice, DeleteDialog, leaveMessage, MessageNotice, restoreSimple, SectionHead, useSectionEditing, type Message } from './RecordActions';
import { RESTRICTION_TEXT } from './words';

/** The plating photo, read from the media store; says so if its bytes can't be shown. */
function PlatingPhoto({ hash, name }: { hash: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    setFailed(false);
    getBlob(notebook, hash).then(
      (blob) => {
        if (!blob) return setFailed(true);
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => setFailed(true),
    );
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [hash]);
  if (failed) return <p class="text-muted">The plating photo can’t be shown on this device.</p>;
  if (!url) return null;
  return <img class="record__photo" src={url} alt={`${name}, plated`} onError={() => setFailed(true)} />;
}

export function DishPage({ id, kitchenId, kitchenName }: { id: string; kitchenId: string | null; kitchenName: string | null }) {
  const view = useLiveQuery(() => dishView(notebook, id, kitchenId), [id, kitchenId]);
  const [message, setMessage] = useState<Message | null>(null);
  const [dialog, setDialog] = useState<'details' | 'add' | 'archive' | 'delete' | 'portions' | { lineId: string } | null>(null);
  const [editing, setEditing] = useSectionEditing(id);
  const kept = useDishPortions(id);
  useEffect(() => setMessage(null), [id]);
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This dish isn’t in the notebook.</Notice>;
  const d = view.dish;
  const lineAt = typeof dialog === 'object' && dialog ? view.lines.findIndex((l) => l.id === dialog.lineId) : -1;
  const line: DishLineView | undefined = view.lines[lineAt];
  const portions = kept?.portions ?? null;
  // For a number of portions: each line's amount per portion, times the portions, rounded as a recipe's are.
  const forPortions = (l: DishLineView) => (l.quantityPerPortion && portions ? scaleLine({ name: '', state: null, basis: null, quantity: l.quantityPerPortion, reference: null, uncertainties: [] }, portions).display : null);
  return (
    <article class="flow record" aria-labelledby="record-name">
      {d.archivedAt && <ArchivedNotice what="dish" archivedAt={d.archivedAt} onRestore={() => restoreSimple('dishes', id, d.name, setMessage)} />}
      <header class="record__header">
        <p class="record__kind">
          Dish{view.kitchenName ? ` · ${view.kitchenName}` : ''} · {RESTRICTION_TEXT[d.restriction]}
        </p>
        <h2 id="record-name" class="record__name">
          {d.name}
        </h2>
        {d.description && <p>{d.description}</p>}
        {view.tags.length > 0 && <p class="text-muted">{view.tags.map((t) => t.value).join(' · ')}</p>}
      </header>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <section class="flow" aria-labelledby="dish-lines">
        <SectionHead id="dish-lines" title={portions && !editing ? `For ${portions} portions` : 'Per portion'} what="what goes on the dish" editing={editing} onEditing={view.lines.length > 0 ? setEditing : undefined} />
        {view.lines.length > 0 && !editing && (
          <div class="working-scale flow" data-status={portions ? 'applied' : 'none'} role={portions ? 'status' : undefined}>
            {portions && (
              <>
                <p class="working-scale__what">
                  <strong>Working quantities for {portions} portions.</strong>
                </p>
                <p class="working-scale__more">What {portions} portions need in theory, from the amounts per portion: trim, waste and what’s already made aren’t taken into account. The dish itself is unchanged.</p>
              </>
            )}
            <p class="cluster">
              <button type="button" class="button" aria-haspopup="dialog" onClick={() => setDialog('portions')}>
                {portions ? 'Change…' : 'Portions…'}
              </button>
              {portions && (
                <button type="button" class="button" data-variant="ghost" onClick={() => clearDishPortions(id)}>
                  Show per portion
                </button>
              )}
            </p>
          </div>
        )}
        {view.lines.length === 0 ? (
          <p>Nothing recorded on this dish yet.</p>
        ) : (
          <ul class="recipe-lines" role="list">
            {view.lines.map((l) => (
              <li key={l.id} class="recipe-line">
                {/* No quantity: a quiet dash where quantities line up; on its own line in a narrow record it's left out. */}
                <span class="recipe-line__quantity" data-none={quantityText(l.quantityPerPortion) ? undefined : 'true'}>
                  {(!editing && forPortions(l)) || quantityText(l.quantityPerPortion) || <span aria-hidden="true">—</span>}
                </span>
                <span class="recipe-line__what">
                  <a href={l.target.kind === 'ingredient' ? `/library/ingredient/${l.target.ingredientId}` : `/library/preparation/${l.target.preparationId}`}>
                    {l.name}
                    {l.archived ? ' (archived)' : ''}
                  </a>
                  {l.state && <span class="recipe-line__state">, {l.state}</span>}
                  {l.inPrep !== null && <span class="recipe-line__note">{l.inPrep ? 'prepped ahead' : 'added to order'}</span>}
                  {l.productName && <span class="recipe-line__note">{l.productName}</span>}
                  {l.pinnedName && <span class="recipe-line__note">always {l.pinnedName}</span>}
                  {!editing && portions && (forPortions(l) ? <span class="recipe-line__note">{quantityText(l.quantityPerPortion)} per portion</span> : <span class="recipe-line__note">no amount per portion recorded</span>)}
                </span>
                {editing && (
                  <button type="button" class="button" data-variant="ghost" onClick={() => setDialog({ lineId: l.id })}>
                    Change<span class="visually-hidden"> {l.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {(editing || view.lines.length === 0) && (
          <p>
            <button
              type="button"
              class="button"
              data-variant="ghost"
              onClick={() => {
                // Adding is changing the dish: the lines stay ready for more.
                setEditing(true);
                setDialog('add');
              }}
            >
              Add to the dish…
            </button>
          </p>
        )}
      </section>
      {(d.platingSpec || view.platingPhotoHash) && (
        <section class="flow" aria-labelledby="plating">
          <h3 id="plating" class="section-label">
            Plating
          </h3>
          {view.platingPhotoHash && <PlatingPhoto hash={view.platingPhotoHash} name={d.name} />}
          {d.platingSpec && <p class="pre-line">{d.platingSpec}</p>}
        </section>
      )}
      <section class="flow" aria-labelledby="allergens">
        <h3 id="allergens" class="section-label">
          Allergens{kitchenName ? ` in ${kitchenName}` : ''}
        </h3>
        <AllergenSummary allergens={view.allergens} />
      </section>
      {view.menus.length > 0 && (
        <section class="flow" aria-labelledby="on-menus">
          <h3 id="on-menus" class="section-label">
            On menus
          </h3>
          <ul class="link-list" role="list">
            {view.menus.map((m) => (
              <li key={m.id}>
                <a href={`/library/menu/${m.id}`}>
                  {m.name}
                  {m.archived ? ' (archived)' : ''}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section class="flow" aria-labelledby="this-dish">
        <h3 id="this-dish" class="section-label">
          This dish
        </h3>
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('details')}>
            Name, plating and tags…
          </button>
          {!d.archivedAt && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive')}>
              Archive…
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete')}>
            Delete…
          </button>
        </p>
      </section>
      <DishDetailsDialog open={dialog === 'details'} onClose={() => setDialog(null)} dish={d} onDone={setMessage} />
      <PortionsDialog open={dialog === 'portions'} onClose={() => setDialog(null)} dishId={id} portions={portions} />
      <AddDishLineDialog open={dialog === 'add'} onClose={() => setDialog(null)} dishId={id} onDone={setMessage} />
      {line && <DishLineDialog open onClose={() => setDialog(null)} line={line} first={lineAt === 0} last={lineAt === view.lines.length - 1} onDone={setMessage} />}
      <ArchiveDialog open={dialog === 'archive'} onClose={() => setDialog(null)} kind="dishes" id={id} name={d.name} onDone={setMessage} />
      <DeleteDialog open={dialog === 'delete'} onClose={() => setDialog(null)} kind="dishes" id={id} name={d.name} after="/library" onDeleted={leaveMessage} onArchiveInstead={d.archivedAt ? undefined : () => setDialog('archive')} />
    </article>
  );
}

type IngredientDialogKind = 'edit' | 'archive' | 'delete' | 'new-product' | { product: string; then?: 'archive' | 'delete' };

export function IngredientPage({ id, kitchenId }: { id: string; kitchenId: string | null }) {
  const view = useLiveQuery(() => ingredientView(notebook, id), [id]);
  const [message, setMessage] = useState<Message | null>(null);
  const [dialog, setDialog] = useState<IngredientDialogKind | null>(null);
  const [editing, setEditing] = useSectionEditing(id);
  useEffect(() => setMessage(null), [id]);
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This ingredient isn’t in the notebook.</Notice>;
  const i = view.ingredient;
  const productDialog = typeof dialog === 'object' && dialog ? dialog : null;
  const product: Product | undefined = productDialog ? view.products.find((p) => p.id === productDialog.product) : undefined;
  const productName = product ? `${product.brand || 'Unbranded'} (${i.name})` : '';
  return (
    <article class="flow record" aria-labelledby="record-name">
      {i.archivedAt && <ArchivedNotice what="ingredient" archivedAt={i.archivedAt} onRestore={() => restoreSimple('ingredients', id, i.name, setMessage)} />}
      <header class="record__header">
        <p class="record__kind">Ingredient · {i.kind === 'bought-in' ? 'bought in' : 'basic'}</p>
        <h2 id="record-name" class="record__name">
          {i.name}
        </h2>
        {i.aliases.length > 0 && <p class="text-muted">Also called {i.aliases.join(', ')}</p>}
      </header>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <section class="flow" aria-labelledby="allergens">
        <h3 id="allergens" class="section-label">
          Allergens
        </h3>
        {i.kind === 'bought-in' ? (
          <p>Bought in: its allergens come from the product used (below).</p>
        ) : i.allergens === null ? (
          <Notice tone="warning">Not recorded yet. Anything using it can’t be called complete.</Notice>
        ) : i.allergens.length === 0 ? (
          <p>None of the 14.</p>
        ) : (
          <p>{i.allergens.map(allergenLabel).join(', ')}</p>
        )}
      </section>
      {(i.density !== null || Object.keys(i.unitWeights).length > 0 || i.yieldLossPercent !== null) && (
        <section class="flow" aria-labelledby="weights">
          <h3 id="weights" class="section-label">
            Weights
          </h3>
          <ul role="list">
            {i.density !== null && <li>Density: {i.density} g per ml</li>}
            {Object.entries(i.unitWeights).map(([unit, grams]) => (
              <li key={unit}>
                One {unit}: {grams} g
              </li>
            ))}
            {i.yieldLossPercent !== null && <li>Lost in preparation: {i.yieldLossPercent}%</li>}
          </ul>
        </section>
      )}
      <section class="flow" aria-labelledby="products">
        <SectionHead id="products" title="Products" what="products" editing={editing} onEditing={view.products.length > 0 ? setEditing : undefined} />
        {view.products.length === 0 && <p>No products recorded.</p>}
        <ul class="flow" role="list">
          {view.products.map((p) => (
            <li key={p.id} class="record-row">
              <span>
                <strong>{p.brand || 'Unbranded'}</strong>
                {p.archivedAt ? ' (archived)' : ''}
                {p.kitchenName ? ` · ${p.kitchenName}` : ''}
                {p.pack ? ` · ${p.pack.amount}${['g', 'kg', 'ml', 'l'].includes(p.pack.unit) ? '' : ' '}${p.pack.unit}` : ''}
                {p.supplierName ? (
                  <>
                    {' · '}
                    <a href={`/library/supplier/${p.supplierId}`}>
                      {p.supplierName}
                      {p.supplierArchived ? ' (archived)' : ''}
                    </a>
                  </>
                ) : null}
                <br />
                <span class="text-muted">
                  {p.contains.length ? `Contains ${p.contains.map(allergenLabel).join(', ')}` : 'Contains none of the 14'}
                  {p.mayContain.length ? `; may contain ${p.mayContain.map(allergenLabel).join(', ')}` : ''}
                  {p.checkedOn ? '; label checked' : '; label not checked'}
                </span>
              </span>
              {editing && (
                <button type="button" class="button" data-variant="ghost" onClick={() => setDialog({ product: p.id })}>
                  Change<span class="visually-hidden"> {p.brand || 'Unbranded'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
        {(editing || view.products.length === 0) && (
          <p>
            <button type="button" class="button" data-variant="ghost" disabled={Boolean(i.archivedAt)} onClick={() => setDialog('new-product')}>
              New product…
            </button>
          </p>
        )}
      </section>
      {view.usedIn.length > 0 && (
        <section class="flow" aria-labelledby="used-in">
          <h3 id="used-in" class="section-label">
            Used in
          </h3>
          <ul class="link-list" role="list">
            {view.usedIn.map((u) => (
              <li key={`${u.kind}-${u.id}`}>
                <a href={u.kind === 'dish' ? `/library/dish/${u.id}` : `/library/preparation/${u.preparationId}`}>
                  {u.name}
                  {u.archived ? ' (archived)' : ''}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section class="flow" aria-labelledby="this-ingredient">
        <h3 id="this-ingredient" class="section-label">
          This ingredient
        </h3>
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('edit')}>
            Name, allergens and weights…
          </button>
          {!i.archivedAt && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive')}>
              Archive…
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete')}>
            Delete…
          </button>
        </p>
      </section>
      <IngredientDialog open={dialog === 'edit'} onClose={() => setDialog(null)} ingredient={i} onDone={setMessage} />
      <ProductDialog open={dialog === 'new-product'} onClose={() => setDialog(null)} ingredientId={id} product={null} kitchenId={kitchenId} onDone={setMessage} />
      {product && productDialog && (
        <>
          <ProductDialog
            open={!productDialog.then}
            onClose={() => setDialog(null)}
            ingredientId={id}
            product={product}
            kitchenId={kitchenId}
            onDone={setMessage}
            extra={
              <p class="cluster">
                {product.archivedAt ? (
                  <button type="button" class="button" data-variant="ghost" onClick={() => void restoreSimple('products', product.id, productName, setMessage).then(() => setDialog(null))}>
                    Restore product
                  </button>
                ) : (
                  <button type="button" class="button" data-variant="ghost" onClick={() => setDialog({ product: product.id, then: 'archive' })}>
                    Archive product…
                  </button>
                )}
                <button type="button" class="button" data-variant="ghost" onClick={() => setDialog({ product: product.id, then: 'delete' })}>
                  Delete product…
                </button>
              </p>
            }
          />
          <ArchiveDialog open={productDialog.then === 'archive'} onClose={() => setDialog(null)} kind="products" id={product.id} name={productName} onDone={setMessage} />
          <DeleteDialog
            open={productDialog.then === 'delete'}
            onClose={() => setDialog(null)}
            kind="products"
            id={product.id}
            name={productName}
            after={`/library/ingredient/${id}`}
            onDeleted={setMessage}
            onArchiveInstead={product.archivedAt ? undefined : () => setDialog({ product: product.id, then: 'archive' })}
          />
        </>
      )}
      <ArchiveDialog open={dialog === 'archive'} onClose={() => setDialog(null)} kind="ingredients" id={id} name={i.name} onDone={setMessage} />
      <DeleteDialog open={dialog === 'delete'} onClose={() => setDialog(null)} kind="ingredients" id={id} name={i.name} after="/library" onDeleted={leaveMessage} onArchiveInstead={i.archivedAt ? undefined : () => setDialog('archive')} />
    </article>
  );
}
