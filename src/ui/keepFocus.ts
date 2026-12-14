/**
 * A pressed button that becomes disabled keeps the focus nearby (06B.3 §4; W8).
 *
 * Many of Gus's buttons disable themselves by what they do: "Add step" and "Add tag" empty
 * their box, so there's nothing left to add; "Move up" on what is now the first row can't move
 * it further. When a focused button is disabled, the browser quietly moves the focus to the
 * page itself (no blur event): a keyboard or screen-reader user is left at the top of the
 * page, and the next Tab starts again from there.
 *
 * Here, once the browser has done that, the focus goes to the nearest sensible place:
 * - another enabled control beside the button (Move up → Move down);
 * - otherwise the text field it belongs to ("Add step" → the step box), the nearest before it
 *   in the smallest surrounding group that has one;
 * - otherwise the next control after it.
 *
 * Only for the button that had the focus, and only while nothing else has taken it since: a
 * dialog returning the focus to its opener, or the app focusing a new screen's heading, comes
 * first. Buttons that disappear rather than disable are handled where they're made.
 */

const CONTROLS = 'button, input:not([type=hidden]), select, textarea, a[href], summary, [tabindex]:not([tabindex="-1"])';
const TEXT_FIELDS = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea';

function usable(el: Element): el is HTMLElement {
  return el instanceof HTMLElement && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0 && !el.closest('[hidden], [inert]');
}

/** Where the focus should go when `button`, which had it, has just been disabled. */
export function neighbourOf(button: HTMLElement): HTMLElement | null {
  const parent = button.parentElement;
  if (!parent) return null;
  // Beside it: the next control in the same group, else the one before.
  const siblings = [...parent.children].flatMap((c) => (c.matches(CONTROLS) ? [c] : [...c.querySelectorAll(CONTROLS)])).filter(usable);
  const after = siblings.find((c) => button.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
  const before = siblings.filter((c) => button.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_PRECEDING).pop();
  const sideBySide = after ?? before;
  if (sideBySide) return sideBySide;
  // The text field it belongs to: the nearest before it, in the smallest group that has one.
  for (let group = parent.parentElement; group && group !== document.body; group = group.parentElement) {
    const field = [...group.querySelectorAll(TEXT_FIELDS)].filter((f) => usable(f) && button.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_PRECEDING).pop();
    if (field) return field as HTMLElement;
    if (group.matches('dialog, main, section, form, fieldset, [role=dialog]')) break;
  }
  // Otherwise the next control after it.
  const all = [...(button.closest('dialog, main') ?? document.body).querySelectorAll(CONTROLS)].filter(usable);
  return all.find((c) => button.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) ?? null;
}

export function installKeepFocus(): void {
  let last: Element | null = null;
  addEventListener('focusin', (event) => (last = event.target as Element), { capture: true });
  new MutationObserver((records) => {
    for (const record of records) {
      const button = record.target;
      if (button !== last || !(button instanceof HTMLButtonElement) || !button.disabled) continue;
      // After the browser's own fix-up, and after anything that moves the focus on purpose.
      setTimeout(() => {
        const now = document.activeElement;
        if (last !== button || (now && now !== document.body && now !== button)) return;
        neighbourOf(button)?.focus();
      }, 0);
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
}
