// The audio director's cue map (SPEC §6.10.3) and its tuning constants (§6.10.5, §6.10.6). Frozen at
// AU0 as a contract: the table's shape and the constant names. Values are tuning, change freely.
// The director (src/host/audio/director.ts) reads sim events, snapshot edges, match events and
// the round clock, and plays these cues; audio never reaches into sim/ or match/ (they stay pure).
import type { MatchEvent } from '../match/types';
import type { SimEvent } from '../sim/types';
import type { CueId } from '../../audio/sounds';

/** Where a cue's trigger comes from. */
export type CueSource =
  /** A sim event, as `runtime.onSimEvents` delivers it. */
  | { kind: 'sim'; event: SimEvent['type'] }
  /** A match event, as `match.onEvent` delivers it. */
  | { kind: 'match'; event: MatchEvent['type'] }
  /** An edge the director derives by comparing this step's snapshot with the last. */
  | { kind: 'snapshot'; edge: SnapshotEdge }
  /** The director's own round clock (fixed steps while the sim runs). */
  | { kind: 'clock'; at: 'shrinkWarn' };

export type SnapshotEdge =
  /** An egg's `slamCharge` crosses one of `SLAM_TICKS` upward. */
  | 'slamTick'
  /** An egg's `slamMax` turns true. */
  | 'slamMax'
  /** A ghost's `windup` goes from 0 to > 0 (decision: no `pulseWindup` sim event). */
  | 'ghostWindup';

/** How a play's `amount` (0..1) is worked out, mapped through the cue's `scale` in the bank. */
export type CueScaling =
  /** `collision.speed` (px/s) from `BUMP_SPEED.min` (silent below) to `BUMP_SPEED.full`. */
  | 'speed'
  /** `slam.charge` (0..1) as is. */
  | 'charge';

export interface CueMapping {
  cue: CueId;
  source: CueSource;
  /** Extra condition, in words; the director implements it. */
  when?: string;
  scaling?: CueScaling;
  /** Ms after the trigger (on the audio clock). */
  delayMs?: number;
  /** Music ducking this cue starts: `DUCK.db` for `DUCK.ms`. */
  ducks?: boolean;
  /** P2 cues are cut first if scope shrinks. */
  priority: 'P1' | 'P2';
}

/** The brief's cue list, in its order. */
export const CUE_MAP: readonly CueMapping[] = [
  {
    cue: 'countdown',
    source: { kind: 'match', event: 'phase' },
    when: "phase 'countdown'; timeScale = COUNTDOWN_MS / tuning.countdown.nominalMs, so the burner_ignite boom lands on 'playing'",
    priority: 'P1',
  },
  // burner_ignite is the countdown's last step: no separate trigger on 'playing' (it would double).
  {
    cue: 'egg_bump',
    source: { kind: 'sim', event: 'collision' },
    scaling: 'speed',
    when: 'speed ≥ BUMP_SPEED.min',
    priority: 'P1',
  },
  { cue: 'slam_tick', source: { kind: 'snapshot', edge: 'slamTick' }, priority: 'P2' },
  { cue: 'slam_max', source: { kind: 'snapshot', edge: 'slamMax' }, priority: 'P1' },
  {
    cue: 'slam_release',
    source: { kind: 'sim', event: 'slam' },
    scaling: 'charge',
    priority: 'P1',
  },
  {
    cue: 'ring_out',
    source: { kind: 'sim', event: 'eliminated' },
    when: 'shrinkStart has not fired this round',
    ducks: true,
    priority: 'P1',
  },
  {
    cue: 'ring_out_hot',
    source: { kind: 'sim', event: 'eliminated' },
    when: 'shrinkStart has fired this round',
    ducks: true,
    priority: 'P1',
  },
  { cue: 'ghost_spawn', source: { kind: 'sim', event: 'ghostSpawned' }, priority: 'P1' },
  { cue: 'ghost_windup', source: { kind: 'snapshot', edge: 'ghostWindup' }, priority: 'P1' },
  { cue: 'ghost_pulse', source: { kind: 'sim', event: 'pulse' }, priority: 'P1' },
  {
    cue: 'shrink_warn',
    source: { kind: 'clock', at: 'shrinkWarn' },
    when: 'round play time reaches SIM_CONFIG.arena.holdMs − SHRINK_WARN_LEAD_MS (decision: no sim event)',
    priority: 'P1',
  },
  { cue: 'shrink_start', source: { kind: 'sim', event: 'shrinkStart' }, priority: 'P1' },
  {
    cue: 'score_ko',
    source: { kind: 'match', event: 'score' },
    when: "reason 'knockout'",
    delayMs: 500, // KO_DELAY_MS: the scorer's chime follows the loser's "wah"
    priority: 'P1',
  },
  {
    cue: 'score_survivor',
    source: { kind: 'match', event: 'score' },
    when: "reason 'survivor'",
    ducks: true,
    priority: 'P1',
  },
  { cue: 'emoji_pop', source: { kind: 'match', event: 'emoji' }, priority: 'P2' },
  {
    cue: 'player_join',
    source: { kind: 'match', event: 'joined' },
    when: "phase 'lobby'",
    priority: 'P2',
  },
  {
    cue: 'ready',
    source: { kind: 'match', event: 'ready' },
    when: "phase 'lobby' and ready turned true",
    priority: 'P2',
  },
];

// Tuning (not frozen values) -----------------------------------------------------------------

/** Bump scaling: below `min` px/s relative speed a contact is silent; `full` and up = amount 1. */
export const BUMP_SPEED = { min: 60, full: 900 } as const;

/** Slam charge thresholds that tick, and each tick's pitch (rising ratchet). */
export const SLAM_TICKS = [0.33, 0.66] as const;
export const SLAM_TICK_PITCH = [1, 1.26] as const;

/** The scorer's KO chime starts this long after the ring-out. */
export const KO_DELAY_MS = 500;

/** `shrink_warn` plays this long before the shrink starts. */
export const SHRINK_WARN_LEAD_MS = 1500;

/** Ring-out and survivor duck the music this much for this long. */
export const DUCK = { db: 6, ms: 600 } as const;

/** Music dips under the countdown (the whole countdown), so the "fwhoomp" lands cleanly. */
export const COUNTDOWN_DUCK_DB = 9;

/** Music intensity rules (§6.10.6): layer 1 from shrinkStart; layer 2 at ≤ this many eggs or minimum radius. */
export const BOIL_OVER_EGGS = 2;

/** localStorage key for the bus settings. */
export const AUDIO_STORAGE_KEY = 'pcg:audio:sunny-side';
