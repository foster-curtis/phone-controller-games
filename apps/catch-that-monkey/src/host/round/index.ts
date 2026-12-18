// The round machine (SPEC §6.2, §6.3, §6.11, §6.14, §6.15, §12.3): the whole room and round as a
// headless reducer. lobby → howToPlay (first Start) → pick → intro → headStart → go → chase
// → caught | timeUp → results → lobby. Events in, effects out: timers are effects and the clock is
// injected (`now`), the sim is built and stepped by the wiring (`startRound`, `simRunning`,
// `startChase`, `endRound`) and read through `RoomSim`. Only the host sim's events end a round; no
// phone message can. Lifecycle (§6.14, CTM11): late joiners wait, a dropped keeper's body goes idle
// and comes back by player key, the monkey's drop (relay `left` or a `monkeyStall`) pauses the round
// up to the reconnect window, then a resume countdown or a call-off; Leave game is full removal; a
// hidden host tab pauses with the phones told. Players gone at a round's end leave the room.
import { openRulesOverview, stepRulesOverview } from '@pcg/game-kit';
import type { Rng, RulesAction, RulesSource } from '@pcg/game-kit';
import { BALANCE, ticks } from '../../content/balance';
import { mapById, mapsFor } from '../../content/maps';
import type { MapDef } from '../../content/maps/types';
import { cleanName, joinOutdated, MAX_PLAYERS, type PhoneMsg } from '../../shared/messages';
import type { InputSourceKind } from '../../shared/sim/types';
import { PHASE_MS, RULES_CARDS } from './config';
import { markMonkey, pickMonkey, roundPool, settleCycle } from './pick';
import {
  createTally,
  finishRecord,
  tallyEvent,
  type Ending,
  type SimTotals,
  type Tally,
} from './record';
import { addPlayer, canStart, removePlayer, resolveLeader, rollLooks } from './roster';
import { roleOf, screenFor, tvView, type ViewCtx } from './screens';
import type {
  Effect,
  HostControl,
  PauseReason,
  Player,
  Room,
  RoundEvent,
  RoundPhase,
  Screen,
  TimerId,
  TvView,
} from './types';

export type { SimTotals } from './record';

/** What the round machine reads from the sim side; the wiring implements it. */
export interface RoomSim {
  /** End-of-round totals no event carries, read once when the round ends (§6.11). */
  totals(): SimTotals;
}

export interface RoomOptions {
  /** The room's seeded RNG (game-kit `rngStream(seed, …)`): monkey pick, map pick, looks, seeds. */
  rng: Rng;
  /** Monotonic ms (`performance.now()` on the host): countdowns on timed screens. */
  now: () => number;
  sim: RoomSim;
  /** Debug `?timeScale=` (§12.11): every timer runs this many times faster. Default 1. */
  timeScale?: number;
  /** Debug `?map=` (§12.11): a registry map id instead of the keeper count's pick. */
  mapId?: string;
  /** Debug `?bots=` (§12.11): bot players added to the room at creation. */
  bots?: number;
  /** The maps for a keeper count. Default: the registry's `mapsFor` (§6.5). */
  maps?: (keepers: number) => readonly MapDef[];
}

export interface RoomMachine {
  /** Applies one event; returns what the host wiring must do. */
  dispatch(event: RoundEvent): Effect[];
  readonly state: Readonly<Room>;
  tvView(): TvView;
  screenFor(playerId: string): Screen;
}

/** Room phases in which the sim is stepped (§12.3). */
const SIM_RUNNING: readonly RoundPhase[] = ['headStart', 'go', 'chase'];
/**
 * Phases whose sim events count: the running ones, plus a pause, where the wiring still finishes a
 * slide in progress (§6.14), so a catch or time up then ends the round as usual.
 */
const SIM_PHASES: readonly RoundPhase[] = [...SIM_RUNNING, 'paused', 'resume'];
/** Phases a monkey drop pauses (§6.14): the round is on and the monkey is needed. */
const MONKEY_PHASES: readonly RoundPhase[] = ['intro', 'headStart', 'go', 'chase'];
/** Phases a hidden host tab pauses (§6.14): the round's own moments, endings included. */
const TV_PHASES: readonly RoundPhase[] = [...MONKEY_PHASES, 'caught', 'timeUp'];

const LEADER_MSGS: Partial<Record<PhoneMsg['t'], HostControl>> = {
  start: 'start',
  howToPlay: 'howToPlay',
  rulesNext: 'rulesNext',
  rulesSkip: 'rulesSkip',
  continue: 'continue',
};

