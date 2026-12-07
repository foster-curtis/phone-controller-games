// How to play copy (SPEC §6.19): seven cards, one idea each. DRAFT: wording is for Foster's review at
// checkpoint C3. Pure data; `art` names delivered `art/forum/**` SVGs (without the folder or `.svg`),
// which `src/host/ui/rules/cards.ts` composes into each card's illustration.

export interface RulesCopy {
  readonly id: string;
  readonly title: string;
  /** Max 160 characters (tested): the TV reads it from across the room. */
  readonly body: string;
  readonly note?: string;
  /** Delivered art, left to right: "<folder>/<file>" under `art/forum/`, no extension. */
  readonly art: readonly string[];
}

/** Marks every string below as unreviewed draft copy (BUILD_PLAN §8, TF15). */
export const RULES_COPY_STATUS = 'DRAFT' as const;

export const RULES_COPY: readonly RulesCopy[] = [
  {
    id: 'blend',
    title: 'Blend in',
    body: "You're one of the shoppers. Your phone shows your outfit. Nobody else knows which one is you.",
    art: ['characters/citizen/front', 'characters/citizen/side', 'characters/citizen/back'],
  },
  {
    id: 'denarii',
    title: 'Most denarii wins',
    body: 'Buy cheap, sell to shoppers, or... help yourself. Everything in your pack counts at full value.',
    art: ['items/pottery/amphora', 'effects/coin', 'items/jewelry/gold-necklace'],
  },
  {
    id: 'swipe',
    title: 'Swipe from the counter',
    body: 'Browse a stall, then hold GRAB on an item. Let go when the merchant starts to turn!',
    art: ['stalls/stall-counter', 'characters/merchant/side', 'items/spices/saffron-pouch'],
  },
  {
    id: 'pickpocket',
    title: 'Pickpocket',
    body: 'Get behind someone and hold. Shoppers may look back.',
    art: ['characters/citizen/side', 'effects/glance-swoosh', 'characters/citizen/back'],
  },
  {
    id: 'distract',
    title: 'Distract',
    body: 'Toss a coin and the merchant walks over to get it. Ask about a back-shelf item and he turns around.',
    art: ['effects/coin', 'characters/merchant/point-side', 'effects/question-bubble'],
  },
  {
    id: 'guards',
    title: 'Guards',
    body: "Don't get seen in the act. If someone shouts THIEF, break line of sight and blend back in.",
    art: ['characters/guard/front', 'effects/alert-bang', 'effects/thief-bubble'],
  },
  {
    id: 'catch',
    title: 'Catch other thieves',
    body: 'Grab them mid-steal for their purse, or tip the guard from anywhere to stay hidden.',
    art: ['characters/citizen/hands-up-front', 'effects/caught-burst', 'characters/guard/side'],
  },
];
