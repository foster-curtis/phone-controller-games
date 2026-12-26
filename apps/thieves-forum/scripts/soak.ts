// Soak run (SPEC §12.9, §6.4, §6.10, §6.13; BUILD_PLAN TF21): 100+ seeded headless rounds with 8 bots,
// played as whole matches through the real host runtime (`createRuntime`) with a fake relay client. The
// bots act only through phone messages (`input`, `grab`, `tipSend`…), so the handlers, input staleness,
// match machine, ledger and round sim all run as they do on a TV, one 60 Hz step at a time.
// After every step it checks, and exits 1 on any violation:
//   - no exception and no console.error;
//   - the live NPC count is within the `bandFor` tolerance once the crowd has streamed in;
//   - nobody is stuck: no NPC stands still over 8 s (crowd.ts's limit), no player pushes the stick 8 s
//     without moving, no beat (caught, march, stocks, pick-up…) outlasts its longest time, no position is
//     NaN or off the map;
//   - money: each player's purse and pack change only by what that step's events declare, robberies and
//     pots balance between both parties, purses stay whole and ≥ 0, podium totals = the rounds' hauls;
//   - letting go (TF5-fix-5): a hold is over on the first step after its phone let go, and a phone that
//     goes silent loses its hold after `holdStaleMs`.
// Odd seeds add trouble: a phone drops and comes back, and a player leaves and a new one walks on. A few
// holds are let go at a random moment, and a few phones go silent mid-hold, in every match.
//
//   pnpm --filter @pcg/thieves-forum exec tsx scripts/soak.ts
//
// Options: --rounds N (default 100, rounded up to whole matches), --seed-from N (default 1), --jobs N
// (child processes, default one per core), --skill a,b… (cycled, default 0.2,0.5,0.8), --verbose.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rngStream, type Rng } from '@pcg/game-kit';
import { CONTENT } from '../src/content';
import type { createRuntime, Runtime } from '../src/host/game';
import { fakeHostClient } from '../src/host/net/__tests__/fakeClient';
import { createBotPolicy } from '../src/host/sim/bots/brain';
import { PRESET_WEIGHTS } from '../src/host/sim/bots/spec';
import type { BotPolicy } from '../src/host/sim/bots/types';
import { coinValue } from '../src/host/sim/distractions';
import type { PhoneEvent, SimEvent } from '../src/host/sim/events';
import { GUARD_TUNING } from '../src/host/sim/guards/tuning';
import { pushOutOfRect } from '../src/host/sim/geometry';
import { walkBox } from '../src/host/sim/nav';
import { bandFor, liveNpcs } from '../src/host/sim/npc/churn';
import type { Character, EntityId, SimCommand, World } from '../src/host/sim/types';
import { SIM_HZ, STEP_MS } from '../src/host/sim/types';
import type { Sim } from '../src/host/sim/world';
import { BIT_CATCH, BIT_HOLD, STICK_MAX, type PhoneMsg } from '../src/shared/messages';

const B = CONTENT.balance;
const PLAYERS = 8;
/** An NPC may stand still this long (the same limit as crowd.ts), and a player push the stick in vain. */
const STILL_S = 8;
const STILL_MOVE = 0.002;
/** Longest each beat may last, s: its own timer plus a second (a walk to the spot included). */
const BEAT_S: Partial<Record<Character['activity']['k'], number>> = {
  caught: GUARD_TUNING.caughtMs / 1000 + 1,
  marched: GUARD_TUNING.marchMaxMs / 1000 + 1,
  stocks: B.stocks.ms / 1000 + 1,
  tossing: 2,
  pointing: 4,
  pickingUp: 9,
  tipping: B.tip.snapshotTtlMs / 1000 + 1,
  holding: 6,
};
/** Share of holds let go at a random moment, and of holds during which the phone goes silent. */
const LET_GO = 0.25;
const SILENT = 0.05;
const MAX_LISTED = 20;

