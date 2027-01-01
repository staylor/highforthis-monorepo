// The cuisines that have an emoji, by their slugs. Some aren't on the site yet, so they have theirs
// when they're added.
const CUISINES: [emoji: string, slugs: string[]][] = [
  ['🍲', ['african', 'hungarian', 'irish', 'korean']],
  ['🍗', ['american', 'chicken', 'fried-chicken', 'soul-food', 'southern', 'wings']],
  ['🥩', ['argentinian', 'brazilian', 'steakhouse']],
  ['🥢', ['asian', 'asian-fusion', 'pan-asian']],
  ['🥨', ['austrian', 'german']],
  ['🥯', ['bagels']],
  ['🍞', ['bakery']],
  ['🍛', ['bangladeshi', 'indian', 'nepalese', 'pakistani', 'sri-lankan']],
  ['🍖', ['barbecue', 'bbq']],
  ['🥞', ['breakfast', 'brunch', 'diner']],
  ['🐟', ['british', 'fish-and-chips', 'peruvian', 'portuguese', 'scandinavian']],
  ['🍔', ['burgers']],
  ['☕', ['cafe', 'coffee']],
  ['🦐', ['cajun', 'creole']],
  ['🥡', ['cantonese', 'chinese', 'sichuan', 'szechuan', 'taiwanese']],
  ['🥥', ['caribbean', 'jamaican', 'trinidadian']],
  ['🫓', ['colombian', 'ethiopian', 'salvadoran', 'venezuelan']],
  ['🥪', ['cuban', 'deli', 'delicatessen', 'sandwiches']],
  ['🍰', ['dessert', 'desserts']],
  ['🥟', ['dim-sum', 'dumplings', 'georgian', 'polish', 'russian', 'tibetan', 'ukrainian']],
  ['🍚', ['dominican', 'filipino', 'hawaiian', 'indonesian', 'poke', 'puerto-rican']],
  ['🍩', ['donuts', 'doughnuts']],
  [
    '🧆',
    [
      'egyptian',
      'falafel',
      'israeli',
      'lebanese',
      'middle-eastern',
      'palestinian',
      'syrian',
      'yemeni',
    ],
  ],
  ['🥐', ['french']],
  ['🥙', ['greek', 'gyros', 'halal', 'kebab', 'persian', 'turkish']],
  ['🌭', ['hot-dogs']],
  ['🍦', ['ice-cream']],
  ['🍝', ['italian', 'pasta']],
  ['🍣', ['japanese', 'sushi']],
  ['🫔', ['latin', 'latin-american']],
  ['🍜', ['malaysian', 'noodles', 'ramen', 'singaporean', 'thai', 'vietnamese']],
  ['🫒', ['mediterranean']],
  ['🌮', ['mexican', 'tacos', 'tex-mex']],
  ['🥘', ['moroccan', 'spanish', 'tapas']],
  ['🍕', ['pizza']],
  ['🥗', ['salad', 'salads', 'vegan', 'vegetarian']],
  ['🦞', ['seafood']],
];

const EMOJI = new Map(CUISINES.flatMap(([emoji, slugs]) => slugs.map((slug) => [slug, emoji])));

/** The emoji of a cuisine, or a plate for one that has none here */
export const cuisineEmoji = (slug?: string) => (slug && EMOJI.get(slug)) || '🍽️';
