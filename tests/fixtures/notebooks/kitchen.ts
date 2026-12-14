/**
 * The working kitchen fixture (W7b): the library notebook as a chef has it in
 * the middle of a season, with many drafts on the go. Fourteen preparations
 * are being worked out (a draft typed, nothing adopted yet), beside the
 * library's own two drafts: sixteen in all, so the Library's collection is
 * judged with drafts in the numbers they reach, not the two of the library
 * fixture. Synthetic throughout ("Example Kitchen").
 */

import type { NotebookSpec, PreparationSpec } from './build';
import { LIBRARY } from './library';

const inDevelopment = (name: string, lines: string[], steps: string[]): PreparationSpec => ({
  name,
  formulations: [{ classification: 'personal', development: 'experimental', revisions: [], draft: { lines, steps } }],
});

export const KITCHEN_DRAFTS: PreparationSpec[] = [
  inDevelopment('Brown butter hollandaise', ['3 egg yolks', '250g butter, browned', '1 tbsp lemon juice', 'salt'], ['Brown the butter and cool to 60°C', 'Whisk the yolks over a bain-marie', 'Add the butter slowly, then the lemon']),
  inDevelopment('Pickled shallots', ['4 shallots, sliced into rings', '100ml white wine vinegar', '50g caster sugar'], ['Bring the vinegar and sugar to the boil', 'Pour over the shallots and leave overnight']),
  inDevelopment('Burnt onion purée', ['4 onions, halved', '50g butter', 'salt'], ['Char the cut sides hard in a dry pan', 'Sweat in the butter until soft, then blend smooth']),
  inDevelopment('Smoked butter', ['250g butter, softened', 'oak chips'], ['Cold smoke the butter for 20 min', 'Whip, roll and chill']),
  inDevelopment('Tarragon oil', ['50g tarragon', '200ml grapeseed oil'], ['Blend hot for 4 min', 'Hang through muslin overnight']),
  inDevelopment('Celeriac remoulade', ['1 celeriac, cut into fine strips', '2 tbsp mayonnaise', '1 tsp Dijon mustard', 'lemon juice'], ['Salt the celeriac for 10 min', 'Squeeze dry and dress']),
  inDevelopment('Hazelnut praline', ['200g hazelnuts, roasted', '200g caster sugar'], ['Make a dry caramel', 'Pour over the nuts, cool, then blitz to a paste']),
  inDevelopment('Rhubarb compote', ['500g rhubarb, in 2cm pieces', '100g caster sugar', '1 orange, zest only'], ['Toss with the sugar and zest', 'Bake covered at 160°C for 15 min']),
  inDevelopment('Wild garlic pesto', ['100g wild garlic', '50g hard cheese, grated', '50g pine nuts, toasted', '150ml olive oil'], ['Blanch and refresh the leaves', 'Blend with the rest, keeping some texture']),
  inDevelopment('Chicken skin crumb', ['200g chicken skin', 'salt'], ['Press flat between trays and bake at 180°C until crisp', 'Drain, cool and crumble']),
  inDevelopment('Malt glaze', ['100g malt extract', '50ml soy sauce', '50ml water'], ['Simmer together until it coats a spoon']),
  inDevelopment('Lemon curd', ['4 lemons, zest and juice', '200g caster sugar', '4 eggs', '100g butter'], ['Cook over a bain-marie to 82°C', 'Pass, then whisk in the butter']),
  inDevelopment('Pea velouté', ['500g peas', '1 shallot, sliced', '500ml chicken stock', '50ml double cream'], ['Sweat the shallot, add the stock and boil', 'Add the peas for 2 min, blend and chill over ice']),
  inDevelopment('Sourdough croutons', ['200g sourdough, torn', '3 tbsp olive oil', 'salt'], ['Toss and bake at 180°C for 10 min, turning once']),
];

export const KITCHEN_NOTEBOOK: NotebookSpec = {
  ...LIBRARY,
  preparations: [...LIBRARY.preparations, ...KITCHEN_DRAFTS],
};
