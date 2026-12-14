/**
 * The Library (S1, W5): preparations, dishes, ingredients, menus and
 * suppliers, beside the record being read on the desk, one at a time on a
 * phone (collection and detail). The current kitchen is a device preference
 * (gus.kitchen): it decides which formulation is in force and which products
 * apply.
 *
 * S2: "New preparation…" (name, then the one workplace question; D130) opens
 * the editor; drafts not adopted are listed above the lists, so unfinished
 * work is never hidden. W5: each list has its own New…; archived records
 * are listed only with Show archived, marked (W5.7); a deletion's Undo is
 * offered here, where the chef lands afterwards.
 *
 * Tap counts: Library → a preparation = 2; switch list = +1;
 * new preparation = 1 + name + 1 (or +1 to answer the workplace question);
 * new dish, menu, ingredient or supplier = 1 + name + 1.
 */

import { useLocation, useRoute } from 'preact-iso';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { draftsWaiting } from '../../data/development';
import { kitchensList, libraryIndex, type LibraryIndex } from '../../data/library';
import { CollectionDetail } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { useStored } from '../../ui/hooks/useStored';
import { Icon } from '../../ui/primitives/Icon';
import { EmptyState, PageHeading } from '../../ui/primitives/Page';
import { NewDishDialog } from './DishDialogs';
import { NewPreparationDialog } from './FormulationDialogs';
import { NewIngredientDialog, SupplierDialog } from './IngredientDialogs';
import { MenuPage, NewMenuDialog, SupplierPage } from './MenuPages';
import { DishPage, IngredientPage } from './OtherPages';
import { leaveMessage, MessageNotice, takeMessage, type Message } from './RecordActions';
import { formatDate } from './words';
import { PreparationPage } from './PreparationPage';

type ListKind = keyof LibraryIndex;
type RecordKind = 'preparation' | 'dish' | 'ingredient' | 'menu' | 'supplier';
type Item = LibraryIndex[ListKind][number];
const LIST_LABEL: Record<ListKind, string> = { preparations: 'Preparations', dishes: 'Dishes', ingredients: 'Ingredients', menus: 'Menus', suppliers: 'Suppliers' };
const KIND_OF: Record<RecordKind, ListKind> = { preparation: 'preparations', dish: 'dishes', ingredient: 'ingredients', menu: 'menus', supplier: 'suppliers' };
const RECORD_OF: Record<ListKind, RecordKind> = { preparations: 'preparation', dishes: 'dish', ingredients: 'ingredient', menus: 'menu', suppliers: 'supplier' };
const NEW_LABEL: Record<ListKind, string> = { preparations: 'New preparation…', dishes: 'New dish…', ingredients: 'New ingredient…', menus: 'New menu…', suppliers: 'New supplier…' };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function detailOf(item: Item): string {
  if ('formulations' in item) return [item.formulations > 1 ? `${item.formulations} formulations` : null, item.type].filter(Boolean).join(' · ');
  if ('lines' in item) return plural(item.lines, 'line', 'lines');
  if ('dishes' in item) return plural(item.dishes, 'dish', 'dishes');
  if ('products' in item) return item.products ? plural(item.products, 'product', 'products') : '';
  return item.kind === 'bought-in' ? 'bought in' : '';
}

