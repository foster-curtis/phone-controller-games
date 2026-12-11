// Lifecycle (SPEC §6.10, §6.14, §6.18; §12.3 step 10): mid-round walk-on joins (an NPC-driven arrival
// through a lane entry, then the phone takes over), disconnect takeover (NPC behavior drives the
// character until the player reconnects; a live hold cancels), leave (walks off the map like a leaving
// NPC), the crowd budget (a walk-on takes an NPC's place) and the end-of-round guard rush (the main
// guard charges the top earner, three more burst in from the gate, every player runs off the map).
// Also the close-call events the stats need that no other system emits (SPEC §6.17; BUILD_PLAN [C2]):
// a grab released during a merchant glance aimed at its thief, and a guard chase escaped.
// Nothing here reaches the TV but `enter`, `exit`, `phase`, `gate`, `reinforcement` and `guardSpot`,
// which NPCs and guards produce too (SPEC §6.11).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are TF16's.
import type { Content, EntryDef, EntryId, LaneId, ShopId, Vec2 } from '../../../content/types';
import { makeCitizen } from '../citizen';
import { dist } from '../geometry';
import { GUARD_TUNING, laneOf, spawnReinforcement } from '../guards';
import { holds } from '../holds';
import { findPath, navGraph } from '../nav';
import { startLeaving } from '../npc';
import { openShops } from '../npc/churn';
import { createMind } from '../npc/mind';
import { assignOutfit as drawOutfit, OUTFIT_STREAM } from '../outfits';
import type { StepContext } from '../systems';
import { TUNING } from '../tuning';
import type {
  Activity,
  Character,
  EntityId,
  Guard,
  PlayerId,
  Side,
  SimCommand,
  World,
} from '../types';
import { STEP_MS } from '../types';
import { LIFECYCLE_TUNING as T } from './tuning';
import type { AssignOutfit, FleeRecord, LifecycleState, RushState } from './types';

export type {
  AssignOutfit,
  CrowdBand,
  FleeRecord,
  LifecycleState,
  RushState,
  WalkOnRecord,
} from './types';
export { LIFECYCLE_TUNING } from './tuning';

/** The one outfit draw for players and NPCs (lives in `../outfits`, BUILD_PLAN §8 [TF2]). */
export const assignOutfit: AssignOutfit = drawOutfit;

// ---- state -------------------------------------------------------------------------------------

/** The round's lifecycle state (`World.lifecycle`), created on first use. */
export function lifecycleOf(world: World): LifecycleState {
  return (world.lifecycle ??= { walkOns: [], leaving: [], rush: null });
}

const playerOf = (c: Character): PlayerId | null =>
  c.control.k === 'npc' ? null : c.control.playerId;

const characterOf = (world: World, player: PlayerId): Character | null =>
  world.characters.find((c) => playerOf(c) === player) ?? null;

const byId = (world: World, id: EntityId): Character | null =>
  world.characters.find((c) => c.id === id) ?? null;

/** Activities the guards and the stocks own: the mind waits them out. */
const BUSY = new Set<Activity['k']>(['caught', 'marched', 'stocks', 'handsUp']);

/** Clears an NPC mind's errand so it starts fresh (takeover, hand-off, reconnect). */
function resetMind(c: Character): void {
  const n = c.npc;
  const nav = n.nav!;
  n.state = 'wandering';
  n.goal = null;
  n.until = 0;
  nav.leg = 'none';
  nav.path = [];
  nav.stall = null;
  nav.spot = -1;
  nav.detour = false;
  nav.look = null;
  nav.exit = null;
  nav.alley = -1;
  nav.held = [];
  nav.avoid = -1;
  nav.faceTo = null;
  nav.looks = 0;
  nav.moment = 'none';
  nav.pauseUntil = 0;
}

/** Holds the mind still (the guards, the stocks or the rush move the body). */
function pinMind(c: Character, tick: number): void {
  c.npc.state = 'wandering';
  c.npc.nav!.path = [];
  c.npc.nav!.pauseUntil = tick + 1;
}

