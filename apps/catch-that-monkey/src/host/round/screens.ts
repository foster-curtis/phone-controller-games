// What the TV and each phone show for the room's state (SPEC §6.11–§6.14, §12.4): pure views of
// the room. Countdowns travel as `endsInMs` (time left), never wall-clock times.
import { MIN_PLAYERS, type LobbyRow, type PhoneStats, type Role } from '../../shared/messages';
import { RULES_CARDS } from './config';
import { canStart } from './roster';
import type { Player, Room, Screen, TvView } from './types';

export interface ViewCtx {
  readonly state: Room;
  /** Time left on the running phase timer, ms (0 with none). */
  endsInMs(): number;
  /** Phones refused at the cap (§6.14). */
  readonly refused: ReadonlySet<string>;
}

const find = (s: Room, id: string | null | undefined): Player | undefined =>
  id == null ? undefined : s.players.find((p) => p.id === id);

/** This player's role in the current round, or null when not in it. */
export function roleOf(s: Room, id: string): Role | null {
  if (!s.round) return null;
  if (s.round.monkey === id) return 'monkey';
  return s.round.keepers.includes(id) ? 'keeper' : null;
}

function catcher(s: Room): Player | undefined {
  return find(s, s.lastRecord?.catcherId);
}

function lobbyRow(p: Player): LobbyRow {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    look: p.look,
    ready: p.ready,
    monkeyToggle: p.monkeyToggle,
    beenMonkey: p.beenMonkey,
    connected: p.connected,
  };
}

function lobbyScreen(s: Room, id: string): Screen {
  const me = find(s, id);
  return {
    kind: 'lobby',
    lobby: {
      you: id,
      leader: s.leader === id,
      players: s.players.map(lobbyRow),
      takenColors: s.players.filter((p) => p.id !== id).map((p) => p.color),
      lookRandom: me?.lookRandom ?? true,
      canStart: canStart(s),
      minPlayers: MIN_PLAYERS,
    },
  };
}

function phoneStats(s: Room, id: string, role: Role): PhoneStats {
  const r = s.lastRecord!;
  const st = r.stats[id];
  const distanceM = st?.distanceM ?? 0;
  if (role === 'monkey') {
    return {
      distanceM,
      survivalMs: r.survivalMs,
    };
  }
  return {
    distanceM,
    dives: st?.dives ?? 0,
    misses: st?.misses ?? 0,
    madeCatch: r.catcherId === id,
    closestForLongest: r.closestForLongestId === id,
  };
}

export function screenFor(ctx: ViewCtx, id: string): Screen {
  const s = ctx.state;
  const me = find(s, id);
  if (!me) {
    return ctx.refused.has(id) || s.players.length >= s.cap
      ? { kind: 'roomFull', max: s.cap }
      : lobbyScreen(s, id);
  }
  if (me.waiting) return { kind: 'waiting' };
  const leader = s.leader === id;
  const role = roleOf(s, id);
  switch (s.phase) {
    case 'lobby':
      return lobbyScreen(s, id);
    case 'howToPlay':
      return { kind: 'rules', card: s.rulesCard, cards: RULES_CARDS, leader };
    case 'paused':
    case 'resume': {
      const p = s.pause;
      // A monkey pause keeps the monkey on its own view (held phase), so its scene stays up and
      // its next input can end a stall (§6.14, BUILD_PLAN §8 [CTM11]).
      if (role === 'monkey' && p && p.reason === 'monkey') {
        return phaseScreen(s, me, role, p.held, p.heldLeftMs);
      }
      if (s.phase === 'resume') return { kind: 'resume', endsInMs: ctx.endsInMs() };
      return p?.reason === 'tv'
        ? { kind: 'paused', endsInMs: 0, reason: 'tv' }
        : { kind: 'paused', endsInMs: ctx.endsInMs() };
    }
    case 'calledOff':
      return { kind: 'calledOff' };
    default:
      break;
  }
  if (role === null) return { kind: 'waiting' };
  return phaseScreen(s, me, role, s.phase, ctx.endsInMs());
}

/** A round participant's screen in one of the round's own phases. */
function phaseScreen(
  s: Room,
  me: Player,
  role: Role,
  phase: Room['phase'],
  endsInMs: number,
): Screen {
  const id = me.id;
  const leader = s.leader === id;
  switch (phase) {
    case 'pick':
    case 'intro':
      return { kind: 'role', role, color: me.color, look: me.look };
    case 'headStart':
      return { kind: 'headStart', role, endsInMs };
    case 'go':
    case 'chase':
      return role === 'monkey'
        ? { kind: 'monkey' }
        : { kind: 'keeper', color: me.color, name: me.name, canDive: true };
    case 'caught': {
      // The monkey's phone shows the same catch cam from its snapshots (§6.13).
      if (role === 'monkey') return { kind: 'monkey' };
      const c = catcher(s);
      return { kind: 'caught', catcher: { name: c?.name ?? '', color: c?.color ?? me.color } };
    }
    case 'timeUp':
      return role === 'monkey' ? { kind: 'monkey' } : { kind: 'timeUp' };
    case 'results':
      return {
        kind: 'results',
        outcome: s.lastRecord!.outcome,
        role,
        stats: phoneStats(s, id, role),
        leader,
      };
    default:
      // lobby, howToPlay, paused, resume, calledOff: screenFor answers those.
      return lobbyScreen(s, id);
  }
}

export function tvView(ctx: ViewCtx): TvView {
  const s = ctx.state;
  const monkeyName = find(s, s.round?.monkey)?.name ?? '';
  switch (s.phase) {
    case 'lobby':
      return {
        kind: 'lobby',
        players: s.players.map((p) => ({ ...lobbyRow(p), leader: s.leader === p.id })),
        canStart: canStart(s),
        minPlayers: MIN_PLAYERS,
      };
    case 'howToPlay':
      return { kind: 'howToPlay', card: s.rulesCard, cards: RULES_CARDS };
    case 'pick':
      return { kind: 'pick', monkeyName };
    case 'intro':
      return { kind: 'intro', monkeyName };
    case 'headStart':
      return { kind: 'headStart', endsInMs: ctx.endsInMs() };
    case 'go':
      return { kind: 'go' };
    case 'chase':
      return { kind: 'chase' };
    case 'caught': {
      const c = catcher(s);
      return { kind: 'caught', catcherName: c?.name ?? '', catcherColor: c?.color ?? 'cobalt' };
    }
    case 'timeUp':
      return { kind: 'timeUp' };
    case 'results': {
      const record = s.lastRecord!;
      const names: Record<string, string> = {};
      for (const p of s.players) if (p.id in record.stats) names[p.id] = p.name;
      return { kind: 'results', record, names };
    }
    case 'paused':
      return s.pause?.reason === 'tv'
        ? { kind: 'paused', endsInMs: 0, reason: 'tv' }
        : { kind: 'paused', endsInMs: ctx.endsInMs() };
    case 'resume':
      return { kind: 'resume', endsInMs: ctx.endsInMs() };
    case 'calledOff':
      return { kind: 'calledOff' };
  }
}
