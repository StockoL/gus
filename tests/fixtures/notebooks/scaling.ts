/**
 * The working-quantities fixture (F2-S): small invented recipes that between
 * them hold every case scaling has to get right. Synthetic throughout
 * ("Example Kitchen").
 *
 * - Dill oil: 200 g dill and 400 g oil, the directive's example; salt fixed
 *   at any batch size; a temperature and times in the method.
 * - Chicken stock and Velouté: a direct line naming a nested preparation
 *   (1 l chicken stock), to scale from the stock there is.
 * - Crème anglaise: an approximate amount (cream), a range (sugar), a line
 *   adjusted to taste and one that can't be scaled reliably, and a line
 *   with no amount; cream has a density, so it can be weighed.
 * - Pickled shallots: no yield recorded, so "To make" can't be offered.
 * - Dill potatoes: a dish with amounts per portion, one line without.
 */

import type { NotebookSpec } from './build';

const established = { classification: 'workplace' as const, development: 'established' as const };

export const SCALING: NotebookSpec = {
  kitchen: 'Example Kitchen',
  ingredients: [
    { name: 'Dill', allergens: [] },
    { name: 'Grapeseed oil', allergens: [], density: 0.92 },
    { name: 'Salt', allergens: [] },
    { name: 'Chicken bones', allergens: [] },
    { name: 'Onion', allergens: [] },
    { name: 'Water', allergens: [] },
    { name: 'Butter', allergens: ['milk'] },
    { name: 'Plain flour', allergens: ['cereals-gluten'] },
    { name: 'Double cream', allergens: ['milk'], density: 1.01 },
    { name: 'Egg yolks', allergens: ['eggs'], unitWeights: { each: 18 } },
    { name: 'Caster sugar', allergens: [] },
    { name: 'Vanilla pod', allergens: [] },
    { name: 'Shallots', allergens: [] },
    { name: 'White wine vinegar', allergens: ['sulphites'] },
    { name: 'Potatoes', allergens: [] },
  ],
  preparations: [
    {
      name: 'Dill oil',
      formulations: [
        {
          ...established,
          revisions: [
            {
              yield: '450 ml',
              lines: ['200g dill', '400g grapeseed oil', { text: '2g salt', scaling: 'fixed' }],
              steps: ['Blanch the dill for 10 seconds and refresh in iced water', 'Blend with the oil at 70°C for 4 min', 'Hang through muslin overnight in the fridge'],
            },
          ],
        },
      ],
    },
    {
      name: 'Chicken stock',
      formulations: [{ ...established, revisions: [{ yield: '2 l', lines: ['2kg chicken bones', '1 onion', '3l water'], steps: ['Cover the bones with cold water and bring to a bare simmer', 'Skim, add the onion and simmer for 4 hours'] }] }],
    },
    {
      name: 'Velouté',
      formulations: [{ ...established, revisions: [{ yield: '1 l', lines: ['1 l chicken stock', '60g butter', '60g plain flour', 'salt, to taste'], steps: ['Cook the butter and flour for 3 min', 'Whisk in the hot stock and simmer for 20 min'] }] }],
    },
    {
      name: 'Crème anglaise',
      formulations: [
        {
          ...established,
          revisions: [
            {
              yield: '600 ml',
              lines: ['approx 500ml double cream', '6 egg yolks', '60-90g caster sugar', { text: '1 vanilla pod', scaling: 'not-scalable' }, { text: '1g salt', scaling: 'adjust' }],
              steps: ['Bring the cream and vanilla to the boil', 'Pour onto the yolks and sugar, then cook to 82°C'],
            },
          ],
        },
      ],
    },
    {
      name: 'Pickled shallots',
      formulations: [{ ...established, revisions: [{ lines: ['4 shallots', '100ml white wine vinegar'], steps: ['Slice the shallots and pour over the boiling vinegar'] }] }],
    },
  ],
  dishes: [
    {
      name: 'Dill potatoes',
      restriction: 'workplace',
      lines: [{ ingredient: 'Potatoes', perPortion: '150g' }, { preparation: 'Dill oil', perPortion: '10ml' }, { ingredient: 'Salt' }],
    },
  ],
};
