// Lifecycle rules (SPEC §6.10, §6.14, §6.17, §6.18): walk-on joins (entry away from guards, NPC-driven
// arrival, hand-off, NPC budget), disconnect takeover (hold cancelled, keeps moving, still robbable,
// never walks off), reconnect, leave (walks off, full removal), the round-transition rush, and the
// close-call events the match stats need.
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import type { EntryId } from '../../../../content/types';
import { quietSim, roundStart, stickDriver } from '../../__tests__/helpers';
import { harness } from '../../guards/__tests__/fixtures';
import { spawnPatrolGuard } from '../../guards';
import { bandFor, plannedNpcs } from '../../npc';
import { CHARACTER_VIEW_KEYS } from '../../snapshot';
import type { Character, PlayerInput, SimCommand, SimEvent } from '../../types';
import { SIM_HZ } from '../../types';
import { createSim, type Sim } from '../../world';
import { beginRush, lifecycleOf, LIFECYCLE_TUNING as T, pickWalkOnEntry, step } from '../index';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const b = CONTENT.balance;
const L = CONTENT.layout;
const OPENING = Math.round((b.match.openingMs / 1000) * SIM_HZ);
const side = (id: string) => ({ kind: 'player' as const, id });
const join = (player: string, entry: EntryId = 'upperLeft'): SimCommand => ({
  k: 'join',
  player,
  side: side(player),
  entry,
});
const charOf = (sim: Sim, p: string): Character | undefined =>
  sim.world.characters.find((c) => c.control.k !== 'npc' && c.control.playerId === p);

function run(sim: Sim, n: number, inputs?: Map<string, PlayerInput>): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    sim.step(inputs);
    all.push(...sim.events());
  }
  return all;
}

describe('walk-on joins (SPEC §6.18)', () => {
  it('walks on from the entry under NPC behavior, then hands control to the phone', () => {
    const sim = quietSim(3, 2);
    const planned = sim.world.plannedNpcs;
    sim.step(undefined, [join('p9', 'lowerRight')]);
    const c = charOf(sim, 'p9')!;
    expect(c.control.k).toBe('walkOn');
    expect(c.activity).toEqual({ k: 'entering', entry: 'lowerRight' });
    expect(c.side).toEqual(side('p9'));
    // Off screen at the lane end, like any NPC arriving; the TV sees only an `enter`.
    expect(c.x).toBeGreaterThan(L.size.w);
    const tv = sim.events().filter((e) => e.ch === 'tv' && e.e === 'enter');
    expect(tv).toEqual([{ ch: 'tv', e: 'enter', character: c.id }]);
    // The join takes an NPC's place in the crowd budget.
    expect(sim.world.plannedNpcs).toBe(Math.max(0, planned - 1));
    const handOffAt = c.control.k === 'walkOn' ? c.control.handOffAt : -1;
    const onScreenTicks = Math.round(T.walkOn.onScreenMs / (1000 / SIM_HZ));
    expect(handOffAt - sim.world.tick).toBeGreaterThan(onScreenTicks);
    // NPC-driven: it walks in with no phone input at all.
    const x0 = c.x;
    const ev = run(sim, handOffAt - sim.world.tick + 1);
    expect(c.x).toBeLessThan(x0 - 1);
    expect(c.x).toBeLessThan(L.size.w);
    expect(c.control).toEqual({ k: 'player', playerId: 'p9' });
    expect(c.activity.k).not.toBe('entering');
    expect(ev.filter((e) => e.ch === 'phone' && e.e === 'handOff')).toEqual([
      { ch: 'phone', player: 'p9', e: 'handOff' },
    ]);
    // Then the phone's stick drives it.
    const before = { x: c.x, y: c.y };
    run(sim, 30, new Map([['p9', { move: { x: -1, y: 0 }, hold: false, catch: false }]]));
    expect(c.x).toBeLessThan(before.x - 0.5);
  });

  it('enters among the four lane entries with no guard nearby', () => {
    const sim = quietSim(1, 2);
    const ctx = sim.context();
    // Guards at both left entries: only the right ones are picked.
    for (const wp of [0]) spawnPatrolGuard(ctx, wp);
    sim.world.guards[0]!.x = 1;
    sim.world.guards[0]!.y = 22;
    const left = L.entries.filter((e) => e.at.x < 5).map((e) => e.id);
    const picked = new Set<string>();
    for (let i = 0; i < 20; i++) picked.add(pickWalkOnEntry(sim.world, CONTENT, i / 20));
    for (const id of left) expect(picked.has(id)).toBe(false);
    expect(picked.size).toBe(2);
    // Guards everywhere: any entry rather than none.
    sim.world.guards.length = 0;
    for (const e of L.entries) Object.assign(spawnPatrolGuard(ctx, 0), { x: e.at.x, y: e.at.y });
    const any = new Set(
      Array.from({ length: 8 }, (_, i) => pickWalkOnEntry(sim.world, CONTENT, i / 8)),
    );
    expect(any.size).toBe(4);
  });

  it('the NPC count including walk-ons stays within tolerance', () => {
    const players = 4;
    const sim = createSim(roundStart(41, players));
    const drive = stickDriver(41, players);
    const band = bandFor(plannedNpcs(players, b), b);
    const settle = OPENING + Math.round((b.npcs.streamInMs / 1000) * SIM_HZ) + SIM_HZ;
    const joined = ['w1', 'w2', 'w3'];
    const joinAt = [settle + 2 * SIM_HZ, settle + 12 * SIM_HZ, settle + 22 * SIM_HZ];
    for (let t = 0; t < settle + 120 * SIM_HZ; t++) {
      const i = joinAt.indexOf(t);
      sim.step(drive(t), i >= 0 ? [join(joined[i]!, L.entries[i]!.id)] : []);
      if (t >= settle && t % SIM_HZ === 0) {
        const npcs = sim.world.characters.filter((c) => c.control.k === 'npc').length;
        const walkOns = sim.world.characters.filter(
          (c) => c.control.k !== 'npc' && joined.includes(c.control.playerId),
        ).length;
        expect(npcs + walkOns).toBeGreaterThanOrEqual(band.min);
        expect(npcs + walkOns).toBeLessThanOrEqual(band.max);
      }
    }
    expect(lifecycleOf(sim.world).walkOns.map((w) => w.done)).toEqual([true, true, true]);
  });

  it('views never say who walked on (SPEC §6.11)', () => {
    const sim = quietSim(2, 1);
    sim.step(undefined, [join('p5')]);
    for (const c of sim.view().characters)
      expect(Object.keys(c).sort()).toEqual([...CHARACTER_VIEW_KEYS].sort());
  });
});

