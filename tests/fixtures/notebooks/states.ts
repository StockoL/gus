/**
 * The states fixture: the formulation-in-force states a chef meets in a notebook
 * kept in Gus (D100, D122 tiers for native formulations). Synthetic.
 *
 * - Nothing recorded yet: a formulation created and never adopted.
 * - A draft not adopted over an adopted revision.
 * - Two established kitchen formulations: neither is used automatically; the
 *   chef chooses.
 * - An experimental formulation alone in the kitchen: never in force by default.
 * - A choice made: the chosen one is in force, the other offered.
 * - Personal practice only (no kitchen formulation): in force through the chef's practice.
 */

import type { NotebookSpec } from './build';
import { KITCHEN } from './library';

const lines = (vinegar: number) => [`${vinegar}ml red wine vinegar`, '150ml olive oil', '1 tsp dijon mustard', 'salt'];
const steps = ['Whisk the mustard and vinegar with the salt', 'Whisk in the oil in a thin stream'];

export const STATES: NotebookSpec = {
  kitchen: KITCHEN,
  ingredients: [
    { name: 'Red wine vinegar', allergens: ['sulphites'] },
    { name: 'Olive oil', allergens: [] },
    { name: 'Dijon mustard', allergens: ['mustard'] },
    { name: 'Salt', allergens: [] },
  ],
  preparations: [
    { name: 'Nothing recorded yet', formulations: [{ classification: 'workplace', revisions: [] }] },
    {
      name: 'Draft not adopted',
      formulations: [{ classification: 'workplace', development: 'established', revisions: [{ lines: lines(20), steps }], draft: { lines: lines(30), steps } }],
    },
    {
      name: 'Two house dressings',
      formulations: [
        { name: 'Sharp', classification: 'workplace', development: 'established', revisions: [{ lines: lines(40), steps }] },
        { name: 'Mild', classification: 'workplace', development: 'established', revisions: [{ lines: lines(20), steps }] },
      ],
    },
    { name: 'Experimental dressing', formulations: [{ classification: 'workplace', development: 'experimental', revisions: [{ lines: lines(25), steps }] }] },
    {
      name: 'Chosen dressing',
      formulations: [
        { name: 'Classic', classification: 'workplace', development: 'established', chosen: true, revisions: [{ lines: lines(30), steps }] },
        { name: 'Lighter', classification: 'workplace', development: 'established', revisions: [{ lines: lines(15), steps }] },
      ],
    },
    { name: 'My own dressing', formulations: [{ classification: 'personal', development: 'established', personalPractice: true, revisions: [{ lines: lines(35), steps }] }] },
  ],
};
