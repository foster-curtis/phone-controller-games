// Round machine types (SPEC §6.2, §6.3, §6.11, §6.14, §12.3). Frozen at CTMR0 (BUILD_PLAN §3):
// additive changes only, logged. The round machine is a reducer, `(state, event) → (state,
// effects)` (like Say Cheese's match): plain TS, no net or renderer imports; the host wiring runs
// the effects (timers, sends, the sim, sound). The sim owns movement and catches; the round machine
// owns everything around them (§12.3).
import type { KeeperLook, PhoneMsg, PhoneScreen, Role } from '../../shared/messages';
import type { CueName, MusicState } from '../../shared/sfx';
import type { InputSourceKind, SimEvent } from '../../shared/sim/types';
import type { PlayerColorId } from '../../shared/theme';
import type { RoundSetup } from '../../shared/viewer/types';

/** Room phases (§6.2). The sim's own phases (headStart | chase | frozen) are §12.3's. */
export type RoundPhase =
  | 'lobby'
  | 'howToPlay'
  | 'pick'
  | 'intro'
  | 'headStart'
  | 'go'
  | 'chase'
  | 'caught'
  | 'timeUp'
  | 'results'
  | 'paused'
  | 'resume'
  | 'calledOff';

/** One person in the room (listed), whether or not they play this round (§9 "bench"). */
export interface Player {
  /** Relay player id (changes on reconnect; the host re-keys by `key`). */
  id: string;
  /** Relay player key: stable per phone and room. */
  key: string;
  name: string;
  color: PlayerColorId;
  /** The keeper look this player shows (the round's pick when `lookRandom`). */
  look: KeeperLook;
  /** True while the look is the random default (decision #65). */
  lookRandom: boolean;
  monkeyToggle: boolean;
  /** Been the monkey this cycle (§6.3). */
  beenMonkey: boolean;
  ready: boolean;
  connected: boolean;
  /** Joined mid-round: waits for the next round (§6.14). */
  waiting: boolean;
  /** Join order, for the lobby and stable tie-breaks. */
  joinIndex: number;
  /** A debug bot (`?bots=`, §12.11): no phone, always ready, never leader. Added by CTM4. */
  bot?: boolean;
  /** Left mid-round (Leave game): a disconnect that never returns, removed at round end. CTM11. */
  gone?: boolean;
}

/** Why the round is paused (§6.14): the monkey dropped, or the host tab is hidden. CTM11. */
export type PauseReason = 'monkey' | 'tv';

/** A paused round (§6.14): the phase it interrupted and why it waits. CTM11. */
export interface PausedRound {
  reason: PauseReason;
  /** The phase play resumes in. */
  held: RoundPhase;
  /** Time that was left on the held phase's timer, ms (0 with none). */
  heldLeftMs: number;
}

/** The round being played: its active players, apart from the listed ones (§9 prep). */
export interface ActiveRound {
  roundId: number;
  seed: number;
  mapId: string;
  /** Player id of the monkey. */
  monkey: string;
  /** Player ids of the keepers, in sim keeper index order. */
  keepers: string[];
  /**
   * Who drives each body (§9 "2-player support"): `human` (a connected phone), `bot`, or `idle` (a
   * disconnected keeper stands still). The round machine always sets it and keeps it current; the
   * wiring maps each kind to an `InputSource`. Added by CTM4.
   */
  sources?: { monkey: InputSourceKind; keepers: InputSourceKind[] };
}

/** The whole room the reducer owns. */
export interface Room {
  phase: RoundPhase;
  /** Listed players, in join order. */
  players: Player[];
  /** The cap (MAX_PLAYERS from game.meta.ts): one value (§9 "bench"). */
  cap: number;
  leader: string | null;
  /** Null outside a round. */
  round: ActiveRound | null;
  /** How to play: the card on screen. */
  rulesCard: number;
  /** The last finished round (§6.11 v2 prep: scored matches read these). */
  lastRecord: RoundRecord | null;
  nextRoundId: number;
  nextJoinIndex: number;
  /** Set while `paused` / `resume` (§6.14); null or absent otherwise. Added by CTM11. */
  pause?: PausedRound | null;
}

/** One player's round stats (§6.11). */
export interface PlayerStats {
  distanceM: number;
  /** Keepers. */
  dives: number;
  misses: number;
  /** Time this keeper was the nearest keeper to the monkey, ms (closest for longest). */
  nearestMs: number;
  /** This keeper's closest missed dive (net to monkey, meters), or null. */
  closestMissM: number | null;
}

