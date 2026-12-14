/**
 * The composition fixture: the library fixture plus preparations with long,
 * realistic culinary names, long ingredient notes and substantial methods, and
 * enough of them that the Library list scrolls. For the W7a composition sweep
 * and the resize-continuity journeys. Synthetic ("Example Kitchen" only).
 * Ported from the Mep-made composition fixture it replaces (D168).
 */

import type { NotebookSpec, PreparationSpec } from './build';
import { LIBRARY, LIBRARY_INGREDIENTS } from './library';

const established = { classification: 'workplace' as const, development: 'established' as const };

const LONG_METHOD = [
  'Heat the oven to 160°C with the fan off and put a heavy roasting tray on the middle shelf to warm through while you prepare everything else.',
  'Scrub the carrots under cold running water without peeling them, keeping about two centimetres of the green tops, then dry them thoroughly on a clean cloth.',
  'Toss the carrots with the oil, a good pinch of salt and the thyme, lay them in the hot tray in a single layer with space between them, and roast for 35 to 45 minutes, turning once halfway, until tender to the point of a knife and caramelised at the edges.',
  'Meanwhile toast the hazelnuts on a separate tray for 8 to 10 minutes, rub off as much skin as comes away easily in a cloth, and chop them roughly so that some pieces stay quite large for texture.',
  'Melt the butter in a light-coloured pan over a medium heat and let it foam, swirling, until the milk solids are an even nut-brown and smell of toffee; pour it straight into a cold bowl to stop the cooking.',
  'Whisk the sherry vinegar, honey and mustard into the warm brown butter with a pinch of salt; taste, and adjust with more vinegar if it needs lifting.',
  'Take the carrots out of the oven, rest them for five minutes, then dress them while still warm so that they take on the dressing.',
  'To serve, lay the carrots on a warmed plate, spoon over the dressing, scatter with the hazelnuts and a few picked herb leaves, and finish with flaky salt.',
  'Hold any dressing that is left in a covered container at room temperature for the rest of service; it splits when chilled, so whisk it again before use.',
  'Record the batch on the label with the date and initials; dressed carrots are not kept beyond the end of service.',
];

const LONG: PreparationSpec[] = [
  {
    name: 'Slow-roasted heritage carrots with brown butter, toasted hazelnut and aged sherry vinegar dressing',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '10 portions',
            lines: [
              '1.2kg heritage carrots, scrubbed, tops trimmed to 2 cm, larger ones halved lengthways',
              '40ml olive oil',
              '6 sprigs thyme, leaves picked',
              '80g hazelnuts, toasted, skinned and roughly chopped',
              '120g brown butter, made fresh, still warm',
              '35ml sherry vinegar, aged at least eight years',
              '15g honey',
              '10g dijon mustard',
              'salt',
            ],
            steps: LONG_METHOD,
          },
        ],
      },
    ],
  },
  {
    name: 'Confit duck leg with spiced red cabbage, Bramley apple purée and Madeira jus for the winter set lunch',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '10 portions',
            lines: [
              '10 duck legs, salted overnight with juniper and thyme, rinsed and dried',
              '1 red cabbage, quartered, cored and very finely shredded',
              '8 juniper berries, lightly crushed',
              '2 star anise',
              '120ml cider vinegar',
              '90g demerara sugar',
              '600g bramley apples, peeled, cored and chopped',
              '250ml madeira',
              '500ml veal stock, reduced by half',
            ],
            steps: [
              'Cure the duck legs in the salt, juniper and thyme for twelve hours, then rinse well and pat completely dry.',
              'Submerge the legs in warm duck fat, cover with a cartouche and cook at 120°C for about three hours, until the meat gives easily at the thigh bone.',
              'Cool the legs in the fat; they keep under fat in the walk-in for up to a week when fully covered.',
              'Sweat the cabbage with the spices, vinegar and sugar in a wide covered pan for 90 minutes over a low heat, stirring now and then, until glossy and tender.',
              'Cook the apples with a splash of water until they collapse, then blend until smooth and pass through a fine sieve.',
              'Reduce the Madeira by two thirds, add the jus and reduce again to a coating consistency.',
              'To order, crisp the legs skin-side down in a dry pan, then finish in the oven at 200°C for 12 minutes.',
              'Plate the cabbage, then the leg, a spoonful of the purée beside it, and the jus around.',
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Celeriac and wild mushroom pearl barley risotto with aged hard cheese and brown butter crumb',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '10 portions',
            lines: [
              '500g pearl barley, rinsed until the water runs clear',
              '1 celeriac, half diced finely, half puréed with the milk',
              '400ml whole milk',
              '400g wild mushrooms, cleaned with a brush, torn into even pieces',
              '120g aged hard cheese, finely grated',
              '100g sourdough crumb, blitzed and toasted in brown butter',
              '150g shallots, very finely diced',
              '200ml white wine',
            ],
            steps: [
              'Simmer the celeriac half in the milk until very soft, blend until smooth and season.',
              'Sweat the shallots and diced celeriac without colour, add the barley and toast for two minutes.',
              'Add the wine and reduce, then cook the barley in hot stock, a ladle at a time, for about 30 minutes, until tender with a slight bite.',
              'Spread on a tray to cool if making ahead; it keeps for two days covered.',
              'To order, warm the barley with a little stock, fold through the purée and the cheese, and season.',
              'Sauté the mushrooms hard in a hot pan, then spoon them over with the crumb.',
            ],
          },
        ],
      },
    ],
  },
];