/** Ends a character's live hold and drops any arm (SPEC §6.18: a disconnect mid-hold cancels it). */
function cancelHold(ctx: StepContext, c: Character): void {
  const h = holds.activeFor(ctx.world, c.id);
  if (h) holds.end(ctx, h, 'cancelled');
  const m = ctx.world.holdMachine;
  if (m) m.arms = m.arms.filter((a) => a.actor !== c.id);
}

/** The phone has the character again: NPC-only activities end, the stick drives it. */
function handBack(c: Character): void {
  const k = c.activity.k;
  if (k === 'entering' || k === 'leaving' || k === 'browsing') c.activity = { k: 'free' };
  c.browseAt = null;
  resetMind(c);
}

// ---- walk-on (SPEC §6.18) ----------------------------------------------------------------------

/**
 * Where a mid-round joiner walks on: one of the four lane entries at random among those with no guard
 * within `walkOn.guardClear` of its first on-screen point (any entry if none is clear). `r` in [0, 1).
 */
export function pickWalkOnEntry(world: World, content: Content, r: number): EntryId {
  const all = content.layout.entries;
  const clear = all.filter((e) =>
    world.guards.every((g) => dist(g.x, g.y, e.at.x, e.at.y) > T.walkOn.guardClear),
  );
  const pool = clear.length > 0 ? clear : all;
  return pool[Math.min(pool.length - 1, Math.max(0, Math.floor(r * pool.length)))]!.id;
}

/** Just off screen at the entry, never on top of someone still walking in (as `npc.spawn`). */
function spawnPoint(world: World, e: EntryDef, r: number, spread: number): Vec2 {
  const out = Math.sign(e.spawn.x - e.at.x) || 1;
  const at = { x: e.spawn.x, y: e.spawn.y + spread * TUNING.churn.spawnSpreadY };
  for (let tries = 0; tries < 20; tries++) {
    const hit = world.characters.some(
      (c) => (c.x - at.x) ** 2 + (c.y - at.y) ** 2 < (2 * r + 0.1) ** 2,
    );
    if (!hit) break;
    at.x += out * (2 * r + 0.1);
  }
  return at;
}

function walkOn(ctx: StepContext, player: PlayerId, side: Side, entry: EntryId): void {
  const { world, content } = ctx;
  if (world.phase !== 'play' || characterOf(world, player)) return;
  const e = content.layout.entries.find((x) => x.id === entry);
  if (!e) return;
  const st = lifecycleOf(world);
  // Built exactly like an NPC arrival (churn's `spawnNpc`): same mind, outfit stream, entry walk.
  const id = world.nextId;
  const rng = ctx.rng(`npc:${id}`);
  const mind = createMind(rng, content, openShops(world));
  const r = content.balance.movement.bodyRadius;
  const at = spawnPoint(world, e, r, rng.next() * 2 - 1);
  const outfit = drawOutfit(ctx.rng(OUTFIT_STREAM), content.balance.outfit);
  // NPC-driven until a few paces on screen: the walk to the map edge, then `onScreenMs`.
  const edge = e.spawn.x < e.at.x ? 0 : content.layout.size.w;
  const speed = content.balance.movement.walk * mind.personality.speed;
  const offMs = (Math.abs(at.x - edge) / Math.max(0.1, speed)) * 1000;
  const handOffAt = world.tick + ctx.ticks(offMs + T.walkOn.onScreenMs);
  const c = makeCitizen(
    world,
    at,
    r,
    outfit,
    mind,
    { k: 'walkOn', playerId: player, handOffAt },
    side,
    { k: 'entering', entry },
    Math.atan2(e.at.y - at.y, e.at.x - at.x),
  );
  mind.nav!.leg = 'entry';
  mind.nav!.path = [{ x: e.at.x, y: at.y }];
  mind.goal = { x: e.at.x, y: at.y };
  world.characters.push(c);
  st.walkOns.push({ player, entry, handOffAt, done: false });
  // The join counts against the NPC budget, so the crowd size stays the same (SPEC §6.18).
  world.plannedNpcs = Math.max(0, world.plannedNpcs - 1);
  ctx.emit({ ch: 'tv', e: 'enter', character: c.id });
  // Churn only adds, so if the crowd now tops the smaller budget the shopper nearest an exit heads home
  // early (one per join; it still counts until it is off the map).
  const staying = world.characters.filter(
    (x) => x.control.k === 'npc' && x.activity.k !== 'leaving',
  );
  if (staying.length > world.plannedNpcs) {
    let extra: Character | null = null;
    let best = Infinity;
    for (const x of staying) {
      if (x.activity.k !== 'free' && x.activity.k !== 'browsing') continue;
      for (const en of ctx.content.layout.entries) {
        const d = dist(x.x, x.y, en.at.x, en.at.y);
        if (d < best) [best, extra] = [d, x];
      }
    }
    if (extra) startLeaving(ctx, extra, ctx.rng(`npc:${extra.id}`));
  }
}