interface MatchResult {
  seed: number;
  rounds: number;
  steps: number;
  violations: string[];
  violationCount: Record<string, number>;
  /** Extremes seen, for the report. */
  npcMin: number;
  npcMax: number;
  npcOff: number;
  maxStillS: number;
  maxPushS: number;
  maxGuardStillS: number;
  marches: number;
  /** Marches that ended with the thief moved to the stocks from this far away (the 20 s give-up). */
  marchJumps: number[];
  maxBeatS: Record<string, number>;
  holds: number;
  letGo: number;
  silent: number;
  events: Record<string, number>;
  /** Denarii in and out of the players' purses, by event. */
  flows: Record<string, number>;
  /** Coins a shopper paid beyond its own purse (declared source: an NPC sale, SPEC §6.4). */
  saleShortfall: number;
  drops: number;
  walkOns: number;
}

interface Phone {
  id: string;
  policy: BotPolicy;
  rng: Rng;
  online: boolean;
  silentUntil: number;
  lastBits: number;
  lastSent: number;
  /** Hold already decided on (let go / silent / carry on), and when to let go. */
  hold: number;
  letGoAt: number;
  /** The bot keeps asking for the hold after the forced release: ignore it until it stops. */
  released: boolean;
  tipTargets: Map<number, EntityId>;
}

const itemValue = (item: string): number => CONTENT.items.find((i) => i.id === item)!.value;
const playerIdOf = (c: Character): string | null =>
  c.control.k === 'npc' ? null : c.control.playerId;
const packValue = (pack: readonly { value: number }[]) => pack.reduce((s, e) => s + e.value, 0);

/** What a phone event does to its player's purse. */
function purseFlow(e: PhoneEvent): number {
  switch (e.e) {
    case 'pickpocketed':
    case 'tipPayout':
    case 'pickedUp':
      return e.amount;
    case 'robbed':
      return -e.amount;
    case 'bought':
      return -e.price;
    case 'sold':
      return e.price;
    case 'tossed':
      return -e.cost;
    case 'wrongGrab':
      return -e.penalty;
    case 'rightGrab':
      return e.pot;
    case 'caught':
      return -e.pot;
    case 'tipPaid':
      return -e.fee;
    default:
      return 0;
  }
}

/** Whether a step along `stick` is mostly pushed back by a blocker or the edge of the map. */
function intoWall(c: Character, stick: { x: number; y: number }): boolean {
  const l = Math.hypot(stick.x, stick.y);
  const to = { x: c.x + (stick.x / l) * 0.1, y: c.y + (stick.y / l) * 0.1 };
  const box = walkBox(CONTENT.layout);
  to.x = Math.min(Math.max(to.x, box.x0 + c.r), box.x1 - c.r);
  to.y = Math.min(Math.max(to.y, box.y0 + c.r), box.y1 - c.r);
  for (const r of CONTENT.layout.blockers) pushOutOfRect(to, c.r, r);
  return Math.hypot(to.x - c.x, to.y - c.y) < 0.05;
}

/**
 * Plays one match (or its first `rounds`) and audits every step; `watch` sees each step too (the
 * disguise audit test). Runs inside Vite's module graph (`worker` below, or Vitest).
 */