describe('disconnect takeover and reconnect (SPEC §6.18, §11 #30)', () => {
  it('cancels a live hold and keeps the character moving under NPC behavior', () => {
    const h = harness(2);
    const sim = h.sim;
    const victim = h.char(2);
    const thief = h.char(1);
    // p1 holds PICKPOCKET behind p2; then p1's phone drops mid-hold.
    Object.assign(victim, { x: 20, y: 14, facing: 0 });
    Object.assign(thief, { x: 19.3, y: 14, facing: 0 });
    const hold = new Map([['p1', { move: { x: 0, y: 0 }, hold: true, catch: false }]]);
    sim.step(new Map([['p1', { move: { x: 0, y: 0 }, hold: false, catch: false }]]));
    run(sim, 10, hold);
    expect(sim.world.holds.some((x) => x.actor === thief.id && x.result === null)).toBe(true);
    sim.step(new Map(), [{ k: 'disconnect', player: 'p1' }]);
    const ended = sim.events().find((e) => e.ch === 'phone' && e.e === 'holdEnd');
    expect(ended).toMatchObject({ player: 'p1', result: 'cancelled' });
    expect(thief.control).toEqual({ k: 'takeover', playerId: 'p1' });
    expect(thief.activity.k).toBe('free');
    // Never frozen: its NPC mind walks it about with no phone at all.
    const at = { x: thief.x, y: thief.y };
    let moved = 0;
    for (let i = 0; i < 20 * SIM_HZ; i++) {
      sim.step();
      moved = Math.max(moved, Math.hypot(thief.x - at.x, thief.y - at.y));
    }
    expect(moved).toBeGreaterThan(2);
    // Keeps its bag: still the player's side.
    expect(thief.side).toEqual(side('p1'));
  });

  it('a disconnected character is still pickpocketable', () => {
    const h = harness(2);
    const sim = h.sim;
    sim.step(new Map(), [{ k: 'disconnect', player: 'p2' }]);
    run(sim, 3 * SIM_HZ);
    const victim = h.char(2);
    const thief = h.char(1);
    expect(victim.control.k).toBe('takeover');
    // A shopper standing still for a moment, the thief right behind it.
    Object.assign(victim, { x: 20, y: 14, facing: 0, vx: 0, vy: 0, activity: { k: 'free' } });
    Object.assign(victim.npc, { state: 'wandering' });
    Object.assign(victim.npc.nav!, { path: [], pauseUntil: sim.world.tick + 100_000, looks: 0 });
    Object.assign(thief, { x: 19.3, y: 14, facing: 0, vx: 0, vy: 0 });
    const before = h.ledger.account(side('p2'))!.purse;
    sim.step(new Map([['p1', { move: { x: 0, y: 0 }, hold: false, catch: false }]]));
    const ev = run(
      sim,
      Math.round(b.pickpocket.holdMs / (1000 / SIM_HZ)) + 4,
      new Map([['p1', { move: { x: 0, y: 0 }, hold: true, catch: false }]]),
    );
    const got = ev.find((e) => e.ch === 'phone' && e.e === 'pickpocketed');
    expect(got).toMatchObject({ player: 'p1' });
    expect(h.ledger.account(side('p2'))!.purse).toBeLessThan(before);
    expect(ev.some((e) => e.ch === 'phone' && e.player === 'p2' && e.e === 'robbed')).toBe(true);
  });

  it('never walks off while taken over, and the phone reclaims it on reconnect', () => {
    const sim = quietSim(5, 2);
    sim.step(new Map(), [{ k: 'disconnect', player: 'p1' }]);
    const c = charOf(sim, 'p1')!;
    c.npc.wishList = [];
    const ev = run(sim, 40 * SIM_HZ);
    expect(sim.world.characters).toContain(c);
    expect(ev.some((e) => e.ch === 'tv' && e.e === 'exit' && e.character === c.id)).toBe(false);
    sim.step(new Map(), [{ k: 'reconnect', player: 'p1' }]);
    expect(c.control).toEqual({ k: 'player', playerId: 'p1' });
    expect(['free', 'browsing']).toContain(c.activity.k);
    const x = c.x;
    run(sim, 30, new Map([['p1', { move: { x: 1, y: 0 }, hold: false, catch: false }]]));
    expect(c.x).toBeGreaterThan(x + 0.3);
  });

  it('a walk-on that drops keeps walking in and hands off after reconnecting', () => {
    const sim = quietSim(6, 1);
    sim.step(undefined, [join('p7')]);
    sim.step(undefined, [{ k: 'disconnect', player: 'p7' }]);
    const c = charOf(sim, 'p7')!;
    expect(c.control.k).toBe('takeover');
    expect(c.activity.k).toBe('entering');
    sim.step(undefined, [{ k: 'reconnect', player: 'p7' }]);
    expect(c.control.k).toBe('walkOn');
    const ev = run(sim, 6 * SIM_HZ);
    expect(c.control.k).toBe('player');
    expect(ev.filter((e) => e.ch === 'phone' && e.e === 'handOff')).toHaveLength(1);
  });
});