function handOffs(ctx: StepContext): void {
  const { world } = ctx;
  const st = lifecycleOf(world);
  for (const c of world.characters) {
    if (c.control.k !== 'walkOn' || world.tick < c.control.handOffAt) continue;
    const player = c.control.playerId;
    c.control = { k: 'player', playerId: player };
    handBack(c);
    const rec = st.walkOns.find((w) => w.player === player);
    if (rec) rec.done = true;
    ctx.emit({ ch: 'phone', player, e: 'handOff' });
  }
}

// ---- takeover and reconnect (SPEC §6.18, §11 #30) ----------------------------------------------

function takeover(ctx: StepContext, player: PlayerId): void {
  const c = characterOf(ctx.world, player);
  if (!c || c.control.k === 'takeover') return;
  cancelHold(ctx, c);
  const walking = c.control.k === 'walkOn';
  c.control = { k: 'takeover', playerId: player };
  c.browseAt = null;
  const k = c.activity.k;
  if (k === 'browsing' || k === 'holding' || k === 'tipping' || k === 'tossing')
    c.activity = { k: 'free' };
  // A walk-on keeps walking in under the same mind; anyone else starts a fresh errand.
  if (!walking) resetMind(c);
}

function reclaim(ctx: StepContext, player: PlayerId): void {
  const { world } = ctx;
  const c = characterOf(world, player);
  const st = lifecycleOf(world);
  if (!c || c.control.k !== 'takeover' || st.leaving.includes(player)) return;
  const rec = st.walkOns.find((w) => w.player === player && !w.done);
  if (rec) {
    c.control = { k: 'walkOn', playerId: player, handOffAt: rec.handOffAt };
    return;
  }
  c.control = { k: 'player', playerId: player };
  handBack(c);
}

/** A rng-free refill: the next open shop in id order the mind hasn't just visited. */
function nextShop(world: World, c: Character): ShopId | null {
  const shops = openShops(world).filter((s) => s !== 'pawnbroker');
  if (shops.length === 0) return null;
  return shops[c.id % shops.length]!;
}

/**
 * A taken-over character shops like any NPC but never walks off: a finished wish list gets another
 * stop, and the mind waits while the guards or the stocks own the body (SPEC §6.18 "keeps their spot").
 */
function keepTakeovers(ctx: StepContext): void {
  const { world } = ctx;
  const st = lifecycleOf(world);
  for (const c of world.characters) {
    if (c.control.k !== 'takeover' || st.leaving.includes(c.control.playerId)) continue;
    if (BUSY.has(c.activity.k)) {
      pinMind(c, world.tick);
      continue;
    }
    if (c.npc.state === 'leaving') {
      resetMind(c);
      c.activity = { k: 'free' };
    }
    if (c.npc.wishList.length === 0) {
      const shop = nextShop(world, c);
      if (shop) c.npc.wishList.push(shop);
    }
  }
}

// ---- leave (SPEC §6.18) ------------------------------------------------------------------------

function walkOff(ctx: StepContext, c: Character): void {
  c.control = { k: 'takeover', playerId: playerOf(c)! };
  c.browseAt = null;
  resetMind(c);
  startLeaving(ctx, c, ctx.rng(`npc:${c.id}`));
}