export function playMatch(
  create: typeof createRuntime,
  seed: number,
  skills: readonly number[],
  opts: { rounds?: number; watch?: (rt: Runtime, sim: Sim) => void } = {},
): MatchResult {
  const out: MatchResult = {
    seed,
    rounds: 0,
    steps: 0,
    violations: [],
    violationCount: {},
    npcMin: Infinity,
    npcMax: -Infinity,
    npcOff: 0,
    maxStillS: 0,
    maxPushS: 0,
    maxGuardStillS: 0,
    marches: 0,
    marchJumps: [],
    maxBeatS: {},
    holds: 0,
    letGo: 0,
    silent: 0,
    events: {},
    flows: {},
    saleShortfall: 0,
    drops: 0,
    walkOns: 0,
  };
  const rng = rngStream(seed, 'soak');
  const presets = Object.entries(PRESET_WEIGHTS);
  const host = fakeHostClient();
  let wall = 0;
  const rt = create({ client: host.client, origin: 'http://soak', seed, now: () => wall });

  let where = 'lobby';
  const bad = (kind: string, text: string) => {
    out.violationCount[kind] = (out.violationCount[kind] ?? 0) + 1;
    if (out.violationCount[kind]! <= 5)
      out.violations.push(`${kind}: seed ${seed} ${where}: ${text}`);
  };
  const wasError = console.error;
  console.error = (...a: unknown[]) => bad('console.error', a.map(String).join(' '));

  let made = 0;
  const newPhone = (): Phone => {
    const i = made++;
    const [name, weights] = presets[(i + seed) % presets.length]!;
    const spec = {
      id: name,
      skill: skills[i % skills.length]!,
      weights,
      holdsOn: (i + seed) % 2 === 0,
    };
    return {
      id: `p${i + 1}`,
      policy: createBotPolicy(spec, CONTENT),
      rng: rngStream(seed, `soak-bot-${i}`),
      online: true,
      silentUntil: 0,
      lastBits: 0,
      lastSent: -Infinity,
      hold: -1,
      letGoAt: Infinity,
      released: false,
      tipTargets: new Map(),
    };
  };
  const phones: Phone[] = [];
  const joinNew = () => {
    const p = newPhone();
    phones.push(p);
    host.join(p.id, `Bot ${p.id}`);
  };
  const say = (p: Phone, m: PhoneMsg) => host.msg(p.id, m);

  // ---- audit state (reset each round) ----
  let playTicks = 0;
  /** The band is not judged until this play tick (stream-in, and after a leave or a walk-on). */
  let bandFrom = 0;
  const pos = new Map<EntityId, { x: number; y: number }>();
  const still = new Map<EntityId, number>();
  const push = new Map<EntityId, number>();
  const beat = new Map<EntityId, { k: string; n: number }>();
  const money = new Map<string, { purse: number; pack: number }>();
  /** Purses of the shoppers at the end of the last step. */
  const npcPurse = new Map<EntityId, number>();
  /** What each coin on the ground was worth at the end of the last step. */
  const coinWorth = new Map<number, number>();
  /** Completed grabs whose item a catch may still take back (value, tick). */
  const recent = new Map<string, { value: number; tick: number }>();
  /** Where each marched thief was last step. */
  const marched = new Map<EntityId, { x: number; y: number }>();
  /** Who each player last offered an item to. */
  const saleTo = new Map<string, 'pawn' | EntityId>();
  const settle = Math.round(((B.match.openingMs + B.npcs.streamInMs) / 1000) * SIM_HZ) + SIM_HZ;

  const resetRound = (sim: Sim) => {
    playTicks = 0;
    bandFrom = settle;
    for (const m of [pos, still, push, beat, money, npcPurse, recent, marched]) m.clear();
    for (const side of rt.ledger()!.sides()) {
      const a = rt.ledger()!.account(side)!;
      money.set(side.id, { purse: a.purse, pack: packValue(a.pack) });
    }
    for (const c of sim.world.characters) npcPurse.set(c.id, c.npc.purse);
  };

  function auditMoney(w: World, events: readonly SimEvent[]): void {
    const ledger = rt.ledger()!;
    const purse = new Map<string, number>();
    const pack = new Map<string, number>();
    const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
    let taken = 0;
    let robbed = 0;
    let fromNpcs = 0;
    let pots = 0;
    let paid = 0;
    const wasCaught = new Set<string>();
    const tvPots = events.reduce(
      (s, e) => s + (e.ch === 'tv' && e.e === 'caught' ? e.coins : 0),
      0,
    );
    for (const e of events) {
      if (e.ch !== 'phone') continue;
      out.events[e.e] = (out.events[e.e] ?? 0) + 1;
      const flow = purseFlow(e);
      if (flow !== 0) out.flows[e.e] = (out.flows[e.e] ?? 0) + flow;
      add(purse, e.player, flow);
      if (e.e === 'grabbed') {
        add(pack, e.player, e.value);
        recent.set(e.player, { value: e.value, tick: w.tick });
      } else if (e.e === 'bought') add(pack, e.player, itemValue(e.item));
      else if (e.e === 'sold') {
        add(pack, e.player, -itemValue(e.item));
        const to = saleTo.get(e.player);
        if (typeof to === 'number')
          out.saleShortfall += Math.max(0, e.price - (npcPurse.get(to) ?? 0));
      } else if (e.e === 'pickpocketed') taken += e.amount;
      else if (e.e === 'robbed') robbed += e.amount;
      else if (e.e === 'caught') {
        pots += e.pot;
        wasCaught.add(e.player);
      } else if (e.e === 'rightGrab') paid += e.pot;
      else if (e.e === 'tipPayout') paid += e.amount;
    }
    if (pots !== tvPots) bad('money', `pots taken ${pots}, on the TV ${tvPots}`);
    if (paid > pots) bad('money', `paid out ${paid} of pots worth ${pots}`);
    // Shoppers' purses only fall when robbed, buying or dropping a coin; a robbery takes from one side.
    if (taken > 0) {
      for (const h of w.holds)
        if (h.result === 'complete' && h.target.k === 'pocket') {
          const v = h.target.victim;
          const c = w.characters.find((x) => x.id === v);
          if (c?.control.k !== 'npc') continue;
          fromNpcs += (npcPurse.get(v) ?? 0) - c.npc.purse;
          // A coin it picked up or dropped in this same step isn't the thief's.
          for (const e of events) {
            if (e.ch !== 'tv') continue;
            if (e.e === 'coinPicked' && e.by === v) fromNpcs += coinWorth.get(e.coin) ?? 0;
            if (e.e === 'coinDropped' && e.by === v) fromNpcs -= B.coins.dropValue;
          }
        }
      if (taken !== robbed + fromNpcs)
        bad('money', `pickpockets got ${taken}, victims lost ${robbed} + ${fromNpcs}`);
    }
    for (const c of w.characters) {
      if (!Number.isInteger(c.npc.purse) || c.npc.purse < 0)
        bad('money', `character ${c.id} purse ${c.npc.purse}`);
      npcPurse.set(c.id, c.npc.purse);
    }
    coinWorth.clear();
    for (const c of w.coins) coinWorth.set(c.id, coinValue(CONTENT, c));
    for (const side of ledger.sides()) {
      const a = ledger.account(side)!;
      const now = { purse: a.purse, pack: packValue(a.pack) };
      const was = money.get(side.id);
      if (!Number.isInteger(a.purse) || a.purse < 0) bad('money', `${side.id} purse ${a.purse}`);
      if (ledger.packWeight(side) > B.match.packCapacity)
        bad('money', `${side.id} carries ${ledger.packWeight(side)}`);
      if (!was) {
        // A walk-on's bag is opened with the starting purse (SPEC §6.18).
        if (now.purse !== B.match.startPurse || now.pack !== 0)
          bad('money', `${side.id} walked on with ${now.purse}`);
      } else {
        const dp = now.purse - was.purse;
        if (dp !== (purse.get(side.id) ?? 0))
          bad('money', `${side.id} purse moved ${dp}, events say ${purse.get(side.id) ?? 0}`);
        const di = now.pack - was.pack - (pack.get(side.id) ?? 0);
        const r = recent.get(side.id);
        const back =
          wasCaught.has(side.id) &&
          r !== undefined &&
          di === -r.value &&
          (w.tick - r.tick) * STEP_MS <= B.catch.graceMs + 2 * STEP_MS;
        if (di !== 0 && !back)
          bad(
            'money',
            `${side.id} pack moved ${di} with no event (last grab ${r ? w.tick - r.tick : '-'} ticks ago)`,
          );
        if (back) recent.delete(side.id);
      }
      money.set(side.id, now);
    }
  }

  function auditBodies(w: World): void {
    const size = CONTENT.layout.size;
    const inside = (p: { x: number; y: number }) =>
      p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h;
    for (const c of w.characters) {
      if (!Number.isFinite(c.x + c.y + c.facing)) bad('stuck', `${c.id} is at ${c.x}, ${c.y}`);
      // Shoppers and walk-ons start past the edge, further out when others wait there (`spawnNpc`).
      const k = c.activity.k;
      if (k !== 'entering' && k !== 'leaving' && !inside(c))
        bad('stuck', `${c.id} (${k}) is off the map at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}`);
    }
    for (const g of w.guards) {
      if (!Number.isFinite(g.x + g.y + g.facing)) bad('stuck', `guard ${g.id} at ${g.x}, ${g.y}`);
      const l = pos.get(g.id);
      const busy = g.mode.k === 'chase' || g.mode.k === 'collect' || g.mode.k === 'march';
      const n =
        busy && l && Math.hypot(g.x - l.x, g.y - l.y) < STILL_MOVE ? still.get(g.id)! + 1 : 0;
      pos.set(g.id, { x: g.x, y: g.y });
      still.set(g.id, n);
      out.maxGuardStillS = Math.max(out.maxGuardStillS, n / SIM_HZ);
      if (n === STILL_S * SIM_HZ + 1)
        bad('stuck', `guard ${g.id} (${g.mode.k}) still over ${STILL_S} s`);
      if (g.mode.k !== 'march') continue;
      const t = w.characters.find((x) => x.id === (g.mode as { thief: EntityId }).thief);
      if (t?.activity.k === 'marched') marched.set(t.id, { x: t.x, y: t.y });
    }
    for (const e of w.events) {
      if (e.ch !== 'tv' || e.e !== 'stocksIn') continue;
      const from = marched.get(e.character);
      marched.delete(e.character);
      out.marches++;
      const { slots, rect } = CONTENT.layout.stocks;
      const jump = from
        ? Math.hypot(from.x - slots[e.slot]!.x, from.y - (rect.y - GUARD_TUNING.stocksFront))
        : 0;
      if (jump > 1.5) out.marchJumps.push(Math.round(jump * 10) / 10);
    }
    for (const c of w.characters) {
      const l = pos.get(c.id);
      const moved = l ? Math.hypot(c.x - l.x, c.y - l.y) : 1;
      pos.set(c.id, { x: c.x, y: c.y });
      if (c.control.k === 'npc') {
        const n = moved < STILL_MOVE ? (still.get(c.id) ?? 0) + 1 : 0;
        still.set(c.id, n);
        out.maxStillS = Math.max(out.maxStillS, n / SIM_HZ);
        if (n === STILL_S * SIM_HZ + 1)
          bad('stuck', `NPC ${c.id} still over ${STILL_S} s (${c.npc.state}, ${c.activity.k})`);
      } else if (c.control.k === 'player') {
        const p = phones.find((x) => x.id === playerIdOf(c));
        const stick = p && pushed.get(p.id);
        // Pushing straight into a stall or the edge of the map isn't being stuck: any other way is open.
        const pushing = !!stick && c.activity.k === 'free' && !intoWall(c, stick);
        const n = pushing && moved < STILL_MOVE ? (push.get(c.id) ?? 0) + 1 : 0;
        push.set(c.id, n);
        out.maxPushS = Math.max(out.maxPushS, n / SIM_HZ);
        if (n === STILL_S * SIM_HZ + 1)
          bad('stuck', `player ${c.id} pushed ${STILL_S} s in place at ${c.x}, ${c.y}`);
      }
      const k = c.activity.k;
      const b = beat.get(c.id);
      const n = b?.k === k ? b.n + 1 : 1;
      beat.set(c.id, { k, n });
      const max = BEAT_S[k];
      if (max === undefined) continue;
      out.maxBeatS[k] = Math.max(out.maxBeatS[k] ?? 0, n / SIM_HZ);
      if (n === Math.round(max * SIM_HZ) + 1) bad('stuck', `${c.id} is ${k} for over ${max} s`);
    }
  }

  function auditHolds(w: World): void {
    for (const h of w.holds) {
      if (h.result !== null) continue;
      const c = w.characters.find((x) => x.id === h.actor);
      const p = c && phones.find((x) => x.id === playerIdOf(c));
      if (!p) {
        bad('hold', `hold ${h.id} runs with no phone behind it`);
        continue;
      }
      if (!p.online) bad('hold', `${p.id} is gone and hold ${h.id} still runs`);
      else if ((p.lastBits & BIT_HOLD) === 0)
        bad('hold', `${p.id} let go and hold ${h.id} still runs`);
      else if (wall - p.lastSent > B.net.holdStaleMs + STEP_MS)
        bad(
          'hold',
          `${p.id} silent for ${Math.round(wall - p.lastSent)} ms and hold ${h.id} still runs`,
        );
    }
  }

  /** The stick of each phone that pushed it (over 30%) on its last sent input. */
  const pushed = new Map<string, { x: number; y: number }>();

  rt.onStep((sim) => {
    const w = sim.world;
    opts.watch?.(rt, sim);
    out.steps++;
    if (w.phase !== 'play' && w.phase !== 'opening') return;
    if (w.tick <= 1 || money.size === 0) resetRound(sim);
    else auditMoney(w, sim.events());
    auditBodies(w);
    auditHolds(w);
    playTicks++;
    for (const e of sim.events()) if (e.ch === 'phone' && e.e === 'holdStart') out.holds++;
    if (playTicks >= bandFrom && w.phase === 'play') {
      const n = liveNpcs(w);
      const band = bandFor(w.plannedNpcs, B);
      out.npcMin = Math.min(out.npcMin, n - w.plannedNpcs);
      out.npcMax = Math.max(out.npcMax, n - w.plannedNpcs);
      if (n < band.min || n > band.max) {
        out.npcOff++;
        bad('npc count', `${n} live, band ${band.min}–${band.max}`);
      }
    }
  });

  function act(p: Phone, w: World, cmd: SimCommand): void {
    switch (cmd.k) {
      case 'grab':
        return say(p, { t: 'grab', stall: cmd.stall, slot: cmd.slot });
      case 'dialog':
        return say(
          p,
          cmd.pick === 'ask'
            ? { t: 'dialog', pick: 'ask', slot: cmd.slot }
            : { t: 'dialog', pick: cmd.pick },
        );
      case 'buy':
        return say(p, { t: 'buy', item: cmd.item });
      case 'sell':
        saleTo.set(p.id, cmd.to);
        return say(p, { t: 'sell', item: cmd.item, to: cmd.to });
      case 'toss':
        return say(p, {
          t: 'toss',
          x: Math.round(cmd.dir.x * STICK_MAX),
          y: Math.round(cmd.dir.y * STICK_MAX),
        });
      case 'pickUp':
        return say(p, { t: 'pickUp' });
      case 'tipOpen':
        p.tipTargets = new Map(cmd.targets.map((t) => [t.targetId, t.character]));
        return say(p, { t: 'tipOpen' });
      case 'tipSend': {
        // The host numbers the hit areas itself: find the bot's suspect on its own sheet.
        const who = p.tipTargets.get(cmd.target);
        const t = w.tips.find((x) => x.tipper === p.id)?.targets.find((x) => x.character === who);
        return say(p, t ? { t: 'tipSend', target: t.targetId } : { t: 'tipCancel' });
      }
      default:
        bad('bot', `no phone message for ${cmd.k}`);
    }
  }

  function drive(p: Phone, sim: Sim, step: number): void {
    const w = sim.world;
    if (!p.online || (w.phase !== 'play' && w.phase !== 'opening')) return;
    const c = w.characters.find((x) => x.control.k === 'player' && x.control.playerId === p.id);
    if (!c) return;
    const d = p.policy.decide(w, p.id, p.rng);
    if (wall < p.silentUntil) return; // the phone's packets are stuck
    let hold = d.input.hold;
    const live = w.holds.find((h) => h.actor === c.id && h.result === null);
    if (live && live.id !== p.hold) {
      p.hold = live.id;
      const roll = rng.next();
      const at = w.tick + rng.int(1, Math.max(1, live.endTick - w.tick - 1));
      p.letGoAt = roll < LET_GO ? at : Infinity;
      if (roll >= LET_GO && roll < LET_GO + SILENT) {
        p.silentUntil = wall + B.net.holdStaleMs * 2;
        out.silent++;
        return;
      }
    }
    if (live && w.tick >= p.letGoAt && !p.released) {
      p.released = true;
      out.letGo++;
    }
    if (!hold) p.released = false;
    else if (p.released) hold = false;
    for (const cmd of d.commands) act(p, w, cmd);
    const bits = (hold ? BIT_HOLD : 0) | (d.input.catch ? BIT_CATCH : 0);
    // 30 Hz, and at once when a button changes, like the phone's input sender.
    if (step % 2 !== 0 && bits === p.lastBits) return;
    const { x, y } = d.input.move;
    say(p, { t: 'input', x: Math.round(x * STICK_MAX), y: Math.round(y * STICK_MAX), bits });
    p.lastBits = bits;
    p.lastSent = wall;
    if (Math.hypot(x, y) > 0.3) pushed.set(p.id, { x, y });
    else pushed.delete(p.id);
  }

  // ---- the match ----
  try {
    for (let i = 0; i < PLAYERS; i++) joinNew();
    for (const p of phones) say(p, { t: 'ready', ready: true });
    rt.start(phones[0]!.id);
    if (rt.matchPhase() === 'rules') rt.control('skip');
    const trouble = seed % 2 === 1;
    /** Play ticks at which the trouble happens, drawn per round. */
    let plan: { at: number; k: 'drop' | 'back' | 'leave' | 'join' }[] = [];
    let dropped: Phone | null = null;
    let round = 0;
    let last = '';
    const hauls = new Map<string, number>();
    // Generous: a match is about 12 minutes of game time.
    for (let step = 0; step < 30 * 60 * SIM_HZ; step++) {
      const phase = rt.matchPhase();
      const sim = rt.sim();
      where = `round ${round} ${phase} tick ${sim?.world.tick ?? 0}`;
      if (phase !== last) {
        if (phase === 'roundStart') {
          round++;
          money.clear();
          plan = [];
          if (trouble && round <= 2) {
            const a = rng.int(20, 60) * SIM_HZ;
            plan =
              round === 1
                ? [
                    { at: a, k: 'drop' },
                    { at: a + rng.int(5, 25) * SIM_HZ, k: 'back' },
                  ]
                : [
                    { at: a, k: 'leave' },
                    { at: a + rng.int(5, 25) * SIM_HZ, k: 'join' },
                  ];
          }
        }
        if (phase === 'reveal') {
          out.rounds++;
          for (const side of rt.ledger()!.sides())
            hauls.set(side.id, (hauls.get(side.id) ?? 0) + rt.ledger()!.haul(side));
        }
        last = phase;
      }
      if (phase === 'podium') break;
      if (out.rounds === opts.rounds) return out;
      if (sim && phase === 'play') {
        while (plan.length > 0 && playTicks >= plan[0]!.at) {
          const { k } = plan.shift()!;
          if (k === 'drop') {
            dropped = phones[rng.int(0, phones.length - 1)]!;
            dropped.online = false;
            host.peer({ event: 'left', playerId: dropped.id });
            out.drops++;
          } else if (k === 'back' && dropped) {
            dropped.online = true;
            dropped.lastBits = 0;
            host.peer({ event: 'rejoined', playerId: dropped.id });
            host.join(dropped.id, `Bot ${dropped.id}`);
            dropped = null;
          } else if (k === 'leave') {
            const [gone] = phones.splice(rng.int(0, phones.length - 1), 1);
            say(gone!, { t: 'leave' });
            hauls.delete(gone!.id);
            // The leaver is an exiting body, not a shopper; the crowd's target is unchanged.
          } else if (k === 'join') {
            joinNew();
            out.walkOns++;
            // One shopper walks home to make room and counts until it is off the map (SPEC §6.18).
            bandFrom = playTicks + 30 * SIM_HZ;
          }
        }
        for (const p of phones) drive(p, sim, step);
      }
      wall += STEP_MS;
      rt.tick(STEP_MS);
    }
    if (rt.matchPhase() !== 'podium') bad('match', `never reached the podium (${rt.matchPhase()})`);
    const v = rt.tvView();
    if (v.phase === 'podium') {
      const names = new Map(rt.players().map((p) => [p.name, p.id]));
      for (const { name, total } of v.rows) {
        const want = hauls.get(names.get(name) ?? '');
        if (want !== total) bad('money', `podium ${name} ${total}, hauls add up to ${want}`);
      }
      if (v.rows.length !== PLAYERS) bad('match', `podium shows ${v.rows.length} players`);
    }
  } catch (e) {
    bad('exception', e instanceof Error ? (e.stack ?? e.message) : String(e));
  } finally {
    console.error = wasError;
  }
  return out;
}