/** A finished round (§6.11), kept in round state for v2 scored matches. */
export interface RoundRecord {
  roundId: number;
  mapId: string;
  monkeyId: string;
  outcome: 'caught' | 'timeUp';
  /** From "GO!" to the catch, or the full round. */
  survivalMs: number;
  catcherId: string | null;
  /** Player id → stats, for everyone who played the round. */
  stats: Record<string, PlayerStats>;
  closestForLongestId: string | null;
  nearMiss: { keeperId: string; distanceM: number } | null;
}

/** Relay peer change (mirrors net-client's; the reducer can't import net-client). */
export type PeerEvent = 'joined' | 'left' | 'rejoined';

/** Host timers, run by the wiring as effects. */
export type TimerId =
  'intro' | 'headStart' | 'go' | 'ending' | 'results' | 'pause' | 'resume' | 'calledOff';

/** The host's own controls (keyboard, gamepad, TV buttons): the leader actions. */
export type HostControl = 'start' | 'howToPlay' | 'rulesNext' | 'rulesSkip' | 'continue';

/** Inputs to the reducer. */
export type RoundEvent =
  | { type: 'msg'; from: string; msg: PhoneMsg }
  | { type: 'peer'; event: PeerEvent; playerId: string; playerKey: string }
  | { type: 'timer'; timer: TimerId }
  | { type: 'control'; control: HostControl }
  /** What the sim reported this tick (catch, time up, go, slides, stats). */
  | { type: 'sim'; event: SimEvent }
  /** No monkey input for BALANCE.monkeyStallMs (BUILD_PLAN §8): treated as a monkey drop. */
  | { type: 'monkeyStall' }
  /** A monkey input arrived (ends a stall pause, BUILD_PLAN §8). Added by CTM11. */
  | { type: 'monkeyInput' }
  /** The host tab was hidden or shown (§6.14). */
  | { type: 'hidden'; hidden: boolean }
  /** Room created or reclaimed. */
  | { type: 'room'; code: string };

/** Outputs the host wiring runs. */
export type Effect =
  | { type: 'screen'; to: string; screen: PhoneScreen }
  | { type: 'tv'; view: TvView }
  | { type: 'startTimer'; timer: TimerId; ms: number }
  | { type: 'clearTimer'; timer: TimerId }
  /** Build the sim for this round and send `round` to the monkey. */
  | { type: 'startRound'; setup: RoundSetup; monkey: string }
  /** "GO!": the sim's head start ends (`Sim.startChase()`), the round clock starts. */
  | { type: 'startChase' }
  /** Stop stepping the sim (pause) or step it again (resume). */
  | { type: 'simRunning'; running: boolean }
  /** Drop the sim and the snapshot stream. */
  | { type: 'endRound' }
  | { type: 'sfx'; cue: CueName }
  | { type: 'music'; state: MusicState }
  | { type: 'kick'; to: string }
  /**
   * A dropped player came back under a new relay id (same player key, §6.14): the wiring moves
   * its per-player state (inputs, the round's ids) from `from` to `to`. Added by CTM11.
   */
  | { type: 'rekey'; from: string; to: string };

export interface Reduced {
  state: Room;
  effects: Effect[];
}

export type Reduce = (state: Room, event: RoundEvent) => Reduced;

/** One lobby row on the TV (§6.14). */
export interface TvLobbyRow {
  id: string;
  name: string;
  color: PlayerColorId;
  look: KeeperLook;
  ready: boolean;
  monkeyToggle: boolean;
  beenMonkey: boolean;
  connected: boolean;
  leader: boolean;
}

/** What the TV shows (DOM overlays and which 3D view), one value per change. */
export type TvView =
  | { kind: 'title' }
  | { kind: 'lobby'; players: TvLobbyRow[]; canStart: boolean; minPlayers: number }
  | { kind: 'howToPlay'; card: number; cards: number }
  | { kind: 'pick'; monkeyName: string }
  /** `monkeyName`: the pick is announced over the intro (CTM4: the pick phase is instant). */
  | { kind: 'intro'; monkeyName?: string }
  | { kind: 'headStart'; endsInMs: number }
  | { kind: 'go' }
  | { kind: 'chase' }
  | { kind: 'caught'; catcherName: string; catcherColor: PlayerColorId }
  | { kind: 'timeUp' }
  | { kind: 'results'; record: RoundRecord; names: Record<string, string> }
  /** `reason` (CTM11): absent means the monkey dropped. */
  | { kind: 'paused'; endsInMs: number; reason?: PauseReason }
  | { kind: 'resume'; endsInMs: number }
  | { kind: 'calledOff' };

/** A phone's screen (src/shared/messages.ts), as the reducer emits it. */
export type Screen = PhoneScreen;

export type { Role };
