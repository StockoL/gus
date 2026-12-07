/**
 * Focus after navigation: the new screen's heading takes it, so screen readers
 * announce the screen (Page.tsx). But a heading can arrive late (its data is
 * still loading, or its effect runs after the first paint), and a delayed move
 * must never override something the chef has done since.
 *
 * So each navigation grants one focus move, which is:
 * - used up by the first heading that takes it (a title changing later doesn't move focus again);
 * - cancelled by any deliberate interaction after the navigation: a press, a key,
 *   or focus arriving anywhere (which covers assistive technology and autofocus);
 * - void once another navigation starts, so a screen left behind can't use it.
 * No timers: it's decided by what happened, not by how long it took.
 *
 * The rule, whatever the framework: a delayed application operation must not
 * override a more recent deliberate user interaction, unless safety or integrity requires it.
 */

let current = 0;
let available = false;

/** An in-app navigation has begun. Called before the new screen renders (App.tsx). */
export function navigationStarted(): void {
  current += 1;
  available = true;
}

/** The navigation a heading is rendered for; it passes this back to take focus. */
export function currentNavigation(): number {
  return current;
}

/** The chef has done something: a pending heading focus no longer applies. */
export function interacted(): void {
  available = false;
}

/** True, once, if the heading rendered for `navigation` may take focus now. */
export function takeNavigationFocus(navigation: number): boolean {
  if (!available || navigation !== current) return false;
  available = false;
  return true;
}

/** Call once before the app renders. */
export function installNavigationFocus(): void {
  const options = { capture: true, passive: true } as const;
  addEventListener('pointerdown', interacted, options);
  addEventListener('focusin', interacted, options);
  addEventListener(
    'keydown',
    (event) => {
      // Not the key still held down from opening this screen, and not a modifier on its own.
      if (!event.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) interacted();
    },
    options,
  );
}