function leave(ctx: StepContext, player: PlayerId): void {
  const { world } = ctx;
  const st = lifecycleOf(world);
  const i = st.walkOns.findIndex((w) => w.player === player);
  if (i >= 0) {
    // The walk-on's place goes back to the crowd.
    st.walkOns.splice(i, 1);
    world.plannedNpcs += 1;
  }
  const c = characterOf(world, player);
  if (!c || st.leaving.includes(player)) return;
  cancelHold(ctx, c);
  st.leaving.push(player);
  // Caught, marched or in the stocks: walks off once free. Otherwise now.
  if (BUSY.has(c.activity.k)) c.control = { k: 'takeover', playerId: player };
  else if (world.phase === 'play') walkOff(ctx, c);
  else c.control = { k: 'takeover', playerId: player };
}

function leavers(ctx: StepContext): void {
  const { world } = ctx;
  const st = lifecycleOf(world);
  st.leaving = st.leaving.filter((p) => characterOf(world, p) !== null);
  for (const p of st.leaving) {
    const c = characterOf(world, p)!;
    if (c.activity.k === 'leaving') continue;
    if (BUSY.has(c.activity.k)) pinMind(c, world.tick);
    else walkOff(ctx, c);
  }
}

// ---- close calls (SPEC §6.17 stats; BUILD_PLAN [C2]) -------------------------------------------

/** Who each chasing guard chased last step (outside `World`, like the guards' own bookkeeping). */
const chases = new WeakMap<World, Map<EntityId, EntityId>>();

function closeCalls(ctx: StepContext): void {
  const w = ctx.world;
  // A grab let go during a merchant's glance aimed at its thief, not caught (holds end with `result`
  // on the step they end, and are dropped at the start of the next).
  for (const h of w.holds) {
    if (h.result !== 'cancelled' || h.kind !== 'grab' || h.target.k !== 'item') continue;
    const actor = byId(w, h.actor);
    const player = actor && playerOf(actor);
    if (!actor || player === null || actor.control.k !== 'player') continue;
    const stallId = h.target.stall;
    const stall = w.stalls.find((s) => s.id === stallId);
    const m = stall?.merchant == null ? null : w.merchants.find((x) => x.id === stall.merchant);
    if (m?.glance && m.glance.at === actor.id)
      ctx.emit({ ch: 'phone', player, e: 'closeCall', cause: 'merchantGlance' });
  }
  // A chase every guard gave up (the thief stayed out of sight for `escapeMs`, SPEC §6.12).
  const prev = chases.get(w);
  if (prev) {
    const done = new Set<EntityId>();
    for (const e of w.events) {
      if (e.ch !== 'tv' || e.e !== 'guardGiveUp') continue;
      const thief = prev.get(e.guard);
      if (thief === undefined || done.has(thief)) continue;
      done.add(thief);
      const c = byId(w, thief);
      const player = c && playerOf(c);
      if (player) ctx.emit({ ch: 'phone', player, e: 'closeCall', cause: 'guardEscape' });
    }
  }
  const now = new Map<EntityId, EntityId>();
  for (const g of w.guards) if (g.mode.k === 'chase') now.set(g.id, g.mode.thief);
  chases.set(w, now);
}

// ---- the round transition rush (SPEC §6.14) ----------------------------------------------------

/**
 * Starts the round transition on a world frozen at hands up: the sim steps again in phase `rush`
 * (the host steps `rush` like `play`), and the next lifecycle step sets the rush up. `top` are the
 * round's top earners' characters (the main guard charges the first one still here).
 */
export function beginRush(world: World, top: readonly EntityId[]): void {
  const st = lifecycleOf(world);
  world.phase = 'rush';
  world.phaseEndsAt = null;
  st.rush = { top: [...top], startedAt: -1, targets: [], fleeing: [] };
}

/** Players the rush moves: everyone a phone owns or owned, except thieves locked in the stocks. */
const runners = (world: World): Character[] =>
  world.characters.filter((c) => c.control.k !== 'npc' && c.activity.k !== 'stocks');

