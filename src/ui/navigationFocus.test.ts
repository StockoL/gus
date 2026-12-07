import { describe, expect, it } from 'vitest';
import { currentNavigation, interacted, navigationStarted, takeNavigationFocus } from './navigationFocus';

describe('focus after navigation', () => {
  it('isn’t taken before any navigation (the first load)', () => {
    expect(takeNavigationFocus(currentNavigation())).toBe(false);
  });

  it('is taken once per navigation: a later title change doesn’t move focus again', () => {
    navigationStarted();
    const here = currentNavigation();
    expect([takeNavigationFocus(here), takeNavigationFocus(here)]).toEqual([true, false]);
  });

  it('is cancelled by an interaction since the navigation, however late the heading is', () => {
    navigationStarted();
    const here = currentNavigation();
    interacted();
    expect(takeNavigationFocus(here)).toBe(false);
  });

  it('isn’t cancelled by the interaction that caused the navigation', () => {
    interacted();
    navigationStarted();
    expect(takeNavigationFocus(currentNavigation())).toBe(true);
  });

  it('a screen left behind can’t take it, nor use up the next screen’s', () => {
    navigationStarted();
    const left = currentNavigation();
    navigationStarted();
    expect(takeNavigationFocus(left)).toBe(false);
    expect(takeNavigationFocus(currentNavigation())).toBe(true);
  });
});
