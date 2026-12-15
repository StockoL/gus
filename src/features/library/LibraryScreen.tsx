/**
 * The Library (S1, W5): preparations, dishes, ingredients, menus and
 * suppliers, beside the record being read on the desk, one at a time on a
 * phone (collection and detail). The current kitchen is a device preference
 * (gus.kitchen): it decides which formulation is in force and which products
 * apply.
 *
 * S2: "New preparation…" (name, then the one workplace question; D130) opens
 * the editor; drafts in progress (not adopted yet) are one row above the list,
 * opened to list them, so unfinished work is never hidden (W7b: folded, they
 * no longer push the collection down). W5: each list has its own New…; archived records
 * are listed only with Show archived, marked (W5.7); a deletion's Undo is
 * offered here, where the chef lands afterwards.
 *
 * W6: the field above the lists searches the whole notebook (SearchResults):
 * names and aliases, then contents, each result saying why. While it holds
 * words the results take the lists' place; emptied, the lists come back as
 * they were. The search belongs to this window: another window keeps its own.
 * W7b: with nothing chosen, browsing or searching, the list or the results take
 * the room the list and a record would share, in columns of at least 22 rem;
 * choosing a record puts it beside them where both fit (and, where they don't,
 * "Back to library" returns to them as they were).
 *
 * Tap counts: Library → a preparation = 2; switch list = +1;
 * new preparation = 1 + name + 1 (or +1 to answer the workplace question);
 * new dish, menu, ingredient or supplier = 1 + name + 1;
 * search = typing, then 1 to open a result.
 */

import { useLocation, useRoute } from 'preact-iso';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { draftsWaiting } from '../../data/development';
import { kitchensList, libraryIndex, type LibraryIndex } from '../../data/library';
import { searchNotebook } from '../../data/search';
import { readQuery } from '../../domain/search/rank';
import { CollectionDetail } from '../../ui/compositions/Compositions';
import { LIBRARY_COLLECTION, RECORD } from '../../ui/compositions/bounds';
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
import { LinkedCaptures } from './LinkedCaptures';
import { RecipeUncertainties } from './RecipeUncertainties';
import { SearchResults } from './SearchResults';

