/**
 * Shared primitives for every screen: the page heading (which takes focus
 * after navigation, so screen readers announce the new screen), notices and
 * empty states. Built on LooseLeaf's blocks (alert, flow, center).
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { currentNavigation, takeNavigationFocus } from '../navigationFocus';

/**
 * The screen's one h1. Focused after navigation (not on first load), unless the chef has
 * done something since (navigationFocus.ts), and sets the document title.
 */
export function PageHeading({ children, title }: { children: ComponentChildren; title: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const navigation = currentNavigation();
  useEffect(() => {
    document.title = `${title} · Gus`;
    // After an in-app navigation, move focus to the new screen's heading, without scrolling:
    // where the screen is scrolled to is decided by src/ui/scrollMemory.ts (a return keeps its place).
    if (takeNavigationFocus(navigation)) ref.current?.focus({ preventScroll: true });
  }, [title, navigation]);
  return (
    <h1 ref={ref} tabIndex={-1} class="page-heading">
      {children}
    </h1>
  );
}

/** A notice in words, never colour alone (GUS §97). */
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ComponentChildren }) {
  return (
    <div class="alert" data-variant={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** What a screen shows before it has anything: what it's for, and what comes next. */
export function EmptyState({ heading, children }: { heading: string; children: ComponentChildren }) {
  return (
    <section class="empty-state flow" aria-label={heading}>
      <h2 class="empty-state__heading">{heading}</h2>
      {children}
    </section>
  );
}
