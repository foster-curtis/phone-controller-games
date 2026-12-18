// Fixtures for the TV UI (SPEC §6.12, §6.14; BUILD_PLAN CTM6): lobby rows, HUD view models for 2, 3
// and 4 keepers with CTM9-style rectangles, and a results record. The offline gallery
// (`/?gallery=1`, `../gallery.ts`) and the jsdom tests share them. No monkey position anywhere.
import { BALANCE } from '../../content/balance';
import { MIN_PLAYERS } from '../../shared/messages';
import type { PlayerColorId } from '../../shared/theme';
import type { RoundRecord, TvLobbyRow, TvView } from '../round/types';
import type { HudModel, QuadrantModel, Rect, UiContext } from './types';

const PEOPLE: { id: string; name: string; color: PlayerColorId }[] = [
  { id: 'p1', name: 'Sam', color: 'cobalt' },
  { id: 'p2', name: 'Robin', color: 'crimson' },
  { id: 'p3', name: 'Alex', color: 'berry' },
  { id: 'p4', name: 'Jordan', color: 'sky' },
  { id: 'p5', name: 'Casey', color: 'rose' },
];

export const FIXTURE_CODE = 'ABCD';

/** `count` lobby rows with a mix of ready, monkey toggle and "been the monkey" states. */
export function lobbyRows(count: number): TvLobbyRow[] {
  return PEOPLE.slice(0, count).map((p, i) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    look: i % 2 === 0 ? 'man' : 'woman',
    ready: i % 2 === 0,
    monkeyToggle: i === 1 || i === 2,
    beenMonkey: i === 1,
    connected: i !== 3,
    leader: i === 0,
  }));
}

export function lobbyView(count: number): TvView {
  return {
    kind: 'lobby',
    players: lobbyRows(count),
    canStart: count >= MIN_PLAYERS,
    minPlayers: MIN_PLAYERS,
  };
}

/** TV size the fixture rectangles are cut for (CTM9 supplies the real ones at run time). */
export const FIXTURE_SIZE = { w: 1280, h: 720 } as const;

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Distances shown per quadrant: plain, near, close, close (meter fixtures for the gallery). */
const DISTANCES = [24.6, 12.3, 5.2, 14.9];

/** The §6.12 layouts: halves; three quadrants + panel; four quadrants. */
export function hudModel(
  keepers: 2 | 3 | 4,
  opts: { timerMs?: number; reconnecting?: number; distances?: (number | null)[] } = {},
): HudModel {
  const { w, h } = FIXTURE_SIZE;
  const hw = w / 2;
  const hh = h / 2;
  const rects: Rect[] =
    keepers === 2
      ? [rect(0, 0, hw, h), rect(hw, 0, hw, h)]
      : [rect(0, 0, hw, hh), rect(hw, 0, hw, hh), rect(0, hh, hw, hh), rect(hw, hh, hw, hh)];
  const used = rects.slice(0, keepers);
  const quadrants: QuadrantModel[] = used.map((r, i) => ({
    rect: r,
    vm: {
      playerId: PEOPLE[i]!.id,
      name: PEOPLE[i]!.name,
      color: PEOPLE[i]!.color,
      distanceM: opts.distances ? (opts.distances[i] ?? null) : DISTANCES[i]!,
      reconnecting: opts.reconnecting === i,
    },
  }));
  return {
    keepers,
    quadrants,
    panel: keepers === 3 ? rects[3]! : null,
    timerMs: opts.timerMs ?? BALANCE.roundS * 1000 - 47_000,
    // 3 keepers: large in the panel (null); 2 and 4: top center, above the map for 4 (§6.12).
    timerRect: keepers === 3 ? null : rect(hw - 70, 12, 140, 52),
    overview: rect(hw - 110, hh - 110, 220, 220),
    code: FIXTURE_CODE,
  };
}