const offMap = (world: World, c: Character, content: Content): boolean =>
  c.x < 0 || c.x > content.layout.size.w || world.characters.indexOf(c) < 0;

function setupRush(ctx: StepContext, rush: RushState): void {
  const { world, content } = ctx;
  rush.startedAt = world.tick;
  ctx.emit({ ch: 'tv', e: 'phase', phase: 'rush' });
  // Nothing more is stolen: live holds end, arms drop.
  for (const h of [...world.holds]) if (h.result === null) holds.end(ctx, h, 'cancelled');
  if (world.holdMachine) world.holdMachine.arms = [];
  const players = runners(world).sort((a, b) => a.id - b.id);
  const top = rush.top.find((id) => players.some((p) => p.id === id)) ?? null;
  const gate = content.layout.gate;
  let fromGate = 0;
  const burstIn = (): Guard => {
    const g = spawnReinforcement(ctx);
    g.y = gate.spawn.y - fromGate * T.rush.gateGap;
    fromGate += 1;
    return g;
  };
  // The main guard (the first on the map) spots the top earner: red "!" and he charges.
  const main = [...world.guards].sort((a, b) => a.id - b.id).find((g) => g.mode.k !== 'enter');
  const lead = main ?? burstIn();
  lead.alert = true;
  lead.bangUntil = world.tick + ctx.ticks(GUARD_TUNING.bangMs);
  rush.targets.push({ guard: lead.id, target: top });
  if (top !== null) ctx.emit({ ch: 'tv', e: 'guardSpot', guard: lead.id, at: top });
  // Three more burst in from the top gate after the other players.
  const others = players.filter((p) => p.id !== top);
  for (let i = 0; i < 3; i++) {
    const g = burstIn();
    g.alert = true;
    rush.targets.push({
      guard: g.id,
      target: others.length ? others[i % others.length]!.id : null,
    });
  }
  // Any other guard on the map joins in after the nearest player.
  for (const g of world.guards)
    if (!rush.targets.some((t) => t.guard === g.id))
      rush.targets.push({ guard: g.id, target: null });
  for (const g of world.guards) {
    if (g.mode.k === 'enter') continue;
    g.mode = { k: 'rush', target: rush.targets.find((t) => t.guard === g.id)!.target };
    g.alert = true;
  }
}

