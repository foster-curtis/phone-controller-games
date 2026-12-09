// Pickpocketing (SPEC §6.8, §6.12, §6.13; §12.3 step 6). A player standing behind someone within reach
// arms PICKPOCKET when the `hold` bit rises; the hold machine (TF3) times the 2000 ms and cancels it on
// move, turn or out of reach. On completion the take is a low-weighted 8–20 d roll, or all the victim
// has: a player victim gets no warning, then "Your purse feels lighter… −N" on their phone only; an NPC
// victim's purse shrinks and it stays alert for a while. An NPC victim may glance (~25 %, more if robbed
// recently): a wind-up aimed at the pickpocket (C2: over-the-shoulder, `citizen.glanceShoulder`, the
// wind-up from `balance.npcGlance`), then the look; a live hold at the look is caught: nothing taken,
// the NPC points and shouts "THIEF!" and the guards are alerted. Nothing on the TV marks a successful
// pickpocket (SPEC §6.11): only the glance, the shout and the guards are TV events.
// C4 (SPEC §6.8, §11 #42): the stick walks the thief during the hold (input, holds); an NPC victim that
// faces the thief (front arc) catches at once, no wind-up; each bystander NPC within `bystanderRange`
// facing the thief rolls `bystanderChance` once per hold to shout; an NPC picking up a coin never glances.
// This step also applies tip-off commands and expiry (tipoff/, BUILD_PLAN §8 [TF14]).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import type { LaneId, LayoutDef } from '../../../content/types';
import type { Balance, Content } from '../../../content/types';
import { ledgerOf } from '../catches';
import { inputEdges } from '../derived';
import { dist, rectDist } from '../geometry';
import { guards, laneOf } from '../guards';
import { holds } from '../holds';
import { POSE_OVERRIDES } from '../movement';
import type { StepContext } from '../systems';
import { applyTipCommands, expireTips } from '../tipoff';
import type { Activity, Character, EntityId, Hold, Npc, Tick, World } from '../types';
import { isLucky, lowRoll } from '../economy/rolls';
import { inFrontArc, isBehind } from './arcs';
import { PICKPOCKET_TUNING as T } from './tuning';
import type { PickpocketApi } from './types';

export type { PickpocketApi } from './types';
export { PICKPOCKET_TUNING } from './tuning';
export { inFrontArc, isBehind } from './arcs';

/** Characters that can't be pickpocketed or pickpocket (SPEC §6.13 stocks, §6.14, §6.18). */
const BUSY = new Set(['caught', 'marched', 'stocks', 'handsUp', 'entering', 'leaving']);

const charOf = (world: World, id: EntityId): Character | null =>
  world.characters.find((c) => c.id === id) ?? null;

const isPocket = (h: Hold): h is Hold & { target: { k: 'pocket'; victim: EntityId } } =>
  h.target.k === 'pocket';

// ---- per-world bookkeeping outside `World` (like derived.ts) -----------------------------------

interface Book {
  /** Live pocket holds on NPC victims: the tick the victim's wind-up starts, or null (no glance). */
  plans: Map<number, { victim: EntityId; at: Tick | null }>;
  /** An NPC's activity before it pointed and shouted, restored after. */
  before: Map<EntityId, Activity>;
  /** A winding-up NPC's body facing: only the head turns until the look (SPEC §6.8, [C2]). */
  facing: Map<EntityId, number>;
  /** Per live pocket hold, the bystanders that already rolled to notice it (once per hold, C4). */
  rolled: Map<number, Set<EntityId>>;
}
const books = new WeakMap<World, Book>();
function book(world: World): Book {
  let b = books.get(world);
  if (!b) {
    b = { plans: new Map(), before: new Map(), facing: new Map(), rolled: new Map() };
    books.set(world, b);
  }
  return b;
}

/** Characters with a live PICKPOCKET hold this step: they play the pickpocket reach (SPEC §6.21). */
const reaching = new WeakSet<Character>();

// The sim's poses for these (movement.ts would otherwise set idle/walk from speed).
POSE_OVERRIDES.push((c) => {
  const g = c.npc.glance;
  if (g && c.control.k === 'npc') return g.stage === 'windup' ? 'glanceWindup' : 'glanceLook';
  if (c.activity.k === 'pointing') return 'point';
  if (c.activity.k === 'holding' && reaching.has(c)) return 'pickpocket';
  return null;
});

// ---- who is behind whom --------------------------------------------------------------------------

