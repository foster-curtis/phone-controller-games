// How to play card copy (SPEC §6.15, PLATFORM decision #12). DRAFT: the wording is a first pass for
// Foster's review at C5; card 5 (ramps and slides) uses SPEC §6.15's wording. Illustrations are the
// 2D manifest's `howto1`–`howto6` names (art swaps the files behind them, CTM17).
import type { Asset2DName } from '../assets/2d';

/** Marks the copy below as unreviewed until C5 signs it off. */
export const HOWTO_COPY_STATUS = 'DRAFT' as const;

export interface HowToCard {
  title: string;
  body: string;
  note?: string;
  /** 2D manifest name of this card's illustration. */
  image: Asset2DName;
}

export const HOWTO_CARDS: readonly HowToCard[] = [
  {
    title: 'A monkey got out!',
    body: 'One player is the monkey and plays on their phone. Everyone else is a zookeeper on the TV.',
    image: 'howto1',
  },
  {
    title: 'Same speed.',
    body: 'The monkey runs exactly as fast as you. Chasing alone never works.',
    image: 'howto2',
  },
  {
    title: 'Talk and surround.',
    body: 'The map in the middle shows your team, never the monkey. Call out where it is and cut it off.',
    image: 'howto3',
  },
  {
    title: 'Dive with your net.',
    body: "Press DIVE to swing. Miss, and you're down for a second.",
    image: 'howto4',
  },
  {
    title: 'Ramps and slides.',
    body: "Ramps go both ways. Slides only go down, and once you're on one you can't stop. Wait at the bottom!",
    image: 'howto5',
  },
  {
    title: 'Monkey: survive 90 seconds.',
    body: "Your phone shows every keeper. Don't get cornered.",
    image: 'howto6',
  },
];

/** Cards the round machine counts (`RULES_CARDS` in src/host/round/config.ts) must match this. */
export const HOWTO_CARD_COUNT = HOWTO_CARDS.length;