export function emptyRoom(): Room {
  return {
    phase: 'lobby',
    players: [],
    cap: MAX_PLAYERS,
    leader: null,
    round: null,
    rulesCard: 0,
    lastRecord: null,
    nextRoundId: 1,
    nextJoinIndex: 0,
    pause: null,
  };
}

export function createRoom(opts: RoomOptions): RoomMachine {
  const { rng, now, sim } = opts;
  const timeScale = opts.timeScale && opts.timeScale > 0 ? opts.timeScale : 1;
  const maps = opts.maps ?? mapsFor;
  const s = emptyRoom();
  const roundTicks = ticks(BALANCE.roundS);

  let timer: { id: TimerId; deadline: number } | null = null;
  let rulesSource: RulesSource = 'firstStart';
  let rulesSeen = false;
  let tally: Tally | null = null;
  /** The monkey went silent for monkeyStallMs (§6.14, BUILD_PLAN §8); cleared by its next input. */
  let monkeyStalled = false;
  let tvHidden = false;
  /** What is left of the monkey's reconnect window (real ms), kept across a TV pause. */
  let windowLeftMs = 0;
  /** The held phase's timer, restarted with its time left on resume. */
  let heldTimer: TimerId | null = null;
  /** Relay player id → key, from peer events (a join message carries no key). */
  const keys = new Map<string, string>();
  const refused = new Set<string>();
  const sent = new Map<string, string>();
  let sentTv = '';
  let out: Effect[] = [];

  const ctx: ViewCtx = {
    state: s,
    refused,
    endsInMs: () => (timer ? Math.max(0, Math.round(timer.deadline - now())) : 0),
  };
  const find = (id: string): Player | undefined => s.players.find((p) => p.id === id);

  for (let i = 1; i <= (opts.bots ?? 0); i++) {
    addPlayer(s, { id: `bot-${i}`, key: '', name: `Bot ${i}`, bot: true }, rng);
  }

  // ---- timers ----

  /** `raw`: `ms` is already scaled (time left on an interrupted timer). */
  function startTimer(id: TimerId, ms: number, raw = false): void {
    stopTimer();
    const t = Math.round(raw ? ms : ms / timeScale);
    timer = { id, deadline: now() + t };
    out.push({ type: 'startTimer', timer: id, ms: t });
  }

  function stopTimer(): void {
    if (timer) out.push({ type: 'clearTimer', timer: timer.id });
    timer = null;
  }

  const timerLeft = (): number => (timer ? Math.max(0, Math.round(timer.deadline - now())) : 0);

  // ---- transitions ----

  function openRules(source: RulesSource): void {
    rulesSource = source;
    if (source === 'firstStart') rulesSeen = true;
    s.rulesCard = openRulesOverview(source, RULES_CARDS).card;
    s.phase = 'howToPlay';
  }

  function stepRules(action: RulesAction): void {
    const r = stepRulesOverview(
      { source: rulesSource, card: s.rulesCard, cards: RULES_CARDS },
      action,
    );
    if (!r.done) {
      s.rulesCard = r.state.card;
      return;
    }
    s.rulesCard = 0;
    s.phase = 'lobby';
    if (r.source === 'firstStart' && canStart(s)) beginRound();
  }

  function pickMap(keepers: number): MapDef | null {
    const forced = opts.mapId === undefined ? undefined : mapById(opts.mapId);
    if (forced) return forced;
    const list = maps(keepers);
    return list.length > 0 ? rng.pick(list) : null;
  }

  /** Pick (§6.3) and map pick (§6.5) happen at once; the TV announces the monkey over the intro. */
  function beginRound(): void {
    s.phase = 'pick';
    const monkey = pickMonkey(s.players, rng);
    const keepers = roundPool(s.players).filter((p) => p !== monkey);
    const def = monkey ? pickMap(keepers.length) : null;
    if (!monkey || !def) {
      s.phase = 'lobby';
      return;
    }
    rollLooks([monkey, ...keepers], rng);
    const seed = rng.int(0, 0x7fffffff);
    s.round = {
      roundId: s.nextRoundId++,
      seed,
      mapId: def.id,
      monkey: monkey.id,
      keepers: keepers.map((p) => p.id),
    };
    s.round.sources = sources();
    tally = createTally(keepers.length);
    out.push({
      type: 'startRound',
      monkey: monkey.id,
      setup: {
        roundId: s.round.roundId,
        mapId: def.id,
        keepers: keepers.map((p) => ({ name: p.name, color: p.color, look: p.look })),
        seed,
        roundTicks,
      },
    });
    // Built, not stepped: the intro is presentation; the head start sets the sim running.
    out.push({ type: 'simRunning', running: false });
    s.phase = 'intro';
    startTimer('intro', PHASE_MS.intro);
  }

  function endRound(ending: Ending): void {
    const round = s.round!;
    clearPause();
    s.lastRecord = finishRecord(round, roundTicks, tally!, ending, sim.totals());
    markMonkey(s.players, round.monkey);
    s.phase = ending.outcome;
    out.push({ type: 'music', state: 'off' });
    startTimer('ending', ending.outcome === 'caught' ? PHASE_MS.catchCam : PHASE_MS.victoryDance);
  }

  function toLobby(): void {
    stopTimer();
    clearPause();
    s.round = null;
    tally = null;
    // Gone at the round's end: out of the room and the rotation history (§6.3, §6.14).
    for (const p of [...s.players]) if (!p.bot && (!p.connected || p.gone)) drop(p.id);
    for (const p of s.players) p.waiting = false;
    s.phase = 'lobby';
    out.push({ type: 'music', state: 'lobby' });
  }

  function drop(id: string): void {
    removePlayer(s, id);
    sent.delete(id);
  }

  // ---- pause, resume, call-off (§6.14) ----

  function clearPause(): void {
    s.pause = null;
    monkeyStalled = false;
  }

  const monkeyPlayer = (): Player | undefined => (s.round ? find(s.round.monkey) : undefined);

  function monkeyAway(): boolean {
    const m = monkeyPlayer();
    return !m || !m.connected || monkeyStalled;
  }

  /** Freezes the phase in play: its timer's time left is kept, the sim stops. */
  function hold(reason: PauseReason): void {
    s.pause = { reason, held: s.phase, heldLeftMs: timer ? timerLeft() : 0 };
    heldTimer = timer?.id ?? null;
    stopTimer();
    out.push({ type: 'simRunning', running: false });
    windowLeftMs = Math.round(PHASE_MS.monkeyWindow / timeScale);
  }

  function pauseFor(reason: PauseReason): void {
    const p = s.pause!;
    if (p.reason === 'monkey' && s.phase === 'paused' && timer?.id === 'pause') {
      windowLeftMs = timerLeft(); // the window keeps what is left while the TV is away
    }
    p.reason = reason;
    s.phase = 'paused';
    if (reason === 'monkey') startTimer('pause', windowLeftMs, true);
    else stopTimer(); // a hidden TV counts nothing down
  }

  /**
   * Brings the pause state in line with the monkey and the TV after any event: pause when the TV is
   * hidden or the monkey is away, count down to resume when neither is true any more.
   */
  function settlePause(): void {
    if (!s.round) return;
    const p = s.pause;
    if (!p) {
      if (tvHidden && TV_PHASES.includes(s.phase)) {
        hold('tv');
        pauseFor('tv');
      } else if (monkeyAway() && MONKEY_PHASES.includes(s.phase)) {
        hold('monkey');
        pauseFor('monkey');
      }
      return;
    }
    const away = monkeyAway() && MONKEY_PHASES.includes(p.held);
    if (tvHidden) {
      if (s.phase !== 'paused' || p.reason !== 'tv') pauseFor('tv');
    } else if (away) {
      if (s.phase !== 'paused' || p.reason !== 'monkey') pauseFor('monkey');
    } else if (s.phase !== 'resume') {
      // A new drop during the countdown is a new trigger: a full window again.
      windowLeftMs = Math.round(PHASE_MS.monkeyWindow / timeScale);
      s.phase = 'resume';
      startTimer('resume', PHASE_MS.resume);
    }
  }

  function resumePlay(): void {
    const p = s.pause!;
    s.pause = null;
    s.phase = p.held;
    if (heldTimer) startTimer(heldTimer, p.heldLeftMs, true);
    heldTimer = null;
    if (SIM_RUNNING.includes(p.held)) out.push({ type: 'simRunning', running: true });
  }

  /** No results; the monkey doesn't count as having been the monkey (§6.14). */
  function callOff(): void {
    stopTimer();
    clearPause();
    heldTimer = null;
    tally = null;
    s.phase = 'calledOff';
    out.push({ type: 'simRunning', running: false }, { type: 'endRound' });
    out.push({ type: 'music', state: 'off' });
    startTimer('calledOff', PHASE_MS.calledOff);
  }

  // ---- lifecycle (§6.14) ----

  /** Leave game: full removal. In a round, a disconnect that never returns; the monkey calls it off. */
  function leave(p: Player): void {
    out.push({ type: 'kick', to: p.id });
    if (!s.round || roleOf(s, p.id) === null) {
      drop(p.id);
      return;
    }
    p.connected = false;
    p.gone = true;
    p.key = ''; // never matched by a later rejoin
    const live = MONKEY_PHASES.includes(s.pause?.held ?? s.phase);
    if (s.round.monkey === p.id && live) callOff();
  }

  /** The same phone (player key) back under a new relay id takes its seat back (§6.14). */
  function rekey(p: Player, to: string): void {
    const from = p.id;
    p.id = to;
    sent.delete(from);
    if (s.leader === from) s.leader = to;
    const r = s.round;
    if (r) {
      if (r.monkey === from) r.monkey = to;
      r.keepers = r.keepers.map((k) => (k === from ? to : k));
    }
    const rec = s.lastRecord;
    if (rec) {
      const sw = (id: string | null) => (id === from ? to : id);
      if (rec.stats[from]) {
        rec.stats[to] = rec.stats[from]!;
        delete rec.stats[from];
      }
      rec.monkeyId = sw(rec.monkeyId)!;
      rec.catcherId = sw(rec.catcherId);
      rec.closestForLongestId = sw(rec.closestForLongestId);
      if (rec.nearMiss) rec.nearMiss.keeperId = sw(rec.nearMiss.keeperId)!;
    }
    out.push({ type: 'rekey', from, to });
  }

  // ---- events ----

  function control(c: HostControl): void {
    switch (c) {
      case 'start':
        if (s.phase !== 'lobby' || !canStart(s)) return;
        if (rulesSeen) beginRound();
        else openRules('firstStart');
        return;
      case 'howToPlay':
        if (s.phase === 'lobby') openRules('lobby');
        return;
      case 'rulesNext':
      case 'rulesSkip':
        if (s.phase === 'howToPlay') stepRules(c === 'rulesNext' ? 'next' : 'skip');
        return;
      case 'continue':
        if (s.phase === 'results') toLobby();
        return;
    }
  }

  function onTimer(id: TimerId): void {
    if (!timer || timer.id !== id) return; // stale: cleared or replaced
    timer = null;
    if (id === 'intro' && s.phase === 'intro') {
      s.phase = 'headStart';
      out.push({ type: 'simRunning', running: true });
      startTimer('headStart', PHASE_MS.headStart);
    } else if (id === 'headStart' && s.phase === 'headStart') {
      s.phase = 'go';
      // "GO!" (§6.16, #78): hats up, the sting, the chase loop. Other cues are CTM12/CTM14's.
      out.push(
        { type: 'startChase' },
        { type: 'sfx', cue: 'hatsUp' },
        { type: 'sfx', cue: 'goSting' },
        { type: 'music', state: 'chase' },
      );
      startTimer('go', PHASE_MS.go);
    } else if (id === 'go' && s.phase === 'go') {
      s.phase = 'chase'; // the sim's own round clock decides time up from here
    } else if (id === 'ending' && (s.phase === 'caught' || s.phase === 'timeUp')) {
      s.phase = 'results';
      out.push({ type: 'endRound' });
      startTimer('results', PHASE_MS.results);
    } else if (id === 'results' && s.phase === 'results') {
      toLobby();
    } else if (id === 'pause' && s.phase === 'paused') {
      callOff();
    } else if (id === 'resume' && s.phase === 'resume') {
      resumePlay();
    } else if (id === 'calledOff' && s.phase === 'calledOff') {
      toLobby();
    }
  }

  function onMsg(from: string, msg: PhoneMsg): void {
    const lobby = s.phase === 'lobby';
    const between = lobby || s.phase === 'howToPlay' || s.phase === 'results';
    if (msg.t === 'join') {
      // An old phone (CTM_PROTOCOL mismatch, or no `v`) gets the reload screen, never a seat (§12.4).
      if (joinOutdated(msg)) {
        out.push({ type: 'screen', to: from, screen: { kind: 'outdated' } });
        return;
      }
      const name = cleanName(msg.name);
      if (!name) return;
      const p = find(from);
      if (p) {
        if (lobby) p.name = name;
        return;
      }
      // A joiner mid-round waits for the next round (§6.14).
      const waiting = !lobby && s.phase !== 'howToPlay';
      const key = keys.get(from) ?? '';
      if (s.players.length >= s.cap) {
        // At the cap, a seat held by someone gone and outside the round frees up for the joiner.
        const ghost = s.players.find((q) => !q.bot && !q.connected && roleOf(s, q.id) === null);
        if (ghost) drop(ghost.id);
      }
      if (!addPlayer(s, { id: from, key, name, waiting }, rng) && !refused.has(from)) {
        refused.add(from);
        out.push({ type: 'screen', to: from, screen: { kind: 'roomFull', max: s.cap } });
      }
      return;
    }
    const p = find(from);
    if (!p || p.bot) return;
    switch (msg.t) {
      case 'color':
        if (lobby && !s.players.some((q) => q !== p && q.color === msg.color)) p.color = msg.color;
        return;
      case 'look':
        if (!lobby) return;
        if (msg.look === 'random') p.lookRandom = true;
        else [p.look, p.lookRandom] = [msg.look, false];
        return;
      case 'monkeyToggle':
        if (between && !p.waiting) p.monkeyToggle = msg.on;
        return;
      case 'ready':
        if (lobby) p.ready = msg.ready;
        return;
      case 'leave':
        leave(p);
        return;
      case 'in':
        return; // inputs go to the sim through the wiring's input sources, never here
      default: {
        const c = LEADER_MSGS[msg.t];
        if (c && s.leader === from) control(c);
      }
    }
  }

  function apply(e: RoundEvent): void {
    switch (e.type) {
      case 'msg':
        onMsg(e.from, e.msg);
        return;
      case 'peer': {
        if (e.playerKey) keys.set(e.playerId, e.playerKey);
        let p = find(e.playerId);
        if (e.event === 'left') refused.delete(e.playerId);
        if (!p && e.event !== 'left' && e.playerKey) {
          const old = s.players.find(
            (q) => !q.bot && !q.connected && !q.gone && q.key === e.playerKey,
          );
          if (old) {
            rekey(old, e.playerId);
            p = old;
          }
        }
        if (!p || p.gone) return;
        p.connected = e.event !== 'left';
        if (p.connected) {
          sent.delete(p.id); // a (re)connected phone gets its screen again
          if (s.round?.monkey === p.id) monkeyStalled = false;
        }
        return;
      }
      case 'timer':
        onTimer(e.timer);
        return;
      case 'control':
        control(e.control);
        return;
      case 'sim':
        if (!s.round || !tally || !SIM_PHASES.includes(s.phase)) return;
        tallyEvent(tally, e.event);
        if (e.event.type === 'catch') {
          endRound({ outcome: 'caught', tick: e.event.tick, keeper: e.event.keeper });
        } else if (e.event.type === 'timeUp') {
          endRound({ outcome: 'timeUp', tick: e.event.tick });
        }
        return;
      case 'monkeyStall':
        // Only a human monkey in play goes silent; the pause itself is settlePause's.
        if (s.round?.sources?.monkey !== 'bot' && SIM_RUNNING.includes(s.phase)) {
          monkeyStalled = true;
        }
        return;
      case 'monkeyInput':
        monkeyStalled = false;
        return;
      case 'hidden':
        tvHidden = e.hidden;
        return;
      case 'room':
        return;
    }
  }

  function sourceOf(id: string): InputSourceKind {
    const p = find(id);
    if (p?.bot) return 'bot';
    return p?.connected ? 'human' : 'idle';
  }

  function sources(): { monkey: InputSourceKind; keepers: InputSourceKind[] } {
    const r = s.round!;
    return { monkey: sourceOf(r.monkey), keepers: r.keepers.map(sourceOf) };
  }

  /** Derived state, then the screens and TV view that changed (countdowns aside). */
  function sync(): void {
    s.leader = resolveLeader(s.leader, s.players);
    settleCycle(s.players);
    if (s.round) s.round.sources = sources();
    const noClock = (k: string, v: unknown) => (k === 'endsInMs' ? 0 : v);
    for (const p of s.players) {
      if (p.bot || !p.connected) continue;
      const screen = screenFor(ctx, p.id);
      const key = JSON.stringify(screen, noClock);
      if (sent.get(p.id) === key) continue;
      sent.set(p.id, key);
      out.push({ type: 'screen', to: p.id, screen });
    }
    const view = tvView(ctx);
    const tvKey = JSON.stringify(view, noClock);
    if (tvKey !== sentTv) {
      sentTv = tvKey;
      out.push({ type: 'tv', view });
    }
  }

  return {
    dispatch(event) {
      apply(event);
      settlePause();
      sync();
      const effects = out;
      out = [];
      return effects;
    },
    get state() {
      return s;
    },
    tvView: () => tvView(ctx),
    screenFor: (playerId) => screenFor(ctx, playerId),
  };
}
