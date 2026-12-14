/**
 * How much room each kind of region needs (W7a, GUS_DESIGN §7), in rem, so larger text
 * asks for more room. Three widths per region:
 *   minimum      the narrowest it still works at (it reflows inside, nothing is cut off);
 *   comfortable  the width it needs before it shares the space with another region;
 *   maximum      past this, more width makes it worse to use (lines too long to read,
 *                fields too far from their labels), so the space goes elsewhere.
 * A minimum is never a preferred width: two regions sit side by side only when both
 * can have their comfortable width, otherwise one shows at a time (a focused
 * composition rather than a cramped one).
 *
 * These numbers are the single source: the compositions read them (Compositions.tsx),
 * and CSS that has to repeat one (a container query cannot read a custom property)
 * is checked against them by tests/guards/composition.test.ts.
 */

/** Space between regions: --space-m at its largest (1.69 rem), rounded up. */
export const REGION_GAP = 1.75;

export interface RegionBounds {
  /** Width needed before it shares the space with another region. */
  comfortable: number;
  /** Width past which more space doesn't help. Beside another region, space beyond the
   *  comfortable widths is shared in proportion to the room each has left (max - comfortable),
   *  so both reach their maximum together. A region that scrolls on its own gives its scroll
   *  bar's width (15 px on Windows, none on phones and tablets) from what's inside it. */
  max: number;
  /** Width past which it doesn't grow when it's the only region shown (when it differs from `max`). */
  alone?: number;
}

/** A recipe: ingredients beside the method once both have their minimum (library.css). */
export const RECIPE = {
  /** The quantity column, a name and a short note, wrapping. */
  ingredientsMin: 15,
  /** Past this a line's note runs too far from its quantity. */
  ingredientsMax: 18,
  /** About 30 characters a line: the shortest method line that still reads as sentences. */
  methodMin: 24,
  /** About 37 characters a line. */
  methodComfortable: 30,
  /** About 56 characters a line, the longest comfortable reading line for a method. */
  methodMax: 45,
  gap: REGION_GAP,
} as const;

/** The width of a record's content at which ingredients and method sit side by side. */
export const RECIPE_SIDE_BY_SIDE = RECIPE.ingredientsMin + RECIPE.gap + RECIPE.methodMin;

/** The record page's own padding beside another region: --space-l either side, at its largest. */
export const RECORD_PADDING = 4.5;

/** A collection of records: names that wrap to two lines at most, and their supporting detail. */
export const COLLECTION: RegionBounds = { comfortable: 18, max: 28, alone: 44 };

/** A record being read: ingredients beside a method of comfortable line length, up to the longest useful line. */
export const RECORD: RegionBounds = {
  comfortable: RECIPE.ingredientsMin + RECIPE.gap + RECIPE.methodComfortable + RECORD_PADDING,
  max: RECIPE.ingredientsMax + RECIPE.gap + RECIPE.methodMax + RECORD_PADDING,
};

/** The Library's list and a record side by side: both at their comfortable widths (71 rem). */
export const LIBRARY_PAIR = COLLECTION.comfortable + REGION_GAP + RECORD.comfortable;

/** The Library's list with nothing chosen, browsing or searching (W7b): alone, it uses the room the
 *  list and a record would share, rather than sit narrow beside an empty place for a record. */
export const LIBRARY_COLLECTION: RegionBounds = { ...COLLECTION, alone: LIBRARY_PAIR };

/** The editor's working side: ingredient lines on one row each (development.css, 34 rem), up to fields that stay near their labels. */
export const EDIT: RegionBounds = { comfortable: 34, max: 56 };

/** The editor's "How it reads": beside the editor, a recipe read stacked at a comfortable line
 *  length; on its own (a tab), as wide as the record it will become. */
export const PREVIEW: RegionBounds = { comfortable: 26, max: 38, alone: RECORD.max };

/** A record and what surrounds it (sources, notes): the record first. Not yet used outside the examples. */
export const CONTEXT: RegionBounds = { comfortable: 18, max: 28 };
