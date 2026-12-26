// Per-player match stats (SPEC §6.17 "Your match", C2): tallied from the round sims' `phone` events
// only, kept across the three rounds (a disconnected player's character keeps counting), and sent to
// that player's phone alone at match end, never to the TV (SPEC §6.11). Plain TS (lint).
// Definitions (§6.17): thefts = completed stall grabs (`grabbed`); a failed theft = a grab hold ended
// `caught` with no in-person or guard `caught` in the same step (the merchant's look, §6.6); times
// caught = that merchant catch + an NPC glance catch (`pickpocketFailed`) + every `caught`; close
// calls = `closeCall`; Catch!es = `rightGrab`; tip-offs = `tipPaid`; biggest item = the top `grabbed`.
import type { Content } from '../../content/types';
import type { MatchStats } from '../../shared/messages';
import type { HoldKind } from '../../shared/hold';
import type { PhoneEvent, SimEvent } from '../sim/events';
import type { PlayerId } from '../sim/types';

interface Tally {
  theftsSucceeded: number;
  theftsFailed: number;
  pickpockets: number;
  pickpocketCoins: number;
  timesCaught: number;
  closeCalls: number;
  catches: number;
  tipOffs: number;
  biggest: { item: string; value: number } | null;
}

const empty = (): Tally => ({
  theftsSucceeded: 0,
  theftsFailed: 0,
  pickpockets: 0,
  pickpocketCoins: 0,
  timesCaught: 0,
  closeCalls: 0,
  catches: 0,
  tipOffs: 0,
  biggest: null,
});

export interface MatchStatsTally {
  /** One sim step's events (only `phone` ones are read). */
  step(events: readonly SimEvent[]): void;
  /** A new round: hold ids start again (stats are kept). */
  round(): void;
  /** A new match: everything back to zero. */
  reset(): void;
  /** Leave game: that player's stats go with them. */
  forget(player: PlayerId): void;
  /** The phone's panel for this player (zeros if nothing happened). */
  view(player: PlayerId): MatchStats;
}

export function createStatsTally(content: Content): MatchStatsTally {
  const names = new Map(content.items.map((i) => [i.id, i.name]));
  const tallies = new Map<PlayerId, Tally>();
  /** `${player}:${hold}` → kind, for this round's holds. */
  let kinds = new Map<string, HoldKind>();
  const of = (p: PlayerId): Tally => {
    let t = tallies.get(p);
    if (!t) tallies.set(p, (t = empty()));
    return t;
  };

  function step(events: readonly SimEvent[]): void {
    // Players caught in person or by a guard this step: a grab ending `caught` alongside is theirs.
    const caughtNow = new Set<PlayerId>();
    for (const e of events) if (e.ch === 'phone' && e.e === 'caught') caughtNow.add(e.player);
    for (const e of events) if (e.ch === 'phone') one(e, caughtNow);
  }

  function one(e: PhoneEvent, caughtNow: ReadonlySet<PlayerId>): void {
    const key = (hold: number) => `${e.player}:${hold}`;
    switch (e.e) {
      case 'holdStart':
        kinds.set(key(e.hold), e.kind);
        return;
      case 'holdEnd': {
        const kind = kinds.get(key(e.hold));
        kinds.delete(key(e.hold));
        if (e.result === 'caught' && kind === 'grab' && !caughtNow.has(e.player)) {
          const t = of(e.player);
          t.theftsFailed += 1;
          t.timesCaught += 1;
        }
        return;
      }
      case 'grabbed': {
        const t = of(e.player);
        t.theftsSucceeded += 1;
        if (!t.biggest || e.value > t.biggest.value) t.biggest = { item: e.item, value: e.value };
        return;
      }
      case 'pickpocketed': {
        const t = of(e.player);
        t.pickpockets += 1;
        t.pickpocketCoins += e.amount;
        return;
      }
      case 'pickpocketFailed':
      case 'caught':
        of(e.player).timesCaught += 1;
        return;
      case 'closeCall':
        of(e.player).closeCalls += 1;
        return;
      case 'rightGrab':
        of(e.player).catches += 1;
        return;
      case 'tipPaid':
        of(e.player).tipOffs += 1;
        return;
      default:
        return;
    }
  }

  function view(player: PlayerId): MatchStats {
    const t = tallies.get(player) ?? empty();
    return {
      theftsSucceeded: t.theftsSucceeded,
      theftsFailed: t.theftsFailed,
      pickpockets: t.pickpockets,
      pickpocketAvg: t.pickpockets > 0 ? Math.round(t.pickpocketCoins / t.pickpockets) : null,
      timesCaught: t.timesCaught,
      closeCalls: t.closeCalls,
      catches: t.catches,
      tipOffs: t.tipOffs,
      biggest: t.biggest
        ? { ...t.biggest, name: names.get(t.biggest.item) ?? t.biggest.item }
        : null,
    };
  }

  return {
    step,
    round: () => void (kinds = new Map()),
    reset() {
      tallies.clear();
      kinds = new Map();
    },
    forget: (p) => void tallies.delete(p),
    view,
  };
}