function targetFor(world: World, actorId: EntityId, content: Content): EntityId | null {
  const actor = charOf(world, actorId);
  if (!actor || actor.activity.k !== 'free' || actor.browseAt != null) return null;
  let best: Character | null = null;
  let bd = Infinity;
  for (const c of world.characters) {
    if (c.id === actor.id || BUSY.has(c.activity.k)) continue;
    if (!isBehind(actor, c, content.balance)) continue;
    const d = dist(actor.x, actor.y, c.x, c.y);
    if (d < bd - 1e-9) {
      bd = d;
      best = c;
    }
  }
  return best?.id ?? null;
}

export const pickpocket: PickpocketApi = { targetFor };

// ---- NPC glance (SPEC §6.8; [C2] wind-up decision) ----------------------------------------------

/** An NPC victim's glance chance this attempt: higher while it was robbed recently (SPEC §6.8). */
export function glanceChance(npc: Pick<Npc, 'alertUntil'>, tick: Tick, b: Balance): number {
  return tick < npc.alertUntil ? b.npcGlance.robbedChance : b.npcGlance.chance;
}

/** Rolls once per hold whether (and when) an NPC victim glances (seeded `glance:<victim>`). */
function planGlance(ctx: StepContext, h: Hold, victim: Character): Tick | null {
  const b = ctx.content.balance;
  const rng = ctx.rng(`glance:${victim.id}`);
  const roll = rng.next();
  const when = rng.next();
  if (roll >= glanceChance(victim.npc, ctx.world.tick, b)) return null;
  const hold = b.pickpocket.holdMs;
  const from = hold * T.glanceFrom;
  const to = Math.max(from, hold - b.npcGlance.windupMs - hold * T.glanceMargin);
  return h.startTick + ctx.ticks(from + (to - from) * when);
}

/**
 * Debug / e2e (`?debug=1` hooks only): the NPC victim of live pocket hold `holdId` starts its wind-up
 * at `at` (default: next step). False if there is no such hold on an NPC.
 */
export function forceGlance(world: World, holdId: number, at: Tick = world.tick): boolean {
  const h = world.holds.find((x) => x.id === holdId && x.result === null);
  if (!h || !isPocket(h)) return false;
  const v = charOf(world, h.target.victim);
  if (!v || v.control.k !== 'npc') return false;
  book(world).plans.set(h.id, { victim: v.id, at });
  return true;
}

/** An NPC picking up a coin never glances back (C4, SPEC §6.8, §6.10; its front arc still catches). */
const pickingUp = (c: Character): boolean =>
  c.npc.state === 'pickingUp' || c.activity.k === 'pickingUp';

/** Stands an NPC still for the glance or shout (its mind waits; SPEC §6.10 never-frozen is brief). */
function standStill(c: Character, until: Tick): void {
  c.vx = 0;
  c.vy = 0;
  const nav = c.npc.nav;
  if (nav) nav.pauseUntil = Math.max(nav.pauseUntil, until);
}

const face = (c: Character, at: { x: number; y: number }) => {
  if (dist(c.x, c.y, at.x, at.y) > 1e-6) c.facing = Math.atan2(at.y - c.y, at.x - c.x);
};

/** The lane an alert is raised in: the thief's lane, or the nearest one (alleys, passages). */
function alertLane(layout: LayoutDef, p: { x: number; y: number }): LaneId {
  const direct = laneOf(layout, p);
  if (direct) return direct;
  let best: LaneId | null = null;
  let bd = Infinity;
  for (const lane of Object.values(layout.lanes)) {
    const d = rectDist(p.x, p.y, lane.rect);
    if (d < bd) {
      bd = d;
      best = lane.id;
    }
  }
  return best!;
}

/** The look caught `thief` mid-hold: nothing taken, point-and-shout, guards alerted (SPEC §6.8). */
function npcCatch(ctx: StepContext, npc: Character, thief: Character): void {
  const w = ctx.world;
  holds.caught(ctx, thief.id);
  npc.npc.glance = null;
  const until = w.tick + ctx.ticks(T.shoutMs);
  const bk = book(w);
  if (!bk.before.has(npc.id) && npc.activity.k !== 'pointing') bk.before.set(npc.id, npc.activity);
  npc.activity = { k: 'pointing', at: thief.id, until };
  face(npc, thief);
  standStill(npc, until);
  ctx.emit({ ch: 'tv', e: 'shout', by: npc.id, at: thief.id });
  if (thief.control.k !== 'npc')
    ctx.emit({ ch: 'phone', player: thief.control.playerId, e: 'pickpocketFailed' });
  guards.raiseAlert(ctx, thief.id, alertLane(ctx.content.layout, thief), 'npcAlert');
}

