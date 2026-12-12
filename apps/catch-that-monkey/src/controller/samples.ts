// Sample data for every phone screen (SPEC §6.13): the `?dev=1` switcher, the e2e `?screen=<id>` start
// and the jsdom tests share it. Each sample is a plain `PhoneScreen` the host could send.
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  type LobbyRow,
  type LobbyState,
  type PhoneScreen,
} from '../shared/messages';
import type { PlayerColorId } from '../shared/theme';

const row = (
  id: string,
  name: string,
  color: PlayerColorId,
  extra: Partial<LobbyRow> = {},
): LobbyRow => ({
  id,
  name,
  color,
  look: 'man',
  ready: false,
  monkeyToggle: false,
  beenMonkey: false,
  connected: true,
  ...extra,
});

/** A lobby as phone `dev` sees it; `n` players (2..5), `leader` whether this phone leads. */
export function sampleLobby(n = 3, leader = false): LobbyState {
  const all = [
    row('dev', 'Sam', 'cobalt'),
    row('p2', 'Robin', 'crimson', { look: 'woman', ready: true }),
    row('p3', 'Alex', 'berry', { monkeyToggle: true }),
    row('p4', 'Kit', 'sky', { beenMonkey: true }),
    row('p5', 'Jo', 'rose', { ready: true }),
  ].slice(0, Math.min(Math.max(n, 1), MAX_PLAYERS));
  return {
    you: 'dev',
    leader,
    players: all,
    takenColors: all.filter((p) => p.id !== 'dev').map((p) => p.color),
    lookRandom: true,
    canStart: all.length >= MIN_PLAYERS,
    minPlayers: MIN_PLAYERS,
  };
}

export const SAMPLES: Record<string, () => PhoneScreen> = {
  lobby: () => ({ kind: 'lobby', lobby: sampleLobby(3) }),
  lobbyLeader: () => ({ kind: 'lobby', lobby: sampleLobby(4, true) }),
  lobbyCantStart: () => ({ kind: 'lobby', lobby: sampleLobby(2, true) }),
  rules: () => ({ kind: 'rules', card: 1, cards: 6, leader: false }),
  rulesLeader: () => ({ kind: 'rules', card: 1, cards: 6, leader: true }),
  roleMonkey: () => ({ kind: 'role', role: 'monkey', color: 'cobalt', look: 'man' }),
  roleKeeper: () => ({ kind: 'role', role: 'keeper', color: 'cobalt', look: 'woman' }),
  headStartKeeper: () => ({ kind: 'headStart', role: 'keeper', endsInMs: 7000 }),
  headStartMonkey: () => ({ kind: 'headStart', role: 'monkey', endsInMs: 7000 }),
  keeper: () => ({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true }),
  keeperNoDive: () => ({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: false }),
  monkey: () => ({ kind: 'monkey' }),
  frozen: () => ({ kind: 'frozen' }),
  caught: () => ({ kind: 'caught', catcher: { name: 'Robin', color: 'berry' } }),
  timeUp: () => ({ kind: 'timeUp' }),
  resultsMonkey: () => ({
    kind: 'results',
    outcome: 'timeUp',
    role: 'monkey',
    leader: false,
    stats: { distanceM: 412, survivalMs: 90000, gatesClimbed: 3, vinesSwung: 2 },
  }),
  resultsMonkeyCaught: () => ({
    kind: 'results',
    outcome: 'caught',
    role: 'monkey',
    leader: false,
    stats: { distanceM: 268, survivalMs: 54300, gatesClimbed: 1, vinesSwung: 0 },
  }),
  resultsKeeper: () => ({
    kind: 'results',
    outcome: 'caught',
    role: 'keeper',
    leader: false,
    stats: { distanceM: 301, dives: 4, misses: 3, madeCatch: true, closestForLongest: true },
  }),
  resultsLeader: () => ({
    kind: 'results',
    outcome: 'timeUp',
    role: 'keeper',
    leader: true,
    stats: { distanceM: 355, dives: 5, misses: 5 },
  }),
  waiting: () => ({ kind: 'waiting' }),
  roomFull: () => ({ kind: 'roomFull', max: MAX_PLAYERS }),
  paused: () => ({ kind: 'paused', endsInMs: 15000 }),
  resume: () => ({ kind: 'resume', endsInMs: 3000 }),
  calledOff: () => ({ kind: 'calledOff' }),
  outdated: () => ({ kind: 'outdated' }),
};

export const SAMPLE_IDS = Object.keys(SAMPLES);