describe('leave (SPEC §6.18)', () => {
  it('walks off the map like a leaving NPC and is removed', () => {
    const sim = quietSim(8, 2);
    const c = charOf(sim, 'p2')!;
    sim.step(undefined, [{ k: 'leave', player: 'p2' }]);
    expect(c.activity.k).toBe('leaving');
    expect(c.npc.state).toBe('leaving');
    const ev = run(sim, 60 * SIM_HZ);
    expect(sim.world.characters).not.toContain(c);
    expect(ev.filter((e) => e.ch === 'tv' && e.e === 'exit')).toEqual([
      { ch: 'tv', e: 'exit', character: c.id },
    ]);
  });

  it('a walk-on who leaves gives its place back to the crowd', () => {
    const sim = quietSim(9, 2);
    sim.world.plannedNpcs = 10;
    sim.step(undefined, [join('p3')]);
    expect(sim.world.plannedNpcs).toBe(9);
    sim.step(undefined, [{ k: 'leave', player: 'p3' }]);
    expect(sim.world.plannedNpcs).toBe(10);
  });

  it('a leaver in the stocks walks off once released', () => {
    const sim = quietSim(10, 2);
    const c = charOf(sim, 'p1')!;
    c.activity = { k: 'stocks', slot: 0, until: sim.world.tick + 30 };
    sim.step(undefined, [{ k: 'leave', player: 'p1' }]);
    expect(c.activity.k).toBe('stocks');
    c.activity = { k: 'free' };
    sim.step();
    expect(c.activity.k).toBe('leaving');
  });
});