export function record(outcome: 'caught' | 'timeUp', keepers: number): RoundRecord {
  const monkey = PEOPLE[4]!;
  const ks = PEOPLE.slice(0, keepers);
  const stats: RoundRecord['stats'] = {
    [monkey.id]: {
      distanceM: 412,
      dives: 0,
      misses: 0,
      nearestMs: 0,
      closestMissM: null,
    },
  };
  ks.forEach((k, i) => {
    stats[k.id] = {
      distanceM: 280 + i * 17,
      dives: 2,
      misses: 1,
      nearestMs: 9000 - i * 1500,
      closestMissM: 0.4,
    };
  });
  return {
    roundId: 1,
    mapId: 'fixture',
    monkeyId: monkey.id,
    outcome,
    survivalMs: outcome === 'caught' ? 63_000 : BALANCE.roundS * 1000,
    catcherId: outcome === 'caught' ? ks[0]!.id : null,
    stats,
    closestForLongestId: ks[0]!.id,
    nearMiss: { keeperId: ks[0]!.id, distanceM: 0.4 },
  };
}

export const FIXTURE_NAMES: Record<string, string> = Object.fromEntries(
  PEOPLE.map((p) => [p.id, p.name]),
);
export const FIXTURE_COLORS: Record<string, PlayerColorId> = Object.fromEntries(
  PEOPLE.map((p) => [p.id, p.color]),
);

export function resultsView(outcome: 'caught' | 'timeUp', keepers: number): TvView {
  return { kind: 'results', record: record(outcome, keepers), names: FIXTURE_NAMES };
}

/** One gallery entry: a label, the view, and its context. */
export interface GalleryEntry {
  label: string;
  view: TvView;
  ctx: UiContext;
}

/** Every `TvView` kind, with the in-round ones for 2, 3 and 4 keepers. */
export function galleryEntries(): GalleryEntry[] {
  const base: UiContext = { code: FIXTURE_CODE, colors: FIXTURE_COLORS };
  const out: GalleryEntry[] = [
    { label: 'title', view: { kind: 'title' }, ctx: base },
    { label: 'lobby (2 players, no start)', view: lobbyView(2), ctx: base },
    { label: 'lobby (4 players)', view: lobbyView(4), ctx: base },
    { label: 'lobby (5 players)', view: lobbyView(5), ctx: base },
    { label: 'how to play: card 1', view: { kind: 'howToPlay', card: 0, cards: 6 }, ctx: base },
    { label: 'pick', view: { kind: 'pick', monkeyName: 'Casey' }, ctx: base },
    { label: 'intro', view: { kind: 'intro' }, ctx: base },
  ];
  for (const n of [2, 3, 4] as const) {
    const hud = (opts?: Parameters<typeof hudModel>[1]): UiContext => ({
      ...base,
      hud: hudModel(n, opts),
    });
    out.push(
      {
        label: `${n} keepers: head start`,
        view: { kind: 'headStart', endsInMs: 6_400 },
        ctx: hud({ timerMs: BALANCE.roundS * 1000 }),
      },
      {
        label: `${n} keepers: GO!`,
        view: { kind: 'go' },
        ctx: hud({ timerMs: BALANCE.roundS * 1000 }),
      },
      { label: `${n} keepers: chase`, view: { kind: 'chase' }, ctx: hud() },
      {
        label: `${n} keepers: chase (meters near and close, one reconnecting)`,
        view: { kind: 'chase' },
        ctx: hud({ reconnecting: n - 1, distances: [6.9, 7.0, 14.9, 15.0] }),
      },
      {
        label: `${n} keepers: waiting for the monkey`,
        view: { kind: 'paused', endsInMs: 11_000 },
        ctx: hud(),
      },
      { label: `${n} keepers: resume`, view: { kind: 'resume', endsInMs: 2_100 }, ctx: hud() },
      { label: `${n} keepers: results (caught)`, view: resultsView('caught', n), ctx: base },
    );
  }
  out.push(
    {
      label: 'caught',
      view: { kind: 'caught', catcherName: 'Alex', catcherColor: 'berry' },
      ctx: base,
    },
    { label: "time's up", view: { kind: 'timeUp' }, ctx: base },
    { label: 'results (time up)', view: resultsView('timeUp', 3), ctx: base },
    { label: 'called off', view: { kind: 'calledOff' }, ctx: base },
  );
  // How to play cards 2–6 go last so the pinned `view=<n>` indexes above stay put (CTM13).
  for (let card = 1; card < 6; card++) {
    out.push({
      label: `how to play: card ${card + 1}`,
      view: { kind: 'howToPlay', card, cards: 6 },
      ctx: base,
    });
  }
  return out;
}
