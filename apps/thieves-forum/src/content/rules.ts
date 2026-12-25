// How to play copy (SPEC §6.19): seven cards, one idea each. DRAFT: wording is for Foster's review at
// checkpoint C3. Pure data. Each card's picture is the scripted scene with the same `id`
// (`src/host/scene/rules/scripts.ts`), and `controls` names the phone controls the card is about:
// the scene's phone panel highlights exactly these (a unit test pins it), and a card with none shows
// no panel (SPEC §6.19, C3 note).

export interface RulesCopy {
  readonly id: string;
  readonly title: string;
  /** Max 160 characters (tested): the TV reads it from across the room. */
  readonly body: string;
  readonly note?: string;
  /** The phone controls this card performs, in the order the scene highlights them; empty = none. */
  readonly controls: readonly RulesControl[];
}

/** A control on the phone (SPEC §6.17): the joystick, the context main button, a stall tile's GRAB, etc. */
export type RulesControl = 'stick' | 'main' | 'grab' | 'toss' | 'tip' | 'catch' | 'ask';

/** Marks every string below as unreviewed draft copy (BUILD_PLAN §8, TF15). */
export const RULES_COPY_STATUS = 'DRAFT' as const;

export const RULES_COPY: readonly RulesCopy[] = [
  {
    id: 'blend',
    title: 'Blend in',
    body: "You're one of the shoppers. Your phone shows your outfit. Nobody else knows which one is you.",
    controls: [],
  },
  {
    id: 'denarii',
    title: 'Most denarii wins',
    body: 'Buy cheap, sell to shoppers, or... help yourself. Everything in your pack counts at full value.',
    controls: [],
  },
  {
    id: 'swipe',
    title: 'Swipe from the counter',
    body: "Hold GRAB while the merchant isn't watching (greyed when he is). If he looks at you mid-grab, you're caught: let go when he starts to turn!",
    controls: ['grab'],
  },
  {
    id: 'pickpocket',
    title: 'Pickpocket',
    body: "Get behind someone and hold PICKPOCKET, walking with them (greyed while they watch). If they or a shopper nearby face you, you're caught.",
    controls: ['stick', 'main'],
  },
  {
    id: 'distract',
    title: 'Distract',
    body: 'Toss a coin: a shopper stops to pick it up. Ask about a back-shelf item: grab fast while he fetches it. Pick up coins you find.',
    controls: ['toss', 'ask', 'grab'],
  },
  {
    id: 'guards',
    title: 'Guards',
    body: "Don't get seen in the act. If someone shouts THIEF, break line of sight and blend back in.",
    controls: ['stick'],
  },
  {
    id: 'catch',
    title: 'Catch other thieves',
    body: 'Grab them mid-steal for their purse, or tip the guard from anywhere to stay hidden.',
    controls: ['catch', 'tip'],
  },
];
