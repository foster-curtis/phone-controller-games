// The warning before he turns (SPEC §6.6, §11 #51; TF8-fix-7): before a merchant's own move lets him see
// a customer at his counter he didn't see, he gives the glance's wind-up for `merchants.windupMs`, aimed
// at the middle of his counter's front whoever is there (never at a character, §6.11), and turns with no
// look. The running warning is `MerchantDesk.turn`; `sight.ts` leaves out the customers it names. What
// is kept here per merchant is bookkeeping between steps, like the glance modes.
import type { Vec2 } from '../../../content/types';
import type { StepContext } from '../systems';
import type { Character, EntityId, Merchant, Tick } from '../types';
import { inSight } from './sight';

/** Would he see this customer once he has turned? */
export type WouldSee = (c: Character) => boolean;

interface Turning {
  /** Customers who arrived this step: no warning for them, they can't have a grab running. */
  arrived: readonly EntityId[];
  /** The last warning's customers, until he is settled at his counter: the walk there needs no other. */
  covered: Set<EntityId>;
  /** A warning (or the glance it waited for) ended this step: he turns now. */
  just: boolean;
  /** Where he stood at the end of his last step. */
  x?: number;
  y?: number;
  /** Where a glance aimed at nobody points: the middle of his counter's front. */
  aim?: Vec2;
}

const TURNING = new WeakMap<Merchant, Turning>();

export function turning(m: Merchant): Turning {
  let t = TURNING.get(m);
  if (!t) TURNING.set(m, (t = { arrived: [], covered: new Set(), just: false }));
  return t;
}

/** The middle of his counter's front: where a turn warning and a glance back at his stall point. */
export function stallAim(ctx: StepContext, m: Merchant): Vec2 {
  const d = ctx.content.layout.stalls[m.stall]!;
  return { x: (d.customer.x0 + d.customer.x1) / 2, y: d.counterY };
}

export const windupTicks = (ctx: StepContext): Tick =>
  ctx.ticks(ctx.content.balance.merchants.windupMs);

/** His wind-up now is a turn warning (not a glance a due turn is waiting for). */
export function isWarning(m: Merchant): boolean {
  const g = m.glance;
  return !!g && g.stage === 'windup' && g.at === null && m.desk?.turn?.until === g.until;
}

/** Customers at his counter he doesn't see now and `would` after the turn, but for this step's arrivals. */
export function unseenOf(ctx: StepContext, m: Merchant, would: WouldSee): EntityId[] {
  const arc = ctx.content.balance.merchants.frontArcDeg;
  const { arrived } = turning(m);
  return (m.desk?.queue ?? []).filter((id) => {
    const c = ctx.world.characters.find((x) => x.id === id);
    return c !== undefined && !arrived.includes(id) && !inSight(m, c, arc) && would(c);
  });
}

/**
 * Starts the warning for `unseen`. During a glance there is no second tell: the turn waits for the look
 * to end instead (its look ends every grab and blocks new ones).
 */
export function startTurn(ctx: StepContext, m: Merchant, unseen: EntityId[]): void {
  const g = m.glance;
  if (g) {
    const look = g.stage === 'windup' ? ctx.ticks(ctx.content.balance.merchants.lookMs) : 0;
    m.desk!.turn = { until: g.until + look, unseen };
    return;
  }
  const until = ctx.world.tick + windupTicks(ctx);
  const toward = stallAim(ctx, m);
  m.desk!.turn = { until, unseen };
  m.glance = { stage: 'windup', at: null, until };
  turning(m).aim = toward;
  ctx.emit({ ch: 'tv', e: 'glanceWindup', by: m.id, toward: { ...toward } });
}

/** Ends a warning that has run out: this step he turns, and his sight applies again. */
export function endTurn(ctx: StepContext, m: Merchant): void {
  const turn = m.desk?.turn;
  if (!turn || ctx.world.tick < turn.until) return;
  if (isWarning(m)) {
    m.glance = null;
    // His glance timer stood still meanwhile; a glance due now comes a step later, as its own wind-up.
    m.nextGlanceAt = Math.max(m.nextGlanceAt + windupTicks(ctx), ctx.world.tick + 1);
  }
  m.desk!.turn = null;
  if (m.shouting !== null) return; // the shout's: it covers no later turn
  const t = turning(m);
  t.just = true;
  t.covered = new Set(m.desk!.queue);
}

/**
 * May he turn now, at the end (`end`) of what he is doing? The last `windupMs` before it are the warning
 * when the turn would show him someone new, so a known end isn't delayed; one that is already due, or
 * comes sooner, waits the warning out. Starts it when it is time.
 */
export function due(ctx: StepContext, m: Merchant, end: Tick, would: WouldSee): boolean {
  if (turning(m).just) return true;
  if (ctx.world.tick < end - windupTicks(ctx)) return false;
  const unseen = unseenOf(ctx, m, would);
  if (unseen.length === 0) return ctx.world.tick >= end;
  startTurn(ctx, m, unseen);
  return false;
}
