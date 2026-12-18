// Game messages between phones and the host (SPEC §2, §6.13, §6.14, §12.4), carried in relay
// `send.data`. Frozen at CTMR0 (BUILD_PLAN §3): additive changes only; log them under BUILD_PLAN §8
// and update SPEC §12.4. Phones send input state (stick + button bits, PLATFORM §2) and lobby
// events; the host sends each phone its screen, and the monkey alone its round setup and the
// snapshot stream (SPEC §2).
import { maxPlayers, minPlayers } from '../../game.meta';
import type { PlayerColorId } from './theme';
import type { RoundSetup, SnapshotWire } from './viewer/types';

/** Relay namespace, game ID "catch-that-monkey" (SPEC §4, decision #51). */
export const GAME_ID = 'catch-that-monkey';

/**
 * Game protocol version, sent in `join` (net-client has none of its own). The host answers a
 * mismatch, or a join without `v`, with the `outdated` screen. Bump it for any breaking change.
 */
export const CTM_PROTOCOL = 2;

/** Player cap and Start minimum (SPEC §6.1); the values live in game.meta.ts. */
export const MAX_PLAYERS = maxPlayers;
export const MIN_PLAYERS = minPlayers;
/** Name length cap. */
export const NAME_MAX = 12;

/** Button bits in the input tuple (§12.6): a keeper's DIVE (the monkey has no button, #68). */
export const BTN_DIVE = 1;
/** Stick range on the wire: ±STICK_SCALE means full tilt. */
export const STICK_SCALE = 100;

/** The two keeper looks (SPEC §6.13, decision #65). */
export type KeeperLook = 'man' | 'woman';
export const KEEPER_LOOKS: readonly KeeperLook[] = ['man', 'woman'];

/**
 * Input state (§12.6): `[x, y, buttons, seq]`. x and y are integers in ±STICK_SCALE (the
 * controller-kit joystick's output with `scale: STICK_SCALE`), y growing downward like the screen.
 * Keepers send the stick screen-relative (the host turns it by that keeper's camera yaw); the
 * monkey's phone sends it already in world space (x east, y south = the sim's +z), because the
 * monkey's camera lives on the phone. `seq` counts the monkey's inputs for prediction acks; keepers
 * send 0.
 */
export type InputTuple = [x: number, y: number, buttons: number, seq: number];

// ---- phone → host ----

export type PhoneMsg =
  /** The name step: sent on Join and again after every reconnect. `v` is CTM_PROTOCOL. */
  | { t: 'join'; name: string; v?: number }
  /** Input state, at the controller-kit sender's rate. */
  | { t: 'in'; s: InputTuple }
  | { t: 'color'; color: PlayerColorId }
  /** `random` puts the look back to the default (random per round, decision #65). */
  | { t: 'look'; look: KeeperLook | 'random' }
  | { t: 'monkeyToggle'; on: boolean }
  | { t: 'ready'; ready: boolean }
  /** Leader only (the host ignores anyone else). */
  | { t: 'start' }
  | { t: 'howToPlay' }
  | { t: 'rulesNext' }
  | { t: 'rulesSkip' }
  /** Results → lobby. */
  | { t: 'continue' }
  /** Leave game: full removal (§6.14). */
  | { t: 'leave' };

// ---- host → phone ----

/** One player row in the phone's lobby (SPEC §6.13, §6.14). */
export interface LobbyRow {
  id: string;
  name: string;
  color: PlayerColorId;
  look: KeeperLook;
  ready: boolean;
  monkeyToggle: boolean;
  /** Been the monkey this cycle (§6.3). */
  beenMonkey: boolean;
  connected: boolean;
}

/** The lobby as one phone sees it. */
export interface LobbyState {
  /** This phone's own row id. */
  you: string;
  leader: boolean;
  players: LobbyRow[];
  /** Colors another player holds. */
  takenColors: PlayerColorId[];
  /** Whether the look is still the random default. */
  lookRandom: boolean;
  canStart: boolean;
  /** Start's minimum (MIN_PLAYERS), for "Need 3 players". */
  minPlayers: number;
}

export type Role = 'monkey' | 'keeper';

/** One player's own stats on the phone's results screen (SPEC §6.11, §6.13). */
export interface PhoneStats {
  distanceM: number;
  /** Monkey. */
  survivalMs?: number;
  /** Keeper. */
  dives?: number;
  misses?: number;
  madeCatch?: boolean;
  closestForLongest?: boolean;
}