function stepGlances(ctx: StepContext): void {
  const w = ctx.world;
  const b = ctx.content.balance.npcGlance;
  const bk = book(w);
  // Wind-ups due this step.
  for (const [id, plan] of bk.plans) {
    if (plan.at === null || w.tick < plan.at) continue;
    bk.plans.delete(id);
    const h = w.holds.find((x) => x.id === id && x.result === null);
    const v = charOf(w, plan.victim);
    const thief = h ? charOf(w, h.actor) : null;
    if (!h || !v || !thief || v.npc.glance || v.activity.k === 'pointing') continue;
    if (pickingUp(v)) continue; // no glance while picking up a coin; the plan is spent (C4)
    v.npc.glance = { stage: 'windup', at: thief.id, until: w.tick + ctx.ticks(b.windupMs) };
    bk.facing.set(v.id, v.facing);
    standStill(v, v.npc.glance.until + ctx.ticks(b.lookMs));
    // Aimed at the pickpocket's spot: the scene turns the head and swoosh arc there (C2).
    ctx.emit({ ch: 'tv', e: 'glanceWindup', by: v.id, toward: { x: thief.x, y: thief.y } });
  }
  // Running glances (NPCs only; a merchant's glance is his own, `Merchant.glance`).
  for (const c of w.characters) {
    const g = c.npc.glance;
    if (!g || c.control.k !== 'npc') continue;
    const target = g.at === null ? null : charOf(w, g.at);
    c.vx = 0;
    c.vy = 0;
    if (g.stage === 'windup') {
      c.facing = bk.facing.get(c.id) ?? c.facing; // its mind's look-around doesn't turn the body
      if (w.tick < g.until) continue;
      bk.facing.delete(c.id);
      g.stage = 'look';
      g.until = w.tick + ctx.ticks(b.lookMs);
      if (target) face(c, target);
      ctx.emit({
        ch: 'tv',
        e: 'glanceLook',
        by: c.id,
        ...(target ? { toward: { x: target.x, y: target.y } } : {}),
      });
    } else if (target) face(c, target);
    // The look (never the wind-up) catches a live pickpocket hold on this NPC by the one it looks at.
    const caught =
      target !== null &&
      w.holds.some(
        (h) =>
          h.result === null && h.actor === target.id && isPocket(h) && h.target.victim === c.id,
      );
    if (g.stage === 'look' && caught) npcCatch(ctx, c, target);
    else if (g.stage === 'look' && w.tick >= g.until) c.npc.glance = null;
  }
  // Pointing and shouting NPCs stand facing the thief, then carry on.
  for (const c of w.characters) {
    const a = c.activity;
    if (a.k !== 'pointing' || c.control.k !== 'npc') continue;
    c.vx = 0;
    c.vy = 0;
    const t = charOf(w, a.at);
    if (t) face(c, t);
    if (w.tick < a.until) continue;
    c.activity = bk.before.get(c.id) ?? { k: 'free' };
    bk.before.delete(c.id);
  }
}

// ---- being faced (C4, SPEC §6.8, §11 #42) -------------------------------------------------------

/** Live pocket holds, in hold order. */
const livePockets = (w: World) =>
  w.holds.filter(
    (h): h is Hold & { target: { k: 'pocket'; victim: EntityId } } =>
      h.result === null && isPocket(h),
  );

/**
 * An NPC victim facing the thief mid-hold catches at once (no wind-up); otherwise each NPC bystander
 * within `bystanderRange` that faces the thief rolls `bystanderChance` once per hold (seeded
 * `bystander:<id>`), the first step it qualifies, and a pass is a catch by that bystander.
 */
function stepWatchers(ctx: StepContext): void {
  const w = ctx.world;
  const b = ctx.content.balance;
  const bk = book(w);
  for (const h of livePockets(w)) {
    const thief = charOf(w, h.actor);
    const victim = charOf(w, h.target.victim);
    if (!thief || !victim) continue;
    if (victim.control.k === 'npc' && inFrontArc(victim, thief, b)) {
      npcCatch(ctx, victim, thief);
      continue;
    }
    let rolled = bk.rolled.get(h.id);
    if (!rolled) bk.rolled.set(h.id, (rolled = new Set()));
    for (const c of w.characters) {
      if (c.control.k !== 'npc' || c.id === victim.id || c.id === thief.id) continue;
      if (rolled.has(c.id) || BUSY.has(c.activity.k) || c.activity.k === 'pointing') continue;
      if (dist(c.x, c.y, thief.x, thief.y) > b.npcGlance.bystanderRange) continue;
      if (!inFrontArc(c, thief, b)) continue;
      rolled.add(c.id);
      if (ctx.rng(`bystander:${c.id}`).next() < b.npcGlance.bystanderChance) {
        npcCatch(ctx, c, thief);
        break;
      }
    }
  }
  for (const id of [...bk.rolled.keys()])
    if (!w.holds.some((h) => h.id === id && h.result === null)) bk.rolled.delete(id);
}

