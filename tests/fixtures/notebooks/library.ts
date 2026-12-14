/**
 * The library fixture: a small but varied notebook for the Library, the editor
 * and the design journeys. Synthetic throughout ("Example Kitchen"; invented
 * recipes written as a cook types them). It replaces the Mep-made v14 fixture
 * and its showcase extension (retired with Mep compatibility, D168), keeping
 * the cases those journeys relied on, in native terms:
 *
 * - a kitchen formulation in force on its own, beside one that is the chef's
 *   own practice (Romesco sauce, Hollandaise);
 * - nested preparations, live through the formulation in force (jus on stock,
 *   short rib on jus, glaze on dashi);
 * - several revisions with the chef's notes (Romesco sauce);
 * - an experimental formulation that is never in force by default (Shaved
 *   fennel salad), and one with nothing recorded yet (Soda bread trial);
 * - lines without quantities, a recipe without a yield, allergens recorded,
 *   recorded as none, and not recorded;
 * - dishes with preparation and ingredient lines, a plating photo, a product
 *   with a label photo, and a menu.
 * - W5: a supplier for the product; an archived ingredient used nowhere, an
 *   archived dish on an archived menu (archived records keep their links).
 */

import type { NotebookSpec, PreparationSpec } from './build';

export const KITCHEN = 'Example Kitchen';

const established = { classification: 'workplace' as const, development: 'established' as const };

