/**
 * Menus and suppliers (W5.6, W5.4).
 *
 * A menu is its dishes in order, by course, when it is served and whose it
 * is. Prices and GP targets are kept on its dishes and never shown (D152).
 * Services exist only as Mep's ids until FPU maps them, so a menu's services
 * can be kept as they are or reset to every service; nothing else.
 * Section assignments are shown as a count, read-only until F5.
 *
 * A supplier is a name, how to reach them and a kitchen; it lists the
 * products that name it. No ordering administration (F2 scope).
 *
 * Tap counts: new menu = 1 + name + 1; add a dish = 1 + 1 + find + 1 (+ course) + 1;
 * change a dish's course or place = 1 + 1 + change + 1 (Edit first, W7b); take a
 * dish off = 1 + 2 (+1 Undo). Read, each dish is a row that opens it, as in every list.
 */

import { useLocation } from 'preact-iso';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Classification } from '../../app/formulations/create';
import { notebook } from '../../app/notebook';
import { undoDelete } from '../../data/deletion';
import { assertionNow } from '../../data/dishes';
import { kitchensList, menuView, pickable, supplierView, type MenuView } from '../../data/library';
import { addMenuDish, createMenu, moveMenuDish, removeMenuDish, setMenuDishCourse, setMenuRestriction, updateMenu } from '../../data/menus';
import type { Menu } from '../../data/schema';
import { isAtLeastAsStrict, type Restriction } from '../../domain/restriction/restriction';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice } from '../../ui/primitives/Page';
import { ListValueField, RestrictionField } from './Fields';
import { WorkplaceQuestion } from './FormulationDialogs';
import { SupplierDialog } from './IngredientDialogs';
import { ActionDialog, ArchiveDialog, ArchivedNotice, DeleteDialog, errorText, leaveMessage, MessageNotice, restoreSimple, SectionHead, useSectionEditing, type Message } from './RecordActions';
import { RESTRICTION_TEXT } from './words';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function daysText(days: readonly number[]): string {
  return days.length === 0 || days.length === 7 ? 'Every day' : days.map((d) => DAYS[d - 1]).join(', ');
}

export function NewMenuDialog({ open, onClose, kitchenId, kitchenName, onDone }: { open: boolean; onClose: () => void; kitchenId: string | null; kitchenName: string | null; onDone: (m: Message) => void }) {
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
      id="new-menu"
      open={open}
      onClose={onClose}
      title="New menu"
      confirm="Add menu"
      disabled={!name.trim()}
      onConfirm={async () => {
        const id = await createMenu(notebook, { name, classification, kitchenId });
        onClose();
        onDone({ text: 'Menu added. Put dishes on it with “Add a dish…”.' });
        location.route(`/library/menu/${id}`);
      }}
    >
      <label for="new-menu-name">Name</label>
      <input id="new-menu-name" class="input" value={name} placeholder="Autumn à la carte" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <WorkplaceQuestion value={classification} onChange={setClassification} kitchenName={kitchenName} what="menu" />
    </ActionDialog>
  );
}

