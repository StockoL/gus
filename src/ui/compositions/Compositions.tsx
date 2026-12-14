/**
 * The four compositions (GUS_ARCHITECTURE §11.3, D104):
 *   Focused           one task, one column at a readable measure
 *   CollectionDetail  a list and the selected item
 *   ContentContext    a record and what surrounds it (sources, evidence, notes)
 *   ParallelWorkspace two pieces of work side by side (evidence and a draft)
 *
 * On the desk, regions sit side by side. On narrow screens one region shows
 * at a time, and switching keeps each region's selection, scroll position and
 * unsaved work (directive §30): every region stays mounted (only hidden), and
 * each region's scroll position is saved when it's left and restored when it's
 * shown again. No tabbed workspace or docking system beyond this.
 *
 * Content before surrounding interface (D124, W7a): a composition may give its regions
 * bounds (bounds.ts): a comfortable and a maximum width in rem, and a share of the
 * space between them. Regions sit side by side only when the composition's own width
 * gives both their comfortable widths; otherwise it shows one region at a time, as on
 * a narrow screen, even on a wide one. Beyond that, the extra space is shared by the
 * room each still has to grow, so both reach their maximum together; past that it is margin.
 * Measured on the composition, in rem, so larger text folds sooner. Never decided by
 * the screen's size or the device.
 *
 * Resizing is not navigation (W7a): crossing the threshold changes no route and
 * remounts nothing. The reading position is kept through any change of width, with
 * or without a change of composition: what the chef was looking at when they last
 * scrolled (the element at the top of the region, or the field being typed in) goes
 * back to the same place in the area that scrolls it, whichever element that is now. A region that holds
 * the keyboard focus stays shown when the composition folds, so typing, an IME
 * composition, the caret and the selection are never interrupted. Side by side, the
 * regions own the scrolling: the page around them is put back at its top when they
 * unfold, and the reading positions are restored inside them.
 *
 * A region may take the composition alone for a while (`alone`, W7b): searching the
 * Library with nothing chosen, the results use the room the list and a record would
 * share, instead of leaving the record's place empty. Going alone or back beside the
 * other is a change of composition like a resize: what's in view is kept the same way.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { markReturn } from '../scrollMemory';
import { Icon } from '../primitives/Icon';
import { COLLECTION, CONTEXT, EDIT, PREVIEW, RECORD, REGION_GAP, type RegionBounds } from './bounds';

/** The element the screen scrolls in: the shell's <main> (src/ui/shell/AppShell.tsx), or the page outside the shell. */
function scrollContainer(): HTMLElement {
  return document.getElementById('main') ?? (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** The root size in px: rem, as the compositions measure. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/**
 * Whether `ref`'s element is at least `rem` wide, following resizes and text size.
 * `beforeChange` runs just before the answer changes, while the page still shows the
 * old composition (to note what must be kept across the change); `resized` runs after
 * any other change of its width, before the page is painted.
 */
export function useRoomFor(ref: { current: HTMLElement | null }, rem: number | null, beforeChange?: (next: boolean) => void, resized?: () => void): boolean {
  const [fits, setFits] = useState(true);
  const current = useRef(fits);
  const before = useRef(beforeChange);
  before.current = beforeChange;
  const after = useRef(resized);
  after.current = resized;
  useLayoutEffect(() => {
    const el = ref.current;
    if (rem === null || !el) {
      current.current = true;
      setFits(true);
      return;
    }
    let width = el.clientWidth;
    let widthChangedAt = -Infinity;
    const measure = () => {
      const next = el.clientWidth >= rem * remPx() - 0.5;
      // A change of width, and the layout settling after it (the shell's padding and container
      // queries can take another pass): content growing or shrinking otherwise is left alone.
      if (el.clientWidth !== width) widthChangedAt = performance.now();
      const widthChanged = performance.now() - widthChangedAt < 400;
      width = el.clientWidth;
      if (next === current.current) {
        if (widthChanged) after.current?.();
        return;
      }
      before.current?.(next);
      current.current = next;
      setFits(next);
    };
    // The first answer is taken before the page is painted, with nothing to keep yet.
    current.current = el.clientWidth >= rem * remPx() - 0.5;
    setFits(current.current);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [rem]);
  return fits;
}

export function Focused({ children }: { children: ComponentChildren }) {
  return <div class="composition-focused flow">{children}</div>;
}

export interface Region {
  id: string;
  /** Names the region for switching and for assistive technology. */
  label: string;
  content: ComponentChildren;
}

type Layout = 'collection-detail' | 'content-context' | 'parallel';

interface RegionsProps {
  /** Unique on the page: used for element ids. */
  name: string;
  layout: Layout;
  regions: [Region, Region];
  /** The region shown when one shows at a time. Controlled when given with `onActiveChange`. */
  active?: string;
  onActiveChange?: (id: string) => void;
  /** How much room each region needs (bounds.ts). */
  bounds: [RegionBounds, RegionBounds];
  /** A region shown on its own whatever the width, with its `alone` bound (null: as the width allows). */
  alone?: string | null;
}

/** What a change of composition must keep: noted while the old one is still on screen. */
interface Kept {
  /** The region with the keyboard focus. */
  focus: string | null;
  /** Per region shown: an element near the top of what's in view (or the field being typed in), how far below the top of
   *  the area scrolling it (`y`, px), and the region's own scroll. */
  anchors: Map<string, { el: Element; y: number; ownScroll: number }>;
}

const TEXT_ENTRY = 'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]:not([contenteditable=false])';
const ANCHORS = 'h1, h2, h3, h4, p, li, dt, dd, tr, label, input, textarea, select, button, a, summary, figure';

/**
 * What the eye is on in `section`, from `y` (screen px) down: of the elements that start near the
 * top of the view, the widest, which is the main flow of reading (in a recipe read in two
 * columns, the method rather than an ingredient row beside it); a paragraph, step or row partly
 * scrolled away above reflows unpredictably. Failing that, the first that starts in view, or
 * the one across the top with more than a sliver showing.
 */
function anchorIn(section: HTMLElement, y: number): Element | null {
  let across: Element | null = null;
  let first: Element | null = null;
  let widest: { el: Element; width: number } | null = null;
  for (const el of section.querySelectorAll(ANCHORS)) {
    const box = el.getBoundingClientRect();
    if (box.height === 0) continue;
    if (box.top >= y - 1) {
      // Not `break`: in a recipe read in two columns the document runs down the ingredients before
      // the method, so an ingredient further down says nothing about the method beside it.
      if (box.top > y + 160) continue;
      first ??= el;
      if (!widest || box.width > widest.width + 1) widest = { el, width: box.width };
    } else if (!across && box.bottom > y + Math.min(24, box.height / 2)) across = el;
  }
  return widest?.el ?? first ?? across;
}

/** Shared by the three multi-region compositions. */
function Regions({ name, layout, regions, active: controlled, onActiveChange, bounds, alone = null }: RegionsProps) {
  const container = useRef<HTMLDivElement>(null);
  const [uncontrolled, setUncontrolled] = useState(regions[0].id);
  const active = controlled ?? uncontrolled;
  // A region kept in view, though not the active one, because it had the focus when the composition folded.
  const [held, setHeld] = useState<string | null>(null);
  const kept = useRef<Kept | null>(null);
  const wideNow = useRef(true);
  // What the chef was looking at in each region shown, noted when the page was last scrolled or
  // composed: by the time a resize is noticed the shell may already have changed around it.
  const looking = useRef(new Map<string, { el: Element; y: number }>());
  // The composition's width when it was last measured: what's in view is noted only in a settled
  // layout, never between a resize and the composition answering it.
  const settledWidth = useRef<number | null>(null);
  // Scrolling done here to keep the position isn't the chef's: it mustn't replace what they were
  // looking at (where the page can't scroll far enough, the intended place is kept for later).
  // Known by where it left each scroller, not by time: the chef may scroll a moment after a resize.
  const ours = useRef(new Map<Element, { top: number; at: number }>());
  const scrollTo = (scroller: HTMLElement, top: number) => {
    scroller.scrollTop = top;
    ours.current.set(scroller, { top: scroller.scrollTop, at: performance.now() });
  };
  const scrollBy = (scroller: HTMLElement, delta: number) => scrollTo(scroller, scroller.scrollTop + delta);
  // For a moment after the composition changes, its regions' content is still settling, and the
  // browser moves their scroll as it does (clamping it to a range that changes): those moves aren't
  // the chef's. Until it settles, a scroll counts as the chef's only after their own input.
  const settlingSince = useRef(-Infinity);
  const lastInput = useRef(-Infinity);
  /** Whether a scroll event is one of ours: the scroller is where this composition left it, just now. */
  const isOurs = (target: EventTarget | null) => {
    const mark = target instanceof Element ? ours.current.get(target) : undefined;
    if (!mark) return false;
    ours.current.delete(target as Element);
    return performance.now() - mark.at < 500 && Math.abs((target as Element).scrollTop - mark.top) < 1;
  };
  /** The top of the area a region scrolls in, on screen: the region itself side by side, else the main area. */
  const viewTop = (section: HTMLElement) => (wideNow.current ? section : scrollContainer()).getBoundingClientRect().top;
  const noteLooking = () => {
    const root = container.current;
    if (!root) return;
    if (settledWidth.current === null) settledWidth.current = root.clientWidth;
    if (root.clientWidth !== settledWidth.current) return;
    const focused = document.activeElement;
    for (const section of root.querySelectorAll<HTMLElement>(':scope > .regions__region')) {
      if (section.hidden) continue;
      const top = viewTop(section);
      // The field being typed in, else what's at the top of the view.
      const el = focused && section.contains(focused) && focused.matches(TEXT_ENTRY) ? focused : anchorIn(section, Math.max(section.getBoundingClientRect().top, top));
      if (el) looking.current.set(section.dataset.region!, { el, y: el.getBoundingClientRect().top - top });
    }
  };
  // After a resize that keeps the composition (text reflowing, the navigation changing around it):
  // what the chef was looking at goes back where it was on screen.
  /**
   * Side by side: the field being typed in, kept in view by scrolling only its own region, within
   * the part of it on screen (scrollIntoView would also scroll the page). Where it then is becomes
   * what's kept while the layout settles, so a restored reading position can't push it out again.
   */
  const keepFieldInView = (section: HTMLElement, field: HTMLElement) => {
    const area = section.getBoundingClientRect();
    const view = scrollContainer().getBoundingClientRect();
    const top = Math.max(area.top, view.top);
    const bottom = Math.min(area.bottom, view.bottom);
    const box = field.getBoundingClientRect();
    const delta = box.top < top ? box.top - top : box.bottom > bottom ? Math.min(box.bottom - bottom, box.top - top) : 0;
    if (delta === 0) return;
    scrollBy(section, delta);
    looking.current.set(section.dataset.region!, { el: field, y: field.getBoundingClientRect().top - viewTop(section) });
  };

  const keepLooking = () => {
    const root = container.current;
    if (!root) return;
    settledWidth.current = root.clientWidth;
    const focused = document.activeElement;
    for (const section of root.querySelectorAll<HTMLElement>(':scope > .regions__region')) {
      if (section.hidden) continue;
      const seen = looking.current.get(section.dataset.region!);
      if (seen && seen.el.isConnected && section.contains(seen.el)) {
        const scroller = wideNow.current ? section : scrollContainer();
        const delta = seen.el.getBoundingClientRect().top - viewTop(section) - seen.y;
        if (Math.abs(delta) >= 1) scrollBy(scroller, delta);
      }
      // The field being typed in stays in view as the region settles: the region may only now have
      // the height it scrolls in (the screen becomes a frame as the regions come side by side, W7b).
      if (wideNow.current && focused instanceof HTMLElement && focused.matches(TEXT_ENTRY) && section.contains(focused)) keepFieldInView(section, focused);
    }
  };

  /** Notes what a change of composition must keep, while the old composition is still on screen. */
  const noteKept = () => {
    const root = container.current!;
    settledWidth.current = root.clientWidth;
    const focused = document.activeElement;
    const anchors: Kept['anchors'] = new Map();
    let focus: string | null = null;
    for (const section of root.querySelectorAll<HTMLElement>(':scope > .regions__region')) {
      const id = section.dataset.region!;
      if (focused && section.contains(focused)) focus = id;
      if (section.hidden) continue;
      const top = viewTop(section);
      const seen = looking.current.get(id);
      if (focused && section.contains(focused) && focused.matches(TEXT_ENTRY)) anchors.set(id, { el: focused, y: focused.getBoundingClientRect().top - top, ownScroll: section.scrollTop });
      else if (seen && seen.el.isConnected && section.contains(seen.el)) anchors.set(id, { ...seen, ownScroll: section.scrollTop });
      else {
        const el = anchorIn(section, Math.max(section.getBoundingClientRect().top, top));
        if (el) anchors.set(id, { el, y: el.getBoundingClientRect().top - top, ownScroll: section.scrollTop });
      }
    }
    kept.current = { focus, anchors };
    return focus;
  };

  const fits = useRoomFor(container, bounds[0].comfortable + REGION_GAP + bounds[1].comfortable, (next) => {
    const focus = noteKept();
    if (alone !== null) return;
    // Folding: the region being worked in stays shown (one update with the fold: never hidden, not even for a frame).
    if (!next && focus && focus !== active) {
      if (layout === 'collection-detail') setHeld(focus);
      else if (onActiveChange) onActiveChange(focus);
      else setUncontrolled(focus);
    }
    if (next) setHeld(null);
  }, keepLooking);
  // A region alone shows as on a narrow screen. Going alone or back is noted before the change is drawn,
  // as a resize is (the page still shows the old composition while this renders).
  const wide = fits && alone === null;
  const aloneWas = useRef(alone);
  if (aloneWas.current !== alone) {
    if (container.current && wide !== wideNow.current) noteKept();
    aloneWas.current = alone;
  }
  const shownId = alone ?? (!wide && held ? held : active);
  const scrollPositions = useRef(new Map<string, number>());
  // What was at the top of a region when a fold hid it, to give back if it's beside the other again first.
  const hiddenAnchors = useRef(new Map<string, { el: Element; y: number; ownScroll: number }>());
  const shown = useRef(shownId);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  // The chef chose something else: nothing is held any more.
  useEffect(() => setHeld(null), [active]);

  const show = (id: string) => {
    setHeld(null);
    if (id === active) return;
    if (onActiveChange) onActiveChange(id);
    else setUncontrolled(id);
  };

  // Note what's in view whenever the page or a region is scrolled (scroll events don't bubble: listen in the capture phase).
  useEffect(() => {
    const root = container.current!;
    const main = scrollContainer();
    let frame = 0;
    const onScroll = (event: Event) => {
      if (event.type === 'scroll' && isOurs(event.target)) return;
      const now = performance.now();
      if (event.type === 'scroll' && now - settlingSince.current < 400 && lastInput.current < settlingSince.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(noteLooking);
    };
    const input = () => (lastInput.current = performance.now());
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    main.addEventListener('scroll', onScroll, { passive: true });
    root.addEventListener('scroll', onScroll, { passive: true, capture: true });
    root.addEventListener('focusin', onScroll);
    for (const type of inputs) window.addEventListener(type, input, { passive: true, capture: true });
    noteLooking();
    return () => {
      for (const type of inputs) window.removeEventListener(type, input, { capture: true });
      cancelAnimationFrame(frame);
      main.removeEventListener('scroll', onScroll);
      root.removeEventListener('scroll', onScroll, { capture: true });
      root.removeEventListener('focusin', onScroll);
    };
  }, []);

  // Record where the shown region is scrolled to, however the switch happens
  // (a tab, "Back to…", or the parent choosing an item).
  useEffect(() => {
    if (wide) return;
    const scroller = scrollContainer();
    // Not once side by side again (this listener goes a moment later): the page's return to its
    // top on unfolding isn't where a region was left.
    const record = () => {
      if (!wideNow.current) scrollPositions.current.set(shown.current, scroller.scrollTop);
    };
    scroller.addEventListener('scroll', record, { passive: true });
    return () => scroller.removeEventListener('scroll', record);
  }, [wide]);

  // After switching, put the region now shown back where it was: at once, not animated.
  useLayoutEffect(() => {
    if (shown.current === shownId) return;
    shown.current = shownId;
    // Shown on its own since: where it was left now counts, not where it was beside the other.
    hiddenAnchors.current.delete(shownId);
    if (!wide) scrollContainer().scrollTo({ top: scrollPositions.current.get(shownId) ?? 0, behavior: 'instant' });
  }, [shownId, wide]);

  // Side by side as the screen's own composition, the screen is a frame and only the regions scroll
  // (regions.css, W7b). The main area is marked here rather than found with :has(), which made the
  // browser match styles across the whole screen each time a long list changed (about 40 ms on the
  // first keystroke of a search at 5,000 preparations). Before the effect below, which measures.
  useLayoutEffect(() => {
    const root = container.current!;
    const screen = root.parentElement;
    const main = document.getElementById('main');
    if (!wide || !main || screen?.parentElement !== main || screen.querySelectorAll(':scope > .regions').length !== 1) return;
    main.dataset.frame = 'true';
    return () => {
      delete main.dataset.frame;
    };
  }, [wide]);

  // After the composition changed: what was in view is where it was on screen, in whichever
  // element now scrolls it; a region hidden by the change keeps its place for when it's shown.
  // In this order:
  //   1. the page around the regions: side by side, each region scrolls on its own, so the page
  //      itself goes back to the top, its heading in view (the reading position is in the regions,
  //      never in the page's scroll, which until now was the single region's);
  //   2. each region's reading position, inside the region;
  //   3. the field being typed in, kept in view by scrolling only what holds it.
  useLayoutEffect(() => {
    const k = kept.current;
    wideNow.current = wide;
    if (!k) return;
    kept.current = null;
    settlingSince.current = performance.now();
    const root = container.current!;
    const main = scrollContainer();
    if (wide && main.scrollTop !== 0) scrollTo(main, 0);
    const regionsTop = root.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    for (const section of root.querySelectorAll<HTMLElement>(':scope > .regions__region')) {
      const id = section.dataset.region!;
      const anchor = k.anchors.get(id);
      if (section.hidden) {
        if (anchor) {
          scrollPositions.current.set(id, regionsTop + anchor.ownScroll);
          hiddenAnchors.current.set(id, anchor);
        }
        continue;
      }
      const scroller = wide ? section : main;
      if (!anchor) {
        // Shown now, hidden before: where it was left, with what was at its top back where it was on screen.
        const was = hiddenAnchors.current.get(id);
        hiddenAnchors.current.delete(id);
        if (!wide) continue;
        scrollTo(section, was ? was.ownScroll : Math.max(0, (scrollPositions.current.get(id) ?? 0) - regionsTop));
        if (was?.el.isConnected) {
          scrollBy(section, was.el.getBoundingClientRect().top - viewTop(section) - was.y);
          looking.current.set(id, { el: was.el, y: was.y });
        }
        continue;
      }
      if (!anchor.el.isConnected) continue;
      scrollBy(scroller, anchor.el.getBoundingClientRect().top - viewTop(section) - anchor.y);
      // What was intended, not where it landed: a later resize may give it the room.
      looking.current.set(id, { el: anchor.el, y: anchor.y });
    }
    // The item chosen in a list now beside its record stays in view in the list (choosing a search result).
    if (wide) {
      const chosen = root.querySelector<HTMLElement>(':scope > .regions__region:not([hidden]) [aria-current="page"]');
      const section = chosen?.closest<HTMLElement>('.regions__region');
      if (chosen && section) {
        const area = section.getBoundingClientRect();
        const box = chosen.getBoundingClientRect();
        const delta = box.top < area.top ? box.top - area.top : box.bottom > area.bottom ? Math.min(box.bottom - area.bottom, box.top - area.top) : 0;
        if (delta !== 0) scrollBy(section, delta);
      }
    }
    const focused = document.activeElement;
    if (k.focus && focused instanceof HTMLElement && root.contains(focused)) {
      // The caret stays in view; nothing else about the field changes, and the focus never moves.
      const section = focused.closest<HTMLElement>('.regions__region');
      if (wide && section) {
        // Only the region scrolls, within the part of it on screen: scrollIntoView would also
        // scroll the page and undo step 1.
        keepFieldInView(section, focused);
      } else {
        focused.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        ours.current.set(main, { top: main.scrollTop, at: performance.now() });
      }
    }
    // The regions' own content takes another frame or two to settle into the new composition (a
    // region that has just begun to scroll on its own reflows inside it): while it does, what's
    // kept goes back where it was each time that content changes size, as after a change of width.
    const settling = new ResizeObserver(() => keepLooking());
    for (const section of root.querySelectorAll<HTMLElement>(':scope > .regions__region:not([hidden])')) {
      for (const child of section.children) settling.observe(child);
    }
    const done = window.setTimeout(() => settling.disconnect(), 400);
    return () => {
      settling.disconnect();
      clearTimeout(done);
    };
  }, [wide]);

  const onTabKey = (event: KeyboardEvent, index: number) => {
    const keys: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: regions.length - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = regions[(keys[event.key]! + regions.length) % regions.length]!;
    show(next.id);
    tabRefs.current.get(next.id)?.focus();
  };

  const useTabs = !wide && layout !== 'collection-detail';
  const backTo = layout === 'collection-detail' && !wide && shownId !== regions[0].id ? regions[0] : null;
  return (
    <div
      class="regions"
      ref={container}
      data-layout={layout}
      data-wide={wide ? 'true' : 'false'}
      data-alone={alone ?? undefined}
      // Choosing a record in a held list shows it, as on a narrow screen.
      onClickCapture={(event) => {
        if (held && (event.target as Element).closest?.(`[data-region="${held}"] a[href]`)) setHeld(null);
      }}
    >
      {useTabs && (
        <div class="tabs__list regions__tabs" role="tablist" aria-label={`${regions.map((r) => r.label).join(' and ')}`}>
          {regions.map((region, index) => (
            <button
              key={region.id}
              ref={(el) => void (el ? tabRefs.current.set(region.id, el) : tabRefs.current.delete(region.id))}
              type="button"
              role="tab"
              class="tabs__tab"
              id={`${name}-tab-${region.id}`}
              aria-controls={`${name}-panel-${region.id}`}
              aria-selected={region.id === shownId ? 'true' : 'false'}
              tabIndex={region.id === shownId ? 0 : -1}
              onClick={() => show(region.id)}
              onKeyDown={(event) => onTabKey(event, index)}
            >
              {region.label}
            </button>
          ))}
        </div>
      )}
      {regions.map((region, index) => {
        const hidden = !wide && region.id !== shownId;
        const b = bounds[index]!;
        // Beside each other: from the comfortable width, growing by the room left to the maximum (regions.css).
        const style = { '--region-basis': `${b.comfortable}rem`, '--region-grow': String(b.max - b.comfortable), '--region-max': `${b.max}rem`, '--region-alone': `${b.alone ?? b.max}rem` };
        return (
          <section
            key={region.id}
            class="regions__region"
            id={`${name}-panel-${region.id}`}
            data-region={region.id}
            hidden={hidden}
            role={useTabs ? 'tabpanel' : undefined}
            aria-labelledby={useTabs ? `${name}-tab-${region.id}` : undefined}
            aria-label={useTabs ? undefined : region.label}
            style={style}
            // Side by side each region scrolls on its own, so it must be reachable from the keyboard.
            tabIndex={wide ? 0 : undefined}
          >
            {backTo && region.id === shownId && (
              <button
                type="button"
                class="button regions__back"
                data-variant="ghost"
                onClick={() => {
                  // A return: if this changes the route, the shell restores the list's place (scrollMemory.ts).
                  markReturn();
                  show(backTo.id);
                }}
              >
                <Icon name="back" />
                <span>Back to {backTo.label.toLowerCase()}</span>
              </button>
            )}
            {region.content}
          </section>
        );
      })}
    </div>
  );
}

/**
 * A list and the selected item. When one shows at a time the list shows first;
 * choosing an item shows the detail (call `onActiveChange('detail')`), and
 * "Back to …" returns to the list where it was.
 */
export function CollectionDetail(props: { name: string; collection: Region; detail: Region; active?: string; onActiveChange?: (id: string) => void; bounds?: [RegionBounds, RegionBounds]; alone?: string | null }) {
  return <Regions name={props.name} layout="collection-detail" regions={[props.collection, props.detail]} active={props.active} onActiveChange={props.onActiveChange} bounds={props.bounds ?? [COLLECTION, RECORD]} alone={props.alone} />;
}

/** A record with its surroundings beside it, or a tab away. */
export function ContentContext(props: { name: string; content: Region; context: Region; active?: string; onActiveChange?: (id: string) => void; bounds?: [RegionBounds, RegionBounds] }) {
  return <Regions name={props.name} layout="content-context" regions={[props.content, props.context]} active={props.active} onActiveChange={props.onActiveChange} bounds={props.bounds ?? [RECORD, CONTEXT]} />;
}

/** Two pieces of work side by side, or a tab apart. */
export function ParallelWorkspace(props: { name: string; regions: [Region, Region]; active?: string; onActiveChange?: (id: string) => void; bounds?: [RegionBounds, RegionBounds] }) {
  return <Regions name={props.name} layout="parallel" regions={props.regions} active={props.active} onActiveChange={props.onActiveChange} bounds={props.bounds ?? [EDIT, PREVIEW]} />;
}
