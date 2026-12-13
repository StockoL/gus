/**
 * The Library (S1): preparations, dishes and ingredients, beside the record
 * being read on the desk, one at a time on a phone (collection and detail).
 * The current kitchen is a device preference (gus.kitchen): it decides which
 * formulation is in force and which products apply.
 *
 * S2: "New preparation…" (name, then the one workplace question; D130) opens
 * the editor; drafts not adopted are listed above the lists, so unfinished
 * work is never hidden.
 *
 * Tap counts: Library → a preparation = 2; switch list = +1;
 * new preparation = 1 + name + 1 (or +1 to answer the workplace question).
 */

import { useLocation, useRoute } from 'preact-iso';
import { useMemo, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { draftsWaiting } from '../../data/development';
import { kitchensList, libraryIndex } from '../../data/library';
import { CollectionDetail } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { useStored } from '../../ui/hooks/useStored';
import { Icon } from '../../ui/primitives/Icon';
import { EmptyState, PageHeading } from '../../ui/primitives/Page';
import { NewPreparationDialog } from './FormulationDialogs';
import { DishPage, IngredientPage } from './OtherPages';
import { formatDate } from './words';
import { PreparationPage } from './PreparationPage';

type ListKind = 'preparations' | 'dishes' | 'ingredients';
const LIST_LABEL: Record<ListKind, string> = { preparations: 'Preparations', dishes: 'Dishes', ingredients: 'Ingredients' };
const KIND_OF: Record<string, ListKind> = { preparation: 'preparations', dish: 'dishes', ingredient: 'ingredients' };

export function LibraryScreen() {
  const { params } = useRoute();
  const location = useLocation();
  const kind = params.kind as 'preparation' | 'dish' | 'ingredient' | undefined;
  const id = params.id;
  const [list, setList] = useStored<ListKind>('library.list', 'preparations');
  const [kitchenId, setKitchenId] = useStored<string | null>('kitchen', null);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const drafts = useLiveQuery(() => draftsWaiting(notebook), []);
  const index = useLiveQuery(() => libraryIndex(notebook), []);
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const kitchenName = kitchens?.find((k) => k.id === kitchenId)?.name ?? null;
  const shownList = kind ? (KIND_OF[kind] ?? list) : list;

  const items = useMemo(() => {
    const all = index ? index[shownList] : [];
    const words = filter.trim().toLowerCase();
    return words ? all.filter((i) => i.name.toLowerCase().includes(words)) : all;
  }, [index, shownList, filter]);

  const recordName = kind && id && index ? [...index.preparations, ...index.dishes, ...index.ingredients].find((r) => r.id === id)?.name : undefined;
  const empty = index && index.preparations.length + index.dishes.length + index.ingredients.length === 0;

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
          <button key={k} type="button" class="button" aria-pressed={shownList === k ? 'true' : 'false'} onClick={() => setList(k)}>
            <span class="library-list__label">{LIST_LABEL[k]}</span>{' '}
            {index && <span class="library-list__count">{index[k].length}</span>}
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
      {shownList === 'preparations' && (
        <p>
          <button type="button" class="button" data-variant="ghost" onClick={() => setCreating(true)}>
            New preparation…
          </button>
        </p>
      )}
      {index === undefined ? (
        <p>Opening…</p>
      ) : items.length === 0 ? (
        <p>{filter ? 'Nothing by that name.' : `No ${LIST_LABEL[shownList].toLowerCase()} yet.`}</p>
      ) : (
        <ul class="record-list" role="list" aria-label={LIST_LABEL[shownList]}>
          {items.map((item) => {
            const href = `/library/${shownList === 'preparations' ? 'preparation' : shownList === 'dishes' ? 'dish' : 'ingredient'}/${item.id}`;
            // How many formulations only when there's a choice.
            const detail = 'formulations' in item ? [item.formulations > 1 ? `${item.formulations} formulations` : null, item.type].filter(Boolean).join(' · ') : 'lines' in item ? `${item.lines} line${item.lines === 1 ? '' : 's'}` : item.kind === 'bought-in' ? 'bought in' : '';
            return (
              <li key={item.id}>
                <a class="record-row" href={href} aria-current={item.id === id ? 'page' : undefined}>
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

  const detail = !kind || !id ? (
    <p class="text-muted">Choose something from the list.</p>
  ) : kind === 'preparation' ? (
    <PreparationPage id={id} kitchenId={kitchenId} kitchenName={kitchenName} query={location.query} />
  ) : kind === 'dish' ? (
    <DishPage id={id} kitchenId={kitchenId} kitchenName={kitchenName} />
  ) : (
    <IngredientPage id={id} />
  );

  return (
    <div class="flow">
      <div class="library-head">
        <PageHeading title={recordName ?? 'Library'}>{recordName ? <span class="visually-hidden">{recordName} · </span> : null}Library</PageHeading>
        {kitchenPicker}
      </div>
      <NewPreparationDialog open={creating} onClose={() => setCreating(false)} kitchenId={kitchenId} kitchenName={kitchenName} />
      {empty ? (
        <EmptyState heading="Nothing here yet">
          <p>The Library holds preparations, their formulations, dishes and ingredients.</p>
          <p>
            Bring your Mep notebook across from <a href="/settings">Settings → Import from Mep</a>, or start one now.
          </p>
          <p>
            <button type="button" class="button" onClick={() => setCreating(true)}>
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
