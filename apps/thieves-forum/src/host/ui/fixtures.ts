// `TvView` fixtures for `?ui=<screen>` and tests (SPEC §12.7): one sample view per screen, plain data.
import { feedbackUrl } from '@pcg/catalog';
import type { RevealEntry } from '../sim/snapshot';
import { GAME_ID } from '../../shared/messages';
import type { ItemId, Outfit } from '../../content/types';
import type { PlayerColorId } from '../../shared/theme';
import type { TvLobbyPlayer, TvPodiumRow, TvView } from './types';

export const UI_SCREENS = [
  'title',
  'lobby',
  'rules',
  'roundStart',
  'play',
  'handsUp',
  'reveal',
  'transition',
  'podium',
] as const;
export type UiScreen = (typeof UI_SCREENS)[number];

export function isUiScreen(s: string): s is UiScreen {
  return (UI_SCREENS as readonly string[]).includes(s);
}

export const LOBBY_PLAYERS: TvLobbyPlayer[] = [
  { name: 'Livia', color: 'crimson', ready: true, leader: true },
  { name: 'Marcus', color: 'cobalt', ready: true, leader: false },
  { name: 'Octavia', color: 'jade', ready: false, leader: false },
  { name: 'Gaius', color: 'berry', ready: false, leader: false },
];

const loaf: ItemId = 'loaf-of-bread';
const honey: ItemId = 'honey-jar';
const cheese: ItemId = 'cheese-wheel';

export const REVEAL_ENTRIES: RevealEntry[] = [
  {
    character: 11,
    name: 'Gaius',
    color: 'berry',
    bag: 6,
    items: [{ item: loaf, value: 2 }],
    haul: 8,
    top: false,
  },
  {
    character: 12,
    name: 'Octavia',
    color: 'jade',
    bag: 14,
    items: [
      { item: honey, value: 8 },
      { item: loaf, value: 2 },
    ],
    haul: 24,
    top: false,
  },
  {
    character: 13,
    name: 'Marcus',
    color: 'cobalt',
    bag: 30,
    items: [{ item: cheese, value: 6 }],
    haul: 36,
    top: true,
  },
];

export const PODIUM_ROWS: TvPodiumRow[] = [
  { name: 'Marcus', color: 'cobalt', total: 120, place: 1 },
  { name: 'Livia', color: 'crimson', total: 95, place: 2 },
  { name: 'Octavia', color: 'jade', total: 60, place: 3 },
  { name: 'Gaius', color: 'berry', total: 41, place: 4 },
  { name: 'Quinta', color: 'sky', total: 12, place: 5 },
];

export const PREVIEW_JOIN_URL = 'https://thieves-forum.fostercurtis.dev/play?code=ABCD';

/** The fixture view for a screen; `step` picks the reveal / podium step and rules card. */
export function fixtureView(screen: UiScreen, step = 1, opts?: FixtureOptions): TvView {
  switch (screen) {
    case 'title':
      return {
        phase: 'lobby',
        code: 'ABCD',
        joinUrl: PREVIEW_JOIN_URL,
        players: [],
        canStart: false,
      };
    case 'lobby':
      return {
        phase: 'lobby',
        code: 'ABCD',
        joinUrl: PREVIEW_JOIN_URL,
        players: LOBBY_PLAYERS,
        canStart: true,
      };
    case 'rules':
      return { phase: 'rules', card: step, count: 7 };
    case 'roundStart':
      return { phase: 'roundStart', round: 2, rounds: 3, endsInMs: 3200 };
    case 'play':
      return { phase: 'play', round: 2, rounds: 3, timeLeftMs: 181_000, code: 'ABCD' };
    case 'handsUp':
      return { phase: 'handsUp', round: 2, rounds: 3 };
    case 'reveal':
      return {
        phase: 'reveal',
        reveal: { round: 2, entries: opts ? revealEntriesFor(opts) : REVEAL_ENTRIES },
        step,
      };
    case 'transition':
      return { phase: 'transition', round: 2, rounds: 3 };
    case 'podium':
      return {
        phase: 'podium',
        rows: opts ? podiumRowsFor(opts) : PODIUM_ROWS,
        feedbackUrl: feedbackUrl(GAME_ID),
        step,
      };
  }
}

// ---- TF18: eight-player and tied fixtures (`?ui=reveal|podium&players=8&tie=1`, SPEC §6.14, §6.15) ----

export interface FixtureOptions {
  /** 8 players instead of the default sample. */
  players?: 8;
  /** Tie the top two (reveal: two top earners; podium: a shared 1st place). */
  tie?: boolean;
}

/** Last-round outfits for the fixture players, one distinct look each (SPEC §6.0 fabrics). */
const OUTFITS: Outfit[] = [
  { tunic: 'woad', mantle: 'linen', hair: 1, skin: 2 },
  { tunic: 'madder', mantle: 'umber', hair: 3, skin: 4 },
  { tunic: 'olive', mantle: 'sage', hair: 0, skin: 1 },
  { tunic: 'mulberry', mantle: 'terracotta', hair: 2, skin: 3 },
  { tunic: 'terracotta', mantle: 'linen', hair: 4, skin: 0 },
  { tunic: 'sage', mantle: 'woad', hair: 5, skin: 5 },
  { tunic: 'umber', mantle: 'olive', hair: 1, skin: 4 },
  { tunic: 'linen', mantle: 'madder', hair: 0, skin: 2 },
];

const EIGHT: { name: string; color: PlayerColorId }[] = [
  { name: 'Marcus', color: 'cobalt' },
  { name: 'Livia', color: 'crimson' },
  { name: 'Octavia', color: 'jade' },
  { name: 'Gaius', color: 'berry' },
  { name: 'Quinta', color: 'sky' },
  { name: 'Titus', color: 'bone' },
  { name: 'Aulus', color: 'rose' },
  { name: 'Flavia', color: 'forest' },
];

/** Podium rows, best first. A tie shares 1st; ranks then skip (1, 1, 3, 4 …). */
export function podiumRowsFor(opts: FixtureOptions = {}): TvPodiumRow[] {
  const base: { name: string; color: PlayerColorId; total: number }[] =
    opts.players === 8
      ? EIGHT.map((p, i) => ({ ...p, total: [120, 95, 60, 41, 33, 27, 12, 4][i]! }))
      : PODIUM_ROWS.map(({ name, color, total }) => ({ name, color, total }));
  return base.map((r, i) => {
    const tied = opts.tie === true && i === 1;
    return {
      ...r,
      total: tied ? base[0]!.total : r.total,
      place: tied ? 1 : i + 1,
      outfit: OUTFITS[i]!,
    };
  });
}

/** Reveal entries, lowest haul first; `tie` makes the top two earners share the crown. */
export function revealEntriesFor(opts: FixtureOptions = {}): RevealEntry[] {
  if (opts.players !== 8) {
    return opts.tie
      ? REVEAL_ENTRIES.map((e, i) => (i === 1 ? { ...e, haul: 36, top: true } : e))
      : REVEAL_ENTRIES;
  }
  const hauls = [4, 9, 15, 22, 28, 31, 36, 36];
  return EIGHT.map((p, i) => ({
    character: 21 + i,
    name: p.name,
    color: p.color,
    bag: 5 + i * 3,
    items: i % 3 === 0 ? [{ item: loaf, value: 2 }] : [{ item: honey, value: 8 }],
    haul: !opts.tie && i === 6 ? 33 : hauls[i]!,
    top: opts.tie ? i >= 6 : i === 7,
  })).sort((a, b) => a.haul - b.haul);
}