export function LibraryScreen() {
  const { params } = useRoute();
  const location = useLocation();
  const kind = params.kind as RecordKind | undefined;
  const id = params.id;
  const [list, setList] = useStored<ListKind>('library.list', 'preparations');
  const [showArchived, setShowArchived] = useStored<boolean>('library.archived', false);
  const [kitchenId, setKitchenId] = useStored<string | null>('kitchen', null);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState<ListKind | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const drafts = useLiveQuery(() => draftsWaiting(notebook), []);
  const index = useLiveQuery(() => libraryIndex(notebook), []);
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const kitchenName = kitchens?.find((k) => k.id === kitchenId)?.name ?? null;
  const shownList: ListKind = kind && KIND_OF[kind] ? KIND_OF[kind] : LIST_LABEL[list] ? list : 'preparations';

  // Creating or deleting a record leaves its message (with Undo) for the page the chef lands on;
  // moving on clears it.
  useEffect(() => setMessage(takeMessage()), [location.url]);

  const all: Item[] = index ? index[shownList] : [];
  const archivedCount = all.filter((i) => i.archived).length;
  const items = useMemo(() => {
    const words = filter.trim().toLowerCase();
    return all.filter((i) => (showArchived || !i.archived || i.id === id) && (!words || i.name.toLowerCase().includes(words)));
  }, [index, shownList, filter, showArchived, id]);

  const everything: Item[] = index ? [...index.preparations, ...index.dishes, ...index.ingredients, ...index.menus, ...index.suppliers] : [];
  const recordName = kind && id ? everything.find((r) => r.id === id)?.name : undefined;
  const empty = index && everything.length === 0;
  const count = (k: ListKind) => (index ? index[k].filter((i) => !i.archived).length : 0);
  const chooseList = (k: ListKind) => {
    setList(k);
    if (kind && KIND_OF[kind] !== k) location.route('/library');
  };

  // The kitchen sits beside the title (in view with a record open), counts are set apart, search has its icon.
  const kitchenPicker = kitchens && kitchens.length > 0 && (
    <p class="library-list__kitchen">
      <label for="kitchen-choice">Kitchen</label>
      <select id="kitchen-choice" class="select" value={kitchenId ?? ''} onChange={(e) => setKitchenId((e.currentTarget as HTMLSelectElement).value || null)}>
        <option value="">No kitchen</option>
        {kitchens.map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
    </p>
  );

  const collection = (
    <div class="flow library-list">
      {drafts && drafts.length > 0 && (
        <details class="library-drafts" open={drafts.length <= 3}>
          <summary>
            Drafts not adopted <span class="library-list__count">{drafts.length}</span>
          </summary>
          <ul class="link-list" role="list">
            {drafts.map((d) => (
              <li key={d.formulationId}>
                <a href={`/library/edit/${d.formulationId}`}>{d.name}</a> <span class="text-muted">· saved {formatDate(d.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div class="segmented library-list__lists" role="group" aria-label="Show">
        {(Object.keys(LIST_LABEL) as ListKind[]).map((k) => (
          <button key={k} type="button" class="button" aria-pressed={shownList === k ? 'true' : 'false'} onClick={() => chooseList(k)}>
            <span class="library-list__label">{LIST_LABEL[k]}</span> {index && <span class="library-list__count">{count(k)}</span>}
          </button>
        ))}
      </div>
      <p class="library-search">
        <label class="visually-hidden" for="library-filter">
          Find in {LIST_LABEL[shownList].toLowerCase()}
        </label>
        <Icon name="search" />
        <input
          id="library-filter"
          class="input"
          type="search"
          value={filter}
          placeholder={`Find in ${LIST_LABEL[shownList].toLowerCase()}`}
          onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}
          autocomplete="off"
        />
      </p>
      <div class="cluster">
        <button type="button" class="button" data-variant="ghost" onClick={() => setCreating(shownList)}>
          {NEW_LABEL[shownList]}
        </button>
        {(archivedCount > 0 || showArchived) && (
          <label class="choice">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived((e.currentTarget as HTMLInputElement).checked)} />
            <span>
              Show archived <span class="library-list__count">{archivedCount}</span>
            </span>
          </label>
        )}
      </div>
      {index === undefined ? (
        <p>Opening…</p>
      ) : items.length === 0 ? (
        <p>{filter ? 'Nothing by that name.' : `No ${LIST_LABEL[shownList].toLowerCase()} yet.`}</p>
      ) : (
        <ul class="record-list" role="list" aria-label={LIST_LABEL[shownList]}>
          {items.map((item) => {
            const detail = [item.archived ? 'archived' : null, detailOf(item) || null].filter(Boolean).join(' · ');
            return (
              <li key={item.id}>
                <a class="record-row" href={`/library/${RECORD_OF[shownList]}/${item.id}`} aria-current={item.id === id ? 'page' : undefined} data-archived={item.archived ? 'true' : undefined}>
                  <span class="record-row__name">{item.name}</span>
                  {detail && <span class="record-row__detail">{detail}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const detail =
    !kind || !id ? (
      <p class="text-muted">Choose something from the list.</p>
    ) : kind === 'preparation' ? (
      <PreparationPage id={id} kitchenId={kitchenId} kitchenName={kitchenName} query={location.query} />
    ) : kind === 'dish' ? (
      <DishPage id={id} kitchenId={kitchenId} kitchenName={kitchenName} />
    ) : kind === 'menu' ? (
      <MenuPage id={id} />
    ) : kind === 'supplier' ? (
      <SupplierPage id={id} kitchenId={kitchenId} />
    ) : (
      <IngredientPage id={id} kitchenId={kitchenId} />
    );

  return (
    <div class="flow">
      <div class="library-head">
        <PageHeading title={recordName ?? 'Library'}>{recordName ? <span class="visually-hidden">{recordName} · </span> : null}Library</PageHeading>
        {kitchenPicker}
      </div>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <NewPreparationDialog open={creating === 'preparations'} onClose={() => setCreating(null)} kitchenId={kitchenId} kitchenName={kitchenName} />
      <NewDishDialog open={creating === 'dishes'} onClose={() => setCreating(null)} kitchenId={kitchenId} kitchenName={kitchenName} onDone={leaveMessage} />
      <NewIngredientDialog open={creating === 'ingredients'} onClose={() => setCreating(null)} onDone={leaveMessage} />
      <NewMenuDialog open={creating === 'menus'} onClose={() => setCreating(null)} kitchenId={kitchenId} kitchenName={kitchenName} onDone={leaveMessage} />
      <SupplierDialog
        open={creating === 'suppliers'}
        onClose={() => setCreating(null)}
        supplier={null}
        kitchenId={kitchenId}
        onDone={(m, newId) => {
          leaveMessage(m);
          location.route(`/library/supplier/${newId}`);
        }}
      />
      {empty ? (
        <EmptyState heading="Nothing here yet">
          <p>The Library holds preparations, their formulations, dishes, ingredients, menus and suppliers.</p>
          <p>Start with a preparation you make often.</p>
          <p>
            <button type="button" class="button" onClick={() => setCreating('preparations')}>
              New preparation…
            </button>
          </p>
        </EmptyState>
      ) : (
        <CollectionDetail
          name="library"
          // The list and the record side by side only when both have their comfortable width
          // (bounds.ts: COLLECTION and RECORD, the composition's defaults); otherwise the list
          // folds away while a record is open (D124, W7a).
          active={id ? 'detail' : 'collection'}
          onActiveChange={(region) => {
            if (region === 'collection') location.route('/library');
          }}
          collection={{ id: 'collection', label: 'Library', content: collection }}
          detail={{ id: 'detail', label: recordName ?? 'Record', content: detail }}
        />
      )}
    </div>
  );
}