// ---- the take ------------------------------------------------------------------------------------

function complete(ctx: StepContext, h: Hold & { target: { k: 'pocket'; victim: EntityId } }): void {
  const w = ctx.world;
  const b = ctx.content.balance;
  const actor = charOf(w, h.actor);
  const victim = charOf(w, h.target.victim);
  if (!actor || !victim || actor.side === null) return;
  const ledger = ledgerOf(w);
  const [min, max] = b.pickpocket.amount;
  const roll = Math.floor(lowRoll(ctx.rng('loot'), min, max, b.luck.skew)); // money rounds down
  const has = victim.side ? (ledger?.account(victim.side)?.purse ?? 0) : victim.npc.purse;
  let take = Math.max(0, Math.min(roll, has));
  if (victim.side) take = ledger ? ledger.debit(victim.side, take, actor.side) : 0;
  else {
    victim.npc.purse -= take;
    if (ledger && take > 0) ledger.credit(actor.side, take);
    // Recently robbed: more alert for a while (SPEC §6.8).
    victim.npc.alertUntil = w.tick + ctx.ticks(b.npcGlance.robbedMs);
  }
  if (take <= 0) return;
  // Phone only (SPEC §6.11): no `tv` event for a successful pickpocket.
  if (actor.control.k !== 'npc') {
    const player = actor.control.playerId;
    const lucky = take === roll && isLucky(roll, b.pickpocket.amount);
    ctx.emit({ ch: 'phone', player, e: 'pickpocketed', amount: take, lucky });
    ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
  }
  if (victim.control.k !== 'npc') {
    // No warning during the hold; afterwards the purse feels lighter (SPEC §6.8).
    const player = victim.control.playerId;
    ctx.emit({ ch: 'phone', player, e: 'robbed', amount: take });
    ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
  }
}

// ---- the step (SPEC §12.3 step 6) ----------------------------------------------------------------

export function step(ctx: StepContext): void {
  const w = ctx.world;
  if (w.phase !== 'play') return;
  applyTipCommands(ctx);
  expireTips(ctx);
  const bk = book(w);

  // Holds that ended this step: takes, and close calls (released during a wind-up aimed at you).
  for (const h of w.holds) {
    if (h.result === null || !isPocket(h)) continue;
    bk.plans.delete(h.id);
    if (h.result === 'complete') complete(ctx, h);
    else if (h.result === 'cancelled') {
      const v = charOf(w, h.target.victim);
      const g = v?.npc.glance;
      const actor = charOf(w, h.actor);
      if (g?.stage === 'windup' && g.at === h.actor && actor && actor.control.k !== 'npc')
        ctx.emit({
          ch: 'phone',
          player: actor.control.playerId,
          e: 'closeCall',
          cause: 'npcGlance',
        });
    }
  }

  // Arm PICKPOCKET when the bit rises behind someone (the hold machine starts it next step).
  for (const c of w.characters) {
    if (c.control.k !== 'player' || !inputEdges(w, c.control.playerId).holdRose) continue;
    if (holds.activeFor(w, c.id) || w.holdMachine?.arms.some((a) => a.actor === c.id)) continue;
    const victim = targetFor(w, c.id, ctx.content);
    if (victim !== null) holds.armPickpocket(ctx, c.id, victim);
  }

  // New live holds on NPC victims: roll the glance once per hold.
  for (const h of w.holds) {
    if (h.result !== null || !isPocket(h) || bk.plans.has(h.id)) continue;
    const v = charOf(w, h.target.victim);
    if (!v || v.control.k !== 'npc') continue;
    bk.plans.set(h.id, { victim: v.id, at: planGlance(ctx, h, v) });
  }
  // Plans whose hold is gone.
  for (const id of [...bk.plans.keys()])
    if (!w.holds.some((h) => h.id === id && h.result === null)) bk.plans.delete(id);

  stepGlances(ctx);
  stepWatchers(ctx);

  for (const c of w.characters) {
    const live = c.activity.k === 'holding' && w.holds.some((h) => h.actor === c.id && isPocket(h));
    if (live) reaching.add(c);
    else reaching.delete(c);
  }
}