// ---- the run -----------------------------------------------------------------------------------

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
}

function whole(name: string, def: number): number {
  const n = Number(arg(name, String(def)));
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number ≥ 1`);
  return n;
}

/** One match in a child process (this file with `--worker`), so a crash can't take the run down. */
function playApart(seed: number, skills: number[]): Promise<MatchResult> {
  return new Promise((done, fail) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker'], {
      execArgv: process.execArgv,
    });
    let result: MatchResult | null = null;
    child.once('message', (m) => {
      result = m as MatchResult;
      child.disconnect();
    });
    child.once('error', fail);
    child.once('exit', (code) =>
      result ? done(result) : fail(new Error(`seed ${seed}: worker exited (${code})`)),
    );
    child.send({ seed, skills });
  });
}

const sum = (rs: readonly MatchResult[], f: (r: MatchResult) => number) =>
  rs.reduce((s, r) => s + f(r), 0);
function tally(
  rs: readonly MatchResult[],
  f: (r: MatchResult) => Record<string, number>,
  max = false,
) {
  const out: Record<string, number> = {};
  for (const r of rs)
    for (const [k, n] of Object.entries(f(r)))
      out[k] = max ? Math.max(out[k] ?? 0, Math.round(n * 100) / 100) : (out[k] ?? 0) + n;
  return out;
}

async function main(): Promise<void> {
  const from = whole('seed-from', 1);
  const matches = Math.ceil(whole('rounds', 100) / B.match.rounds);
  const jobs = whole('jobs', availableParallelism());
  const skills = arg('skill', '0.2,0.5,0.8').split(',').map(Number);
  const todo = Array.from({ length: matches }, (_, i) => from + i);
  const rs: MatchResult[] = [];
  const crashed: string[] = [];
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      for (let seed = todo.shift(); seed !== undefined; seed = todo.shift()) {
        try {
          const r = await playApart(seed, skills);
          rs.push(r);
          if (process.argv.includes('--verbose'))
            console.log(`seed ${seed}: ${r.rounds} rounds, ${r.holds} holds`, r.violationCount);
        } catch (e) {
          crashed.push(String(e));
        }
      }
    }),
  );
  rs.sort((a, b) => a.seed - b.seed);
  const violations = [...crashed, ...rs.flatMap((r) => r.violations)];
  const rounds = sum(rs, (r) => r.rounds);
  console.log(
    JSON.stringify(
      {
        rounds,
        matches: rs.length,
        steps: sum(rs, (r) => r.steps),
        violations: tally(rs, (r) => r.violationCount),
        npcVsPlanned: [Math.min(...rs.map((r) => r.npcMin)), Math.max(...rs.map((r) => r.npcMax))],
        npcOffBandSteps: sum(rs, (r) => r.npcOff),
        longestStillS: Math.max(...rs.map((r) => r.maxStillS)),
        longestPushInPlaceS: Math.max(...rs.map((r) => r.maxPushS)),
        longestGuardStillS: Math.max(...rs.map((r) => r.maxGuardStillS)),
        marches: sum(rs, (r) => r.marches),
        marchJumpsTiles: rs
          .flatMap((r) => r.marchJumps)
          .sort((a, b) => a - b)
          .join(' '),
        longestBeatS: tally(rs, (r) => r.maxBeatS, true),
        holds: sum(rs, (r) => r.holds),
        letGoMidHold: sum(rs, (r) => r.letGo),
        silentMidHold: sum(rs, (r) => r.silent),
        drops: sum(rs, (r) => r.drops),
        walkOns: sum(rs, (r) => r.walkOns),
        purseFlows: tally(rs, (r) => r.flows),
        npcSaleShortfall: sum(rs, (r) => r.saleShortfall),
        events: tally(rs, (r) => r.events),
      },
      null,
      2,
    ),
  );
  for (const v of violations.slice(0, MAX_LISTED)) console.error(v);
  if (violations.length > MAX_LISTED) console.error(`… and ${violations.length - MAX_LISTED} more`);
  const short = rounds < matches * B.match.rounds;
  if (short) console.error(`only ${rounds} of ${matches * B.match.rounds} rounds finished`);
  const ok = violations.length === 0 && !short;
  console.log(ok ? `soak: ok, ${rounds} rounds` : 'soak: FAILED');
  process.exit(ok ? 0 : 1);
}

/**
 * The host finds its phone handlers with Vite's `import.meta.glob`, which plain tsx lacks, so a child
 * loads this file again through Vite's SSR loader and plays there: one module graph for host and bots.
 */
async function worker(seed: number, skills: number[]): Promise<void> {
  const { createServer } = await import('vite');
  const server = await createServer({
    root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const soak = (await server.ssrLoadModule('/scripts/soak.ts')) as {
    playMatch: typeof playMatch;
  };
  const game = (await server.ssrLoadModule('/src/host/game.ts')) as {
    createRuntime: typeof createRuntime;
  };
  const result = soak.playMatch(game.createRuntime, seed, skills);
  await new Promise((sent) => process.send!(result, sent));
  await server.close();
}

/** Loaded by `worker` through Vite, this file only lends `playMatch`; it doesn't run anything. */
const inVite = typeof import.meta.env === 'object';
const crash = (e: unknown): void => {
  console.error(e);
  process.exit(1);
};
if (!inVite && process.argv.includes('--worker'))
  process.once('message', (m) => {
    const { seed, skills } = m as { seed: number; skills: number[] };
    worker(seed, skills).catch(crash);
  });
else if (!inVite) main().catch(crash);