/** Enough preparations for the list to scroll, with names of the lengths kitchens actually write. */
const MORE = [
  'Chicken liver parfait with port jelly and toasted brioche',
  'Smoked haddock and leek chowder with crisp bacon and chives',
  'Pressed ham hock terrine with piccalilli and pea shoots',
  'Twice-baked cheese soufflé with mustard cream sauce',
  'Braised lamb shoulder with rosemary, anchovy and white beans',
  'Sticky toffee pudding with salted caramel and clotted cream',
  'Dark chocolate tart with crème fraîche and blood orange',
  'Vanilla panna cotta with poached rhubarb and ginger crumb',
  'Roast cod with crushed potatoes, mussels and saffron butter',
  'Butternut squash velouté with sage brown butter and seeds',
  'Pork belly with black pudding, apple and cider sauce',
  'Lemon posset with shortbread and macerated berries',
  'Pickled shallot rings',
  'Herb oil',
  'Pastry cream',
  'Sweet shortcrust pastry for tart cases, blind baked',
  'Treacle tart with lemon zest and clotted cream',
  'Mushroom duxelles for the beef Wellington',
  'Vegetable nage',
  'Fish velouté',
  'Garlic and herb focaccia',
  'Crème anglaise',
  'Parsley root purée with brown butter and nutmeg',
  'Venison loin with celeriac, blackberries and juniper sauce',
];

export const COMPOSITION: NotebookSpec = {
  ...LIBRARY,
  ingredients: [
    ...LIBRARY_INGREDIENTS,
    { name: 'Heritage carrots', allergens: [] },
    { name: 'Hazelnuts', allergens: ['tree-nuts:hazelnut'] },
    { name: 'Brown butter', allergens: ['milk'] },
    { name: 'Honey', allergens: [] },
    { name: 'Duck legs', allergens: [] },
    { name: 'Red cabbage', allergens: [] },
    { name: 'Madeira', allergens: ['sulphites'] },
    { name: 'Juniper berries', allergens: [] },
    { name: 'Star anise', allergens: [] },
    { name: 'Cider vinegar', allergens: ['sulphites'] },
    { name: 'Bramley apples', allergens: [] },
    { name: 'Demerara sugar', allergens: [] },
    { name: 'Celeriac', allergens: ['celery'] },
    { name: 'Whole milk', allergens: ['milk'] },
    { name: 'Sourdough crumb', allergens: ['cereals-gluten:wheat'] },
    { name: 'Pearl barley', allergens: ['cereals-gluten:barley'] },
    { name: 'Wild mushrooms', allergens: [] },
    { name: 'Aged hard cheese', allergens: ['milk'] },
    { name: 'Veal stock', allergens: [] },
  ],
  preparations: [
    ...LIBRARY.preparations,
    ...LONG,
    ...MORE.map((name) => ({
      name,
      formulations: [{ ...established, revisions: [{ yield: '1 batch', lines: ['5g salt', '30ml olive oil', '100g shallots, finely diced'], steps: ['Prepare the base as written in the house method.', 'Season, label and hold as for the section.'] }] }],
    })),
  ],
};