function MenuDetailsDialog({ open, onClose, menu, onDone }: { open: boolean; onClose: () => void; menu: Menu; onDone: (m: Message) => void }) {
  const kitchens = useLiveQuery(() => kitchensList(notebook), []);
  const [name, setName] = useState('');
  const [kitchen, setKitchen] = useState('');
  const [typeId, setTypeId] = useState<string | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [everyService, setEveryService] = useState(false);
  const [restriction, setRestriction] = useState<Restriction>('unknown');
  const [asserted, setAsserted] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(menu.name);
    setKitchen(menu.kitchenId ?? '');
    setTypeId(menu.typeId);
    setDays(menu.days);
    setEveryService(false);
    setRestriction(menu.restriction);
    setAsserted(false);
  }, [open]);
  return (
    <ActionDialog
      id="menu-details"
      open={open}
      onClose={onClose}
      title={menu.name}
      confirm="Save"
      // Loosening is the chef's assertion: nothing is saved until it is made.
      disabled={!name.trim() || (!isAtLeastAsStrict(restriction, menu.restriction) && !asserted)}
      onConfirm={async () => {
        await updateMenu(notebook, menu.id, { name, kitchenId: kitchen || null, typeId, days: days.length === 7 ? [] : days, ...(everyService ? { everyService: true as const } : {}) });
        if (restriction !== menu.restriction) await setMenuRestriction(notebook, menu.id, restriction, asserted ? await assertionNow(notebook) : null);
        onClose();
        onDone({ text: 'Menu saved.' });
      }}
    >
      <label for="menu-name">Name</label>
      <input id="menu-name" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} autofocus />
      <ListValueField id="menu-type" label="Type" list="menu-types" value={typeId} onChange={setTypeId} />
      <label for="menu-kitchen">Kitchen</label>
      <select id="menu-kitchen" class="select" value={kitchen} onChange={(e) => setKitchen((e.currentTarget as HTMLSelectElement).value)}>
        <option value="">No kitchen</option>
        {(kitchens ?? []).map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      <fieldset class="flow field-group">
        <legend>Days (none chosen is every day)</legend>
        <div class="choice-grid">
          {DAYS.map((d, i) => (
            <label key={d} class="choice">
              <input type="checkbox" checked={days.includes(i + 1)} onChange={(e) => setDays((e.currentTarget as HTMLInputElement).checked ? [...days, i + 1] : days.filter((x) => x !== i + 1))} />
              <span>{d}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {menu.serviceIds.length > 0 && (
        <label class="choice">
          <input type="checkbox" checked={everyService} onChange={(e) => setEveryService((e.currentTarget as HTMLInputElement).checked)} />
          <span>
            Serve it at every service
            <span class="choice__hint">It is served at {menu.serviceIds.length === 1 ? 'one service' : `${menu.serviceIds.length} services`} recorded in Mep. Services can’t be chosen one by one yet.</span>
          </span>
        </label>
      )}
      <RestrictionField id="menu-restriction" current={menu.restriction} value={restriction} onChange={setRestriction} asserted={asserted} onAsserted={setAsserted} what="menu" />
    </ActionDialog>
  );
}

function AddMenuDishDialog({ open, onClose, view, onDone }: { open: boolean; onClose: () => void; view: MenuView; onDone: (m: Message) => void }) {
  const dishes = useLiveQuery(() => (open ? pickable(notebook, 'dishes') : Promise.resolve([])), [open]);
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [course, setCourse] = useState('');
  useEffect(() => {
    if (open) {
      setFind('');
      setChosen(null);
      setCourse('');
    }
  }, [open]);
  const on = new Set(view.courses.flatMap((c) => c.dishes.map((d) => d.dishId)));
  const matches = useMemo(() => {
    const words = find.trim().toLowerCase();
    return (dishes ?? []).filter((d) => !d.archived && !on.has(d.id) && (!words || d.name.toLowerCase().includes(words))).slice(0, 12);
  }, [find, dishes, view]);
  return (
    <ActionDialog
      id="add-menu-dish"
      open={open}
      onClose={onClose}
      title="Add a dish"
      confirm="Add"
      disabled={!chosen}
      onConfirm={async () => {
        await addMenuDish(notebook, view.menu.id, chosen!.id, course || null);
        onClose();
        onDone({ text: `${chosen!.name} added to the menu.` });
      }}
    >
      {chosen ? (
        <p>
          <strong>{chosen.name}</strong>{' '}
          <button type="button" class="button" data-variant="ghost" onClick={() => setChosen(null)}>
            Choose another
          </button>
        </p>
      ) : (
        <>
          <label for="add-menu-dish-find">Dish</label>
          <input id="add-menu-dish-find" class="input" type="search" value={find} autocomplete="off" placeholder="Start typing a name" onInput={(e) => setFind((e.currentTarget as HTMLInputElement).value)} autofocus />
          {matches.length === 0 && <p class="text-muted">{find.trim() ? 'No dish by that name that isn’t on the menu already.' : 'Every dish is on this menu already.'}</p>}
          <ul class="record-list" role="list" aria-label="Dishes">
            {matches.map((m) => (
              <li key={m.id}>
                <button type="button" class="record-row" onClick={() => setChosen(m)}>
                  <span class="record-row__name">{m.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.courseChoices.length > 0 && (
        <>
          <label for="add-menu-dish-course">Course</label>
          <select id="add-menu-dish-course" class="select" value={course} onChange={(e) => setCourse((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">No course</option>
            {view.courseChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.value}
              </option>
            ))}
          </select>
        </>
      )}
    </ActionDialog>
  );
}

type OnMenu = MenuView['courses'][number]['dishes'][number];

function MenuDishDialog({ open, onClose, view, item, courseId, first, last, onDone }: { open: boolean; onClose: () => void; view: MenuView; item: OnMenu; courseId: string | null; first: boolean; last: boolean; onDone: (m: Message) => void }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);
  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <ActionDialog id="menu-dish" open={open} onClose={onClose} title={item.name} confirm="Done" onConfirm={async () => onClose()}>
      {view.courseChoices.length > 0 && (
        <>
          <label for="menu-dish-course">Course</label>
          <select id="menu-dish-course" class="select" value={courseId ?? ''} onChange={(e) => act(() => setMenuDishCourse(notebook, item.menuDishId, (e.currentTarget as HTMLSelectElement).value || null))}>
            <option value="">No course</option>
            {view.courseChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.value}
              </option>
            ))}
          </select>
        </>
      )}
      <div class="cluster">
        <button type="button" class="button" data-variant="ghost" disabled={first} onClick={() => act(() => moveMenuDish(notebook, item.menuDishId, -1))}>
          Move up
        </button>
        <button type="button" class="button" data-variant="ghost" disabled={last} onClick={() => act(() => moveMenuDish(notebook, item.menuDishId, 1))}>
          Move down
        </button>
        <button
          type="button"
          class="button"
          data-variant="ghost"
          onClick={() =>
            act(async () => {
              const removed = await removeMenuDish(notebook, item.menuDishId);
              onClose();
              onDone({
                text: removed.assignments ? `${item.name} taken off the menu, with its ${removed.assignments} section assignment${removed.assignments === 1 ? '' : 's'}.` : `${item.name} taken off the menu.`,
                undo: () => undoDelete(notebook, removed),
              });
            })
          }
        >
          Take off the menu
        </button>
      </div>
      {item.assignments > 0 && <p class="text-muted">Sections look after {item.assignments === 1 ? 'one of its lines' : `${item.assignments} of its lines`} on this menu; taking it off removes that too (Undo brings it back).</p>}
      {error && <Notice tone="warning">{error}</Notice>}
    </ActionDialog>
  );
}

export function MenuPage({ id }: { id: string }) {
  const view = useLiveQuery(() => menuView(notebook, id), [id]);
  const [message, setMessage] = useState<Message | null>(null);
  const [dialog, setDialog] = useState<'details' | 'add' | 'archive' | 'delete' | { menuDishId: string } | null>(null);
  const [editing, setEditing] = useSectionEditing(id);
  useEffect(() => setMessage(null), [id]);
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This menu isn’t in the notebook.</Notice>;
  const m = view.menu;
  const flat = view.courses.flatMap((c) => c.dishes.map((d, i) => ({ d, courseId: c.courseId, first: i === 0, last: i === c.dishes.length - 1 })));
  const open = typeof dialog === 'object' && dialog ? flat.find((x) => x.d.menuDishId === dialog.menuDishId) : undefined;
  return (
    <article class="flow record" aria-labelledby="record-name">
      {m.archivedAt && <ArchivedNotice what="menu" archivedAt={m.archivedAt} onRestore={() => restoreSimple('menus', id, m.name, setMessage)} />}
      <header class="record__header">
        <p class="record__kind">
          Menu{view.type ? ` · ${view.type}` : ''}
          {view.kitchenName ? ` · ${view.kitchenName}` : ''} · {RESTRICTION_TEXT[m.restriction]}
        </p>
        <h2 id="record-name" class="record__name">
          {m.name}
        </h2>
        <p class="text-muted">
          {daysText(m.days)}
          {m.serviceIds.length ? ` · ${m.serviceIds.length === 1 ? 'one service' : `${m.serviceIds.length} services`}` : ' · every service'}
        </p>
      </header>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <section class="flow" aria-labelledby="menu-dishes">
        <SectionHead id="menu-dishes" title="Dishes" what="the menu’s dishes" editing={editing} onEditing={view.courses.length > 0 ? setEditing : undefined} />
        {view.courses.length === 0 && <p>No dishes on this menu yet.</p>}
        {view.courses.map((c) => (
          <div key={c.courseId ?? 'none'} class="flow">
            {(view.courses.length > 1 || c.courseId) && <h4 class="record__kind">{c.name}</h4>}
            <ul class="record-list" role="list" aria-label={c.name}>
              {c.dishes.map((d) => (
                <li key={d.menuDishId}>
                  {/* Read, each dish is a row that opens it, as in every list; editing, its name and Change. */}
                  {editing ? (
                    <div class="record-row record-row--editing">
                      <a class="record-row__name" href={`/library/dish/${d.dishId}`}>
                        {d.name}
                        {d.archived ? ' (archived)' : ''}
                      </a>
                      <button type="button" class="button" data-variant="ghost" onClick={() => setDialog({ menuDishId: d.menuDishId })}>
                        Change<span class="visually-hidden"> {d.name}</span>
                      </button>
                    </div>
                  ) : (
                    <a class="record-row" href={`/library/dish/${d.dishId}`} data-archived={d.archived ? 'true' : undefined}>
                      <span class="record-row__name">{d.name}</span>
                      {d.archived && <span class="record-row__detail">archived</span>}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {(editing || view.courses.length === 0) && (
          <p>
            <button
              type="button"
              class="button"
              data-variant="ghost"
              disabled={Boolean(m.archivedAt)}
              onClick={() => {
                setEditing(true);
                setDialog('add');
              }}
            >
              Add a dish…
            </button>
          </p>
        )}
        {view.assignments > 0 && <p class="text-muted">Sections are given {view.assignments} line{view.assignments === 1 ? '' : 's'} of these dishes (kept from Mep; changed later, with sections).</p>}
      </section>
      <section class="flow" aria-labelledby="this-menu">
        <h3 id="this-menu" class="section-label">
          This menu
        </h3>
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('details')}>
            Name, days and type…
          </button>
          {!m.archivedAt && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive')}>
              Archive…
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete')}>
            Delete…
          </button>
        </p>
      </section>
      <MenuDetailsDialog open={dialog === 'details'} onClose={() => setDialog(null)} menu={m} onDone={setMessage} />
      <AddMenuDishDialog open={dialog === 'add'} onClose={() => setDialog(null)} view={view} onDone={setMessage} />
      {open && <MenuDishDialog open onClose={() => setDialog(null)} view={view} item={open.d} courseId={open.courseId} first={open.first} last={open.last} onDone={setMessage} />}
      <ArchiveDialog open={dialog === 'archive'} onClose={() => setDialog(null)} kind="menus" id={id} name={m.name} onDone={setMessage} />
      <DeleteDialog open={dialog === 'delete'} onClose={() => setDialog(null)} kind="menus" id={id} name={m.name} after="/library" onDeleted={leaveMessage} onArchiveInstead={m.archivedAt ? undefined : () => setDialog('archive')} />
    </article>
  );
}

export function SupplierPage({ id, kitchenId }: { id: string; kitchenId: string | null }) {
  const view = useLiveQuery(() => supplierView(notebook, id), [id]);
  const [message, setMessage] = useState<Message | null>(null);
  const [dialog, setDialog] = useState<'details' | 'archive' | 'delete' | null>(null);
  useEffect(() => setMessage(null), [id]);
  if (view === undefined) return <p>Opening…</p>;
  if (view === null) return <Notice tone="warning">This supplier isn’t in the notebook.</Notice>;
  const sp = view.supplier;
  return (
    <article class="flow record" aria-labelledby="record-name">
      {sp.archivedAt && <ArchivedNotice what="supplier" archivedAt={sp.archivedAt} onRestore={() => restoreSimple('suppliers', id, sp.name, setMessage)} />}
      <header class="record__header">
        <p class="record__kind">Supplier{view.kitchenName ? ` · ${view.kitchenName}` : ''}</p>
        <h2 id="record-name" class="record__name">
          {sp.name}
        </h2>
        {sp.contact && <p class="pre-line">{sp.contact}</p>}
      </header>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <section class="flow" aria-labelledby="supplier-products">
        <h3 id="supplier-products" class="section-label">
          Products
        </h3>
        {view.products.length === 0 ? (
          <p>No products name this supplier. Choose it on an ingredient’s product.</p>
        ) : (
          <ul class="link-list" role="list">
            {view.products.map((p) => (
              <li key={p.id}>
                <a href={`/library/ingredient/${p.ingredientId}`}>{p.ingredientName}</a> <span class="text-muted">· {p.brand}{p.archived ? ' (archived)' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section class="flow" aria-labelledby="this-supplier">
        <h3 id="this-supplier" class="section-label">
          This supplier
        </h3>
        <p class="cluster">
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('details')}>
            Name and contact…
          </button>
          {!sp.archivedAt && (
            <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('archive')}>
              Archive…
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" onClick={() => setDialog('delete')}>
            Delete…
          </button>
        </p>
      </section>
      <SupplierDialog open={dialog === 'details'} onClose={() => setDialog(null)} supplier={sp} kitchenId={kitchenId} onDone={setMessage} />
      <ArchiveDialog open={dialog === 'archive'} onClose={() => setDialog(null)} kind="suppliers" id={id} name={sp.name} onDone={setMessage} />
      <DeleteDialog open={dialog === 'delete'} onClose={() => setDialog(null)} kind="suppliers" id={id} name={sp.name} after="/library" onDeleted={leaveMessage} onArchiveInstead={sp.archivedAt ? undefined : () => setDialog('archive')} />
    </article>
  );
}