function nearestRunner(ctx: StepContext, from: Vec2): Character | null {
  let best: Character | null = null;
  let bd = Infinity;
  for (const c of runners(ctx.world)) {
    if (offMap(ctx.world, c, ctx.content)) continue;
    const d = dist(from.x, from.y, c.x, c.y);
    if (d < bd - 1e-9) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function moveGuard(g: Guard, to: Vec2, speed: number): void {
  const d = dist(g.x, g.y, to.x, to.y);
  if (d <= GUARD_TUNING.arrive) {
    g.vx = 0;
    g.vy = 0;
    return;
  }
  g.vx = ((to.x - g.x) / d) * speed;
  g.vy = ((to.y - g.y) / d) * speed;
  g.facing = Math.atan2(g.vy, g.vx);
}

function stepRushGuard(ctx: StepContext, rush: RushState, g: Guard): void {
  const { world, content } = ctx;
  const b = content.balance.guards;
  const target = rush.targets.find((t) => t.guard === g.id)?.target ?? null;
  g.gait = 'jog';
  g.pose = 'jog';
  if (g.mode.k === 'enter') {
    // Down the gate aisle (off the nav graph) into the upper lane.
    const at = content.layout.gate.at;
    if (dist(g.x, g.y, at.x, at.y) > GUARD_TUNING.arrive) return moveGuard(g, at, b.jogSpeed);
    g.mode = { k: 'rush', target };
  }
  if (g.mode.k !== 'rush') g.mode = { k: 'rush', target };
  const mark = g.mode.target === null ? null : byId(world, g.mode.target);
  const chase = mark && !offMap(world, mark, content) ? mark : nearestRunner(ctx, g);
  if (!chase) {
    g.vx = 0;
    g.vy = 0;
    g.gait = 'idle';
    g.pose = 'patrol';
    return;
  }
  const path = findPath(navGraph(content.layout, g.r), g, chase);
  moveGuard(g, path[0] ?? chase, b.jogSpeed);
}

/** Away from the nearest guard in the runner's lane (never toward one), out at that lane's end. */
function fleePath(ctx: StepContext, c: Character, guards: readonly Vec2[]): Vec2[] {
  const L = ctx.content.layout;
  const lanes = Object.values(L.lanes);
  const lane: LaneId =
    laneOf(L, c) ?? lanes.reduce((a, l) => (Math.abs(l.y - c.y) < Math.abs(a.y - c.y) ? l : a)).id;
  let near: Vec2 | null = null;
  let nd = Infinity;
  for (const g of guards) {
    if (laneOf(L, g) !== lane) continue;
    const d = dist(c.x, c.y, g.x, g.y);
    if (d < nd - 1e-9) {
      nd = d;
      near = g;
    }
  }
  const mid = L.size.w / 2;
  const right = near ? near.x <= c.x : c.x >= mid;
  const exit = L.entries.find((e) => e.lane === lane && e.at.x > mid === right)!;
  const out = { x: right ? L.size.w + T.rush.offMap : -T.rush.offMap, y: exit.at.y };
  return [...findPath(navGraph(L, c.r), c, exit.at), out];
}

function run(ctx: StepContext, c: Character, f: FleeRecord): void {
  while (f.path.length > 0 && dist(c.x, c.y, f.path[0]!.x, f.path[0]!.y) < T.rush.waypoint)
    f.path.shift();
  const goal = f.path[0];
  if (!goal) {
    c.vx = 0;
    c.vy = 0;
    return;
  }
  const d = dist(c.x, c.y, goal.x, goal.y);
  const speed = ctx.content.balance.movement.run;
  c.vx = ((goal.x - c.x) / d) * speed;
  c.vy = ((goal.y - c.y) / d) * speed;
}

function stepRush(ctx: StepContext): void {
  const { world } = ctx;
  const rush = lifecycleOf(world).rush;
  if (!rush) return;
  if (rush.startedAt < 0) setupRush(ctx, rush);
  for (const g of world.guards) stepRushGuard(ctx, rush, g);
  if (world.tick < rush.startedAt + ctx.ticks(T.rush.reactMs)) return;
  // Guards still in the gate aisle count as standing at its mouth (they are about to be there).
  const gate = ctx.content.layout.gate.at;
  const spots = world.guards.map((g) => (g.mode.k === 'enter' ? gate : { x: g.x, y: g.y }));
  for (const c of runners(world)) {
    let f = rush.fleeing.find((x) => x.character === c.id);
    if (!f) {
      f = { character: c.id, path: fleePath(ctx, c, spots) };
      rush.fleeing.push(f);
      c.activity = { k: 'leaving' };
      c.browseAt = null;
    }
    pinMind(c, world.tick);
    run(ctx, c, f);
  }
}

// ---- the step (SPEC §12.3 step 10) -------------------------------------------------------------

function apply(ctx: StepContext, cmd: SimCommand): void {
  switch (cmd.k) {
    case 'join':
      return walkOn(ctx, cmd.player, cmd.side, cmd.entry);
    case 'disconnect':
      return takeover(ctx, cmd.player);
    case 'reconnect':
      return reclaim(ctx, cmd.player);
    case 'leave':
      return leave(ctx, cmd.player);
    default:
      return;
  }
}

export function step(ctx: StepContext): void {
  const { world } = ctx;
  if (world.phase === 'play') closeCalls(ctx);
  for (const cmd of ctx.commands) apply(ctx, cmd);
  if (world.phase === 'play') {
    handOffs(ctx);
    keepTakeovers(ctx);
    leavers(ctx);
  } else if (world.phase === 'rush') stepRush(ctx);
}

/** Sim ms until a walk-on's hand-off (phones show it as `endsInMs`). */
export const handOffInMs = (world: World, handOffAt: number): number =>
  Math.max(0, (handOffAt - world.tick) * STEP_MS);