type ListKind = keyof LibraryIndex;
type RecordKind = 'preparation' | 'dish' | 'ingredient' | 'menu' | 'supplier';
type Item = LibraryIndex[ListKind][number];
const LIST_LABEL: Record<ListKind, string> = { preparations: 'Preparations', dishes: 'Dishes', ingredients: 'Ingredients', menus: 'Menus', suppliers: 'Suppliers' };
const KIND_OF: Record<RecordKind, ListKind> = { preparation: 'preparations', dish: 'dishes', ingredient: 'ingredients', menu: 'menus', supplier: 'suppliers' };
const RECORD_OF: Record<ListKind, RecordKind> = { preparations: 'preparation', dishes: 'dish', ingredients: 'ingredient', menus: 'menu', suppliers: 'supplier' };
/** What "New …" makes in each list: the button reads "New preparation…", or just "New" where the list is narrow (its name stays whole). */
const NEW_WHAT: Record<ListKind, string> = { preparations: 'preparation', dishes: 'dish', ingredients: 'ingredient', menus: 'menu', suppliers: 'supplier' };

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
  const [draftsOpen, setDraftsOpen] = useStored<boolean | null>('library.drafts', null);
  const [creating, setCreating] = useState<ListKind | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const drafts = useLiveQuery(() => draftsWaiting(notebook), []);
  // Whether anything has been captured: then the Inbox is one link away from the Library (never a count of work owed).
  const captured = useLiveQuery(async () => (await notebook.captures.where('status').equals('open').toArray()).some((c) => !c.deletedAt), []);
  const index = useLiveQuery(() => libraryIndex(notebook), []);
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const kitchenName = kitchens?.find((k) => k.id === kitchenId)?.name ?? null;
  const shownList: ListKind = kind && KIND_OF[kind] ? KIND_OF[kind] : LIST_LABEL[list] ? list : 'preparations';
  // Searching: the field holds something search can look for (punctuation alone isn't).
  const searching = readQuery(filter) !== null;
  const results = useLiveQuery(() => (searching ? searchNotebook(notebook, filter, { archived: showArchived, kitchenId }) : Promise.resolve(null)), [filter, searching, showArchived, kitchenId]);

  // Creating or deleting a record leaves its message (with Undo) for the page the chef lands on;
  // moving on clears it.
  useEffect(() => setMessage(takeMessage()), [location.url]);

  const all: Item[] = index ? index[shownList] : [];
  const archivedCount = all.filter((i) => i.archived).length;
  const items = useMemo(() => all.filter((i) => showArchived || !i.archived || i.id === id), [index, shownList, showArchived, id]);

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

  // Drafts: one compact row, opened by the chef (remembered); open by itself only while there are few.
  const draftsShown = draftsOpen ?? (drafts !== undefined && drafts.length <= 3);
  const search = (
    <p class="library-search">
      <label class="visually-hidden" for="library-filter">
        Search the Library
      </label>
      <Icon name="search" />
      <input
        id="library-filter"
        class="input"
        type="search"
        value={filter}
        // Short, so it's whole beside "New" in a narrow list; the label names the Library (W7b).
        placeholder="Search"
        onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          // Escape empties the search and brings the lists back.
          // (Escape while an IME composition is open only cancels the composition.)
          if (e.key === 'Escape' && filter && !e.isComposing) {
            e.preventDefault();
            setFilter('');
          }
        }}
        autocomplete="off"
        spellcheck={false}
      />
    </p>
  );

  // W7b: the collection leads. Search with "New …" beside it, then which list; drafts fold into one row;
  // showing archived records sits at the list's end, where they appear.
  const collection = (
    <div class="flow library-list">
      <div class="library-list__find">
        {search}
        <button type="button" class="button library-list__new" data-variant="ghost" onClick={() => setCreating(shownList)}>
          {/* One span, so the button's flex gap doesn't come between the words. */}
          <span>
            New<span class="library-list__new-what"> {NEW_WHAT[shownList]}…</span>
          </span>
        </button>
      </div>
      <div class="segmented library-list__lists" role="group" aria-label="Show" hidden={searching}>
        {(Object.keys(LIST_LABEL) as ListKind[]).map((k) => (
          <button key={k} type="button" class="button" aria-pressed={shownList === k ? 'true' : 'false'} onClick={() => chooseList(k)}>
            <span class="library-list__label">{LIST_LABEL[k]}</span> {index && <span class="library-list__count">{count(k)}</span>}
          </button>
        ))}
      </div>
      {searching ? (
        <SearchResults view={results} query={filter} archived={showArchived} onArchived={setShowArchived} current={kind && id ? `${kind}:${id}` : null} />
      ) : (
        <>
          {drafts && drafts.length > 0 && (
            <details class="library-drafts" open={draftsShown} onToggle={(e) => setDraftsOpen((e.currentTarget as HTMLDetailsElement).open)}>
              <summary>
                Drafts in progress <span class="library-list__count">{drafts.length}</span>
              </summary>
              <ul class="record-list" role="list" aria-label="Drafts in progress">
                {drafts.map((d) => (
                  <li key={d.formulationId}>
                    <a class="record-row" href={`/library/edit/${d.formulationId}`}>
                      <span class="record-row__name">{d.name}</span>
                      <span class="record-row__detail">saved {formatDate(d.updatedAt)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {index === undefined ? (
            <p>Opening…</p>
          ) : items.length === 0 ? (
            <p>{`No ${LIST_LABEL[shownList].toLowerCase()} yet.`}</p>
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
          {captured && (
            <p class="library-inbox">
              <a href="/inbox">Inbox</a> <span class="text-muted">captures waiting to be sorted</span>
            </p>
          )}
          {(archivedCount > 0 || showArchived) && (
            <label class="choice">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived((e.currentTarget as HTMLInputElement).checked)} />
              <span>Show archived ({archivedCount})</span>
            </label>
          )}
        </>
      )}
    </div>
  );

  const page =
    !kind || !id ? null : kind === 'preparation' ? (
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
  // A record's captures follow it (GUS §38): never only in the Inbox.
  const detail =
    !kind || !id ? (
      <p class="text-muted">Choose something from the list.</p>
    ) : (
      <div class="flow">
        {page}
        {kind === 'preparation' && <RecipeUncertainties preparationId={id} formulationId={location.query.f ?? null} onDone={setMessage} />}
        <LinkedCaptures kind={kind} id={id} />
      </div>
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
          bounds={[LIBRARY_COLLECTION, RECORD]}
          // Nothing chosen, browsing or searching: the list has the room to itself (W7b); choosing
          // a record brings it beside the list, where both fit.
          alone={id ? null : 'collection'}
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