export const LIBRARY_PREPARATIONS: PreparationSpec[] = [
  {
    name: 'Chicken stock',
    formulations: [{ ...established, revisions: [{ yield: '3 l', lines: ['2kg chicken bones', '1 onion', '3l water'], steps: ['Cover the bones with cold water and bring to a bare simmer', 'Skim, add the onion and simmer for 4 hours', 'Strain and cool quickly'] }] }],
  },
  {
    name: 'Romesco sauce',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '1 l',
            lines: ['4 red peppers, roasted, peeled', '100g blanched almonds, toasted', '3 garlic cloves', '30ml sherry vinegar', '200ml olive oil', 'salt, to taste', '100ml chicken stock'],
            steps: ['Roast the peppers in the oven at 220°C, 25 min', 'Blitz the nuts and garlic in the blender, 2 min', 'Blend in the oil slowly, 3 min'],
          },
          {
            yield: '1 l',
            note: 'More vinegar: it needed lifting',
            lines: ['4 red peppers, roasted, peeled', '100g blanched almonds, toasted', '3 garlic cloves', '40ml sherry vinegar', '200ml olive oil', 'salt, to taste', '100ml chicken stock'],
            steps: ['Roast the peppers in the oven at 220°C, 25 min', 'Blitz the nuts and garlic in the blender, 2 min', 'Blend in the oil slowly, 3 min'],
          },
        ],
      },
      {
        name: 'My own',
        classification: 'personal',
        personalPractice: true,
        revisions: [
          {
            yield: '1 l',
            lines: ['4 red peppers, roasted, peeled', '100g blanched almonds, toasted', '3 garlic cloves', '40ml sherry vinegar', '200ml olive oil', 'salt, to taste'],
            steps: ['Roast the peppers in the oven at 220°C, 25 min', 'Blitz the nuts and garlic in the blender, 2 min', 'Blend in the oil slowly, 3 min'],
          },
        ],
      },
    ],
  },
  {
    name: 'Soda bread',
    formulations: [
      { ...established, revisions: [{ yield: '2 each', lines: ['500g plain flour', '1 tsp bicarbonate of soda', '10g salt', '450ml buttermilk'], steps: ['Heat the oven to 200°C', 'Mix the dry ingredients, then the buttermilk, to a soft dough', 'Shape two rounds, cut a deep cross and bake for 30 min'] }] },
      { name: 'Wholemeal, from a book', classification: 'personal', revisions: [] },
    ],
  },
  { name: 'Soda bread trial', formulations: [{ classification: 'workplace', revisions: [] }] },
  {
    name: 'Brown chicken jus',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '1 l',
            lines: ['2kg chicken wings, chopped', '30ml olive oil', '200g shallots, sliced', '1 garlic bulb, halved across', '300ml white wine', '4l chicken stock', '4 sprigs thyme', '50g butter, cold, diced'],
            steps: [
              'Roast the wings at 200°C until deep golden, 40 min, turning once',
              'Colour the shallots and garlic in the oil, 8 min',
              'Deglaze the tray and the pan with the wine; reduce by two thirds',
              'Add the wings and the stock; simmer gently, skimming, 2 hours',
              'Pass through a fine chinois without pressing',
              'Reduce to 1 l, add the thyme off the heat for 5 min, then strain',
              'Mount with the butter just before service',
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Hollandaise',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '400 ml',
            lines: ['50ml white wine vinegar', '1 shallot, finely chopped', '4 egg yolks', '250g butter, clarified, warm', 'lemon juice, to taste', 'salt'],
            steps: ['Reduce the vinegar with the shallot to a tablespoon; strain', 'Whisk the yolks with the reduction and a splash of water over a bain-marie to a thick sabayon, 3 min', 'Off the heat, whisk in the butter in a thin stream', 'Season with lemon juice and salt; hold warm, not hot'],
          },
        ],
      },
      {
        name: 'Blender',
        classification: 'personal',
        personalPractice: true,
        note: 'Blender method for busy services.',
        revisions: [{ yield: '300 ml', lines: ['3 egg yolks', '15ml lemon juice', '200g butter, melted, very hot', 'salt'], steps: ['Blend the yolks and lemon juice for 10 s', 'With the motor running, pour in the hot butter in a thin stream', 'Season; keep in a warm siphon or a vacuum flask'] }],
      },
    ],
  },
  {
    name: 'Pommes purée',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '1.2 kg',
            lines: ['1kg ratte potatoes, washed, skin on', '300g butter, cold, diced', '200ml milk, hot', 'salt'],
            steps: ['Simmer the potatoes from cold in salted water until a knife slides out, about 25 min', 'Peel while hot and pass through a drum sieve', 'Dry over a low heat, stirring, 2 min', 'Beat in the butter a little at a time, then the milk', 'Pass once more for service; season'],
          },
        ],
      },
    ],
  },
  {
    name: 'Braised short rib',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '2 kg',
            lines: ['2.5kg beef short rib, on the bone, trimmed', '25g salt', '40ml olive oil', '2 onions, diced', '2 carrots, diced', '2 sticks celery, diced', '1 garlic bulb, halved', '2 tbsp tomato purée', '750ml red wine', '500ml brown chicken jus', '6 sprigs thyme', '2 bay leaves'],
            steps: [
              'Salt the ribs and leave uncovered in the fridge overnight',
              'Sear the ribs hard on all sides; set aside',
              'Colour the vegetables and garlic in the same pan, 10 min',
              'Add the tomato purée and cook out, 2 min',
              'Deglaze with the wine; reduce by half',
              'Return the ribs, add the jus and herbs; bring to a bare simmer',
              'Cover with a cartouche and lid; braise at 140°C for 3½ hours',
              'Cool in the liquor; remove the bones and press between trays',
              'Strain and reduce the liquor to a glaze',
              'Portion at 200 g; reheat in the glaze to order',
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Brioche',
    formulations: [
      {
        ...established,
        revisions: [
          {
            yield: '2 each',
            lines: ['500g strong white flour', '50g caster sugar', '10g salt', '20g fresh yeast', '6 eggs, cold', '60ml milk, cold', '300g butter, soft but cool'],
            steps: [
              'Mix the flour, sugar, salt, yeast, eggs and milk with the dough hook on low, 5 min',
              'Increase to medium and knead until the dough leaves the bowl, 10 min',
              'Add the butter a quarter at a time, mixing in fully each time',
              'Knead until smooth and glossy, 5 min more',
              'Cover and prove at room temperature for 1 hour',
              'Knock back, cover and chill overnight',
              'Divide into 12 and shape into two tins',
              'Prove until almost doubled, 2–3 hours',
              'Egg-wash and bake at 180°C, 30 min, to 94°C in the centre',
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Dashi',
    formulations: [{ ...established, revisions: [{ yield: '1 l', lines: ['1.1l water', '20g kombu', '30g katsuobushi'], steps: ['Soak the kombu in the water for 30 min', 'Heat slowly to 60°C and hold for 1 hour; remove the kombu', 'Bring to 85°C, add the katsuobushi, steep 5 min', 'Strain through muslin without pressing'] }] }],
  },
  {
    name: 'Miso glaze',
    formulations: [{ ...established, revisions: [{ yield: '400 ml', lines: ['200g white miso', '100ml mirin', '50ml sake', '50g caster sugar', '50ml dashi'], steps: ['Boil the mirin and sake for 30 s', 'Whisk in the miso and sugar over a low heat until glossy', 'Loosen with the dashi; cool and keep chilled'] }] }],
  },
  {
    name: 'Salsa verde',
    formulations: [
      {
        ...established,
        revisions: [
          {
            lines: ['1 bunch flat-leaf parsley, leaves only', 'mint, a small handful', '30g capers, rinsed', '4 anchovy fillets', '1 tbsp dijon mustard', '20ml red wine vinegar', '150ml olive oil'],
            steps: ['Chop the herbs, capers and anchovies together by hand, not too fine', 'Stir in the mustard and vinegar, then the oil', 'Make no more than two hours ahead'],
          },
        ],
      },
    ],
  },
  {
    name: 'Shaved fennel salad',
    formulations: [{ classification: 'workplace', development: 'experimental', revisions: [{ lines: ['2 fennel bulbs', '2 blood oranges, segmented', 'olive oil', 'salt'], steps: ['Shave the fennel on a mandoline into iced water', 'Dress with the orange, its juice and oil at the pass'] }] }],
  },
];

/** Allergens as a cook records them: null is "not recorded", [] is "none of the 14". */
export const LIBRARY_INGREDIENTS: NotebookSpec['ingredients'] = [
  { name: 'Chicken bones', allergens: [] },
  { name: 'Onion', allergens: [], unitWeights: { each: 160 } },
  { name: 'Water', allergens: [] },
  { name: 'Red pepper', allergens: null },
  { name: 'Blanched almonds', allergens: ['tree-nuts:almond'] },
  { name: 'Garlic', allergens: null },
  { name: 'Sherry vinegar', allergens: ['sulphites'] },
  { name: 'Olive oil', allergens: [] },
  { name: 'Salt', allergens: [] },
  { name: 'Plain flour', allergens: ['cereals-gluten:wheat'] },
  { name: 'Bicarbonate of soda', allergens: [] },
  { name: 'Buttermilk', allergens: ['milk'] },
  { name: 'Butter', allergens: ['milk'] },
  { name: 'Leeks', allergens: [] },
  // Archived and used nowhere (W5.7): out of lists and pickers, restorable, deletable.
  { name: 'Sorrel', allergens: [], archived: true },
  { name: 'Chicken wings', allergens: [] },
  { name: 'Shallots', allergens: [] },
  { name: 'White wine', allergens: ['sulphites'] },
  { name: 'Thyme', allergens: [] },
  { name: 'Bay leaf', allergens: [] },
  { name: 'White wine vinegar', allergens: ['sulphites'] },
  { name: 'Lemon juice', allergens: [] },
  { name: 'Egg yolks', allergens: ['eggs'] },
  { name: 'Eggs', allergens: ['eggs'] },
  { name: 'Ratte potatoes', allergens: [] },
  { name: 'Milk', allergens: ['milk'] },
  { name: 'Beef short rib', allergens: [] },
  { name: 'Red wine', allergens: ['sulphites'] },
  { name: 'Carrot', allergens: [] },
  { name: 'Celery', allergens: ['celery'] },
  { name: 'Tomato purée', allergens: [] },
  { name: 'Strong white flour', allergens: ['cereals-gluten:wheat'] },
  { name: 'Caster sugar', allergens: [] },
  { name: 'Fresh yeast', allergens: [] },
  { name: 'Kombu', allergens: [] },
  { name: 'Katsuobushi', allergens: ['fish'] },
  { name: 'White miso', allergens: ['soya'] },
  { name: 'Mirin', allergens: [] },
  { name: 'Sake', allergens: [] },
  { name: 'Flat-leaf parsley', allergens: [] },
  { name: 'Mint', allergens: [] },
  { name: 'Capers', allergens: [] },
  { name: 'Anchovy fillets', allergens: ['fish'] },
  { name: 'Dijon mustard', allergens: ['mustard'] },
  { name: 'Red wine vinegar', allergens: ['sulphites'] },
  { name: 'Fennel', allergens: [] },
  { name: 'Blood orange', allergens: null },
];

export const LIBRARY: NotebookSpec = {
  kitchen: KITCHEN,
  ingredients: LIBRARY_INGREDIENTS,
  preparations: LIBRARY_PREPARATIONS,
  suppliers: [{ name: 'Example Wholesale', contact: 'Orders by 2 pm' }],
  products: [{ ingredient: 'Butter', brand: 'Example Dairy', supplier: 'Example Wholesale' }],
  dishes: [
    {
      name: 'Grilled leeks, romesco',
      restriction: 'workplace',
      platingPhoto: true,
      lines: [{ preparation: 'Romesco sauce' }, { preparation: 'Soda bread' }, { ingredient: 'Leeks', state: 'grilled to order' }, { ingredient: 'Butter', inPrep: true }],
    },
    { name: 'Short rib, pommes purée', restriction: 'workplace', lines: [{ preparation: 'Braised short rib' }, { preparation: 'Pommes purée' }, { preparation: 'Salsa verde' }] },
    { name: 'Fennel and orange crudo', restriction: 'personal', lines: [{ preparation: 'Shaved fennel salad' }, { ingredient: 'Olive oil' }] },
    // Archived, still on the archived spring menu (W5.7: archived dishes stay on menus, marked).
    { name: 'Leek and salsa verde toast', restriction: 'workplace', archived: true, lines: [{ preparation: 'Soda bread' }, { ingredient: 'Leeks' }, { preparation: 'Salsa verde' }] },
  ],
  menus: [{ name: 'À la carte', days: [3, 4, 5, 6, 7], dishes: [{ name: 'Grilled leeks, romesco', price: 1450 }, { name: 'Short rib, pommes purée', price: 2600 }] },
    // An archived menu keeps its dishes.
    { name: 'Spring lunch', days: [2, 3, 4], archived: true, dishes: [{ name: 'Leek and salsa verde toast', price: 900 }, { name: 'Grilled leeks, romesco', price: 1400 }] },
  ],
};