/** What each phone shows (SPEC §6.13), one message per change. */
export type PhoneScreen =
  | { kind: 'lobby'; lobby: LobbyState }
  /** How to play on the phone (controller-kit rules screen, PLATFORM decision #12). */
  | { kind: 'rules'; card: number; cards: number; leader: boolean }
  /** Role reveal, during the escape intro. The monkey's phone loads its scene meanwhile. */
  | { kind: 'role'; role: Role; color: PlayerColorId; look: KeeperLook }
  /** Head start: keepers frozen, DIVE disabled with the countdown; the monkey already runs. */
  | { kind: 'headStart'; role: Role; endsInMs: number }
  /** The keeper controller (joystick + DIVE). */
  | { kind: 'keeper'; color: PlayerColorId; name: string; canDive: boolean }
  /** The monkey's live view; it draws from `round` + `snap`. */
  | { kind: 'monkey' }
  /** Controls frozen (THWOMP or time up), before the ending banner. */
  | { kind: 'frozen' }
  | { kind: 'caught'; catcher: { name: string; color: PlayerColorId } }
  | { kind: 'timeUp' }
  | {
      kind: 'results';
      outcome: 'caught' | 'timeUp';
      role: Role;
      stats: PhoneStats;
      leader: boolean;
    }
  /** Late join (§6.14): in next round. */
  | { kind: 'waiting' }
  | { kind: 'roomFull'; max: number }
  /**
   * The monkey dropped: the round waits up to the reconnect window. `reason: 'tv'` (CTM11): the
   * host tab is hidden, no countdown.
   */
  | { kind: 'paused'; endsInMs: number; reason?: 'monkey' | 'tv' }
  /** The monkey is back: countdown to play. */
  | { kind: 'resume'; endsInMs: number }
  /** The round was called off; back to the lobby. */
  | { kind: 'calledOff' }
  /** Protocol mismatch: reload. */
  | { kind: 'outdated' };

export type HostMsg =
  /** The host took the name (trimmed and capped). */
  | { t: 'joined'; name: string }
  | { t: 'screen'; screen: PhoneScreen }
  /** The round setup, once per round, to the monkey only (§12.5). */
  | { t: 'round'; setup: RoundSetup }
  /** A snapshot (`encodeSnapshot`), at the snapshot rate, to the monkey only (§12.5). */
  | { t: 'snap'; s: SnapshotWire };

/** Trims, collapses whitespace and caps at NAME_MAX; '' when nothing is left. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

/**
 * Protocol check on a `join` (§12.4, BUILD_PLAN §8 [CTMR0]): true when the host must answer with
 * the `outdated` screen (a `v` other than CTM_PROTOCOL, or none, treated as protocol 0).
 */
export function joinOutdated(msg: { v?: number }): boolean {
  return msg.v !== CTM_PROTOCOL;
}

// ---- guards (shape only; the host still checks who may send what) ----

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStr = (v: unknown): v is string => typeof v === 'string';

const COLOR_IDS: readonly string[] = ['cobalt', 'crimson', 'berry', 'sky', 'rose'];
const BARE_PHONE = new Set(['start', 'howToPlay', 'rulesNext', 'rulesSkip', 'continue', 'leave']);

export function isInputTuple(v: unknown): v is InputTuple {
  return Array.isArray(v) && v.length === 4 && v.every(isNum);
}

export function isPhoneMsg(v: unknown): v is PhoneMsg {
  if (!isObj(v) || !isStr(v.t)) return false;
  switch (v.t) {
    case 'join':
      return isStr(v.name) && (v.v === undefined || isNum(v.v));
    case 'in':
      return isInputTuple(v.s);
    case 'color':
      return isStr(v.color) && COLOR_IDS.includes(v.color);
    case 'look':
      return v.look === 'man' || v.look === 'woman' || v.look === 'random';
    case 'monkeyToggle':
      return isBool(v.on);
    case 'ready':
      return isBool(v.ready);
    default:
      return BARE_PHONE.has(v.t);
  }
}

const SCREEN_KINDS = new Set<PhoneScreen['kind']>([
  'lobby',
  'rules',
  'role',
  'headStart',
  'keeper',
  'monkey',
  'frozen',
  'caught',
  'timeUp',
  'results',
  'waiting',
  'roomFull',
  'paused',
  'resume',
  'calledOff',
  'outdated',
]);

/** Shape check: a known screen kind (fields are the host's own output, trusted beyond that). */
export function isPhoneScreen(v: unknown): v is PhoneScreen {
  return isObj(v) && isStr(v.kind) && SCREEN_KINDS.has(v.kind as PhoneScreen['kind']);
}

export function isHostMsg(v: unknown): v is HostMsg {
  if (!isObj(v) || !isStr(v.t)) return false;
  switch (v.t) {
    case 'joined':
      return isStr(v.name);
    case 'screen':
      return isPhoneScreen(v.screen);
    case 'round':
      return isObj(v.setup) && isStr(v.setup.mapId);
    case 'snap':
      return Array.isArray(v.s);
    default:
      return false;
  }
}