describe('round transition rush (SPEC §6.14)', () => {
  function rushWorld() {
    const sim = quietSim(12, 4);
    const ctx = sim.context();
    const main = spawnPatrolGuard(ctx, 0);
    Object.assign(main, { x: 10, y: 15.5 });
    const [p1, p2, p3, p4] = sim.world.characters;
    // Upper lane: p1 right of the main guard, p2 left of it; lower lane: p3, p4.
    Object.assign(p1!, { x: 14, y: 15 });
    Object.assign(p2!, { x: 6, y: 15 });
    Object.assign(p3!, { x: 30, y: 31 });
    Object.assign(p4!, { x: 8, y: 31 });
    for (const c of sim.world.characters) c.activity = { k: 'handsUp' };
    sim.world.phase = 'handsUp';
    return { sim, main, p1: p1!, p2: p2!, p3: p3!, p4: p4! };
  }

  it('the main guard spots the top earner and charges; three more burst in from the gate', () => {
    const { sim, main, p3 } = rushWorld();
    beginRush(sim.world, [p3.id]);
    sim.step();
    const ev = sim.events();
    expect(ev).toContainEqual({ ch: 'tv', e: 'phase', phase: 'rush' });
    expect(ev).toContainEqual({ ch: 'tv', e: 'guardSpot', guard: main.id, at: p3.id });
    expect(ev.filter((e) => e.ch === 'tv' && e.e === 'reinforcement')).toHaveLength(3);
    expect(sim.world.gateOpen).toBe(true);
    expect(main.mode).toEqual({ k: 'rush', target: p3.id });
    expect(main.bangUntil).toBeGreaterThan(sim.world.tick);
    // No player ids anywhere on the TV.
    for (const e of ev) expect(JSON.stringify(e)).not.toMatch(/"p\d"/);
    // The main guard heads for the top earner.
    const d0 = Math.hypot(main.x - p3.x, main.y - p3.y);
    run(sim, SIM_HZ / 2);
    expect(Math.hypot(main.x - p3.x, main.y - p3.y)).toBeLessThan(d0);
  });

  it('every player runs away from the nearest guard in their lane, off the map', () => {
    const { sim, p1, p2, p3, p4 } = rushWorld();
    beginRush(sim.world, [p1.id]);
    const start = new Map(sim.world.characters.map((c) => [c.id, c.x]));
    run(sim, Math.round((T.rush.reactMs / 1000) * SIM_HZ) + 30);
    // Upper lane: p1 is right of the guard (x 10) → right; p2 is left of it → left.
    expect(p1.x).toBeGreaterThan(start.get(p1.id)!);
    expect(p2.x).toBeLessThan(start.get(p2.id)!);
    for (const c of [p1, p2, p3, p4]) {
      expect(c.activity.k).toBe('leaving');
      expect(c.gait === 'run' || c.gait === 'jog').toBe(true);
    }
    run(sim, 12 * SIM_HZ);
    for (const c of [p1, p2, p3, p4]) expect(c.x < 0 || c.x > L.size.w).toBe(true);
  });

  it('ends live holds: nothing is stolen after the reveal', () => {
    const { sim, p1 } = rushWorld();
    sim.world.holds.push({
      id: 99,
      kind: 'pickpocket',
      actor: p1.id,
      target: { k: 'pocket', victim: 2 },
      startTick: 0,
      endTick: sim.world.tick + 5,
      result: null,
    });
    beginRush(sim.world, []);
    sim.step();
    expect(sim.world.holds.every((h) => h.result !== null)).toBe(true);
  });
});

describe('close calls for the match stats (SPEC §6.17)', () => {
  it('a grab released during a merchant glance aimed at its thief', () => {
    const sim = quietSim(14, 2);
    sim.step(); // stalls and merchants
    const w = sim.world;
    const stall = w.stalls.find((s) => s.open && s.merchant !== null)!;
    const m = w.merchants.find((x) => x.id === stall.merchant)!;
    const thief = w.characters[0]!;
    w.events.length = 0;
    w.holds.push({
      id: 7,
      kind: 'grab',
      actor: thief.id,
      target: { k: 'item', stall: stall.id, slot: 0, fromShelf: false },
      startTick: 0,
      endTick: 99,
      result: 'cancelled',
    });
    m.glance = { stage: 'windup', at: thief.id, until: w.tick + 10 };
    step(sim.context());
    expect(w.events).toContainEqual({
      ch: 'phone',
      player: 'p1',
      e: 'closeCall',
      cause: 'merchantGlance',
    });
    // Aimed at someone else: no close call.
    w.events.length = 0;
    m.glance = { stage: 'windup', at: w.characters[1]!.id, until: w.tick + 10 };
    step(sim.context());
    expect(w.events).toEqual([]);
  });

  it('a guard chase escaped (every chaser gave up)', () => {
    const sim = quietSim(15, 2);
    const ctx = sim.context();
    const g1 = spawnPatrolGuard(ctx, 0);
    const g2 = spawnPatrolGuard(ctx, 2);
    const thief = sim.world.characters[1]!;
    for (const g of [g1, g2])
      g.mode = { k: 'chase', thief: thief.id, lastSeen: { x: 0, y: 0 }, unseenTicks: 0 };
    step(sim.context());
    sim.world.events.length = 0;
    sim.world.events.push(
      { ch: 'tv', e: 'guardGiveUp', guard: g1.id },
      { ch: 'tv', e: 'guardGiveUp', guard: g2.id },
    );
    step(sim.context());
    const calls = sim.world.events.filter((e) => e.ch === 'phone');
    expect(calls).toEqual([{ ch: 'phone', player: 'p2', e: 'closeCall', cause: 'guardEscape' }]);
  });
});
