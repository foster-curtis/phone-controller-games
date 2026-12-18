// Tip-offs (SPEC §6.13, §6.17, §12.6): `tipOpen` records the sheet (the snapshot's hit-area targets and
// the hot set at that tick) and stands the tipper still; `tipSend` pays the fee and judges at once: the
// tip lands if the tapped character was hot at the snapshot or is hot now, and a landed tip is a
// locked-in guard collect (TF9's `guards.collect`: the nearest free guard jogs to the thief, no
// escape). A miss shows nothing on the TV; NPCs always miss; a sheet expires after
// `balance.tip.snapshotTtlMs`. The tipper's ¼ cut is paid by the catch (TF9 `byGuard` → `tipPayout`),
// on the tipper's phone only. Not a step of its own: the pickpocket step applies the commands and
// expiry (BUILD_PLAN §8 [TF14]).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import { ledgerOf } from '../catches';
import { guards } from '../guards';
import { isHot } from '../holds';
import { chargeTipFee } from '../ledger';
import type { StepContext } from '../systems';
import type { Character, PlayerId, Tip, World } from '../types';
import type { TipoffApi, TipOutcome } from './types';

export type { TipoffApi, TipOutcome } from './types';

const charOf = (world: World, id: number): Character | null =>
  world.characters.find((c) => c.id === id) ?? null;

const tipperOf = (world: World, player: PlayerId): Character | null =>
  world.characters.find((c) => c.control.k !== 'npc' && c.control.playerId === player) ?? null;

/** The sheet is closed: a tipper still standing with it open walks again. */
function close(world: World, tip: Tip): void {
  const i = world.tips.indexOf(tip);
  if (i >= 0) world.tips.splice(i, 1);
  const c = tipperOf(world, tip.tipper);
  if (c?.activity.k === 'tipping') c.activity = { k: 'free' };
}

export const tipoff: TipoffApi = {
  open(ctx, player, tip, targets) {
    const w = ctx.world;
    // One sheet per phone: a new Tip guard tap replaces an older open sheet.
    for (const t of w.tips.filter((x) => x.tipper === player)) close(w, t);
    const tipper = tipperOf(w, player);
    const own = tipper?.id ?? -1;
    const list = targets.filter((t) => t.character !== own).map((t) => ({ ...t }));
    const hot = list
      .map((t) => charOf(w, t.character))
      .filter((c): c is Character => c !== null && isHot(c, w.tick))
      .map((c) => c.id)
      .sort((a, b) => a - b);
    w.tips.push({
      id: tip,
      tipper: player,
      takenAt: w.tick,
      expiresAt: w.tick + ctx.ticks(ctx.content.balance.tip.snapshotTtlMs),
      targets: list,
      hotAtSnapshot: hot,
    });
    // The joystick is off while the sheet is open: the tipper stands like an idling shopper (§6.17).
    if (tipper && tipper.activity.k === 'free') {
      tipper.activity = { k: 'tipping' };
      tipper.vx = 0;
      tipper.vy = 0;
    }
  },

  send(ctx, player, target): TipOutcome {
    const w = ctx.world;
    const tip = w.tips.find((t) => t.tipper === player);
    // Already expired (the phone was told) or never opened: no fee.
    if (!tip) return 'expired';
    close(w, tip);
    const tipper = tipperOf(w, player);
    const ledger = ledgerOf(w);
    const fee = ledger && tipper?.side ? chargeTipFee(ledger, tipper.side, ctx.content.balance) : 0;
    const character = tip.targets.find((t) => t.targetId === target)?.character;
    const landed = character !== undefined && tipoff.judge(ctx, tip, character);
    // A landed tip: the guard collects (activation, locked-in catch). A miss: nothing on the TV.
    if (landed) guards.collect(ctx, character, player);
    const result: TipOutcome = landed ? 'landed' : 'missed';
    ctx.emit({ ch: 'phone', player, e: 'tipResult', tip: tip.id, result, fee });
    ctx.emit({ ch: 'phone', player, e: 'tipPaid', tip: tip.id, fee, landed });
    if (fee > 0) ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
    return result;
  },

  cancel(ctx, player) {
    const w = ctx.world;
    for (const t of w.tips.filter((x) => x.tipper === player)) close(w, t);
  },

  judge(ctx, tip, character) {
    const c = charOf(ctx.world, character);
    // Tipping an NPC always misses (SPEC §6.13).
    if (!c || c.side === null) return false;
    return tip.hotAtSnapshot.includes(character) || isHot(c, ctx.world.tick);
  },
};

/** Applies this step's `tipOpen` / `tipSend` / `tipCancel` commands, in arrival order. */
export function applyTipCommands(ctx: StepContext): void {
  for (const cmd of ctx.commands) {
    if (cmd.k === 'tipOpen') tipoff.open(ctx, cmd.player, cmd.tip, cmd.targets);
    else if (cmd.k === 'tipSend') tipoff.send(ctx, cmd.player, cmd.target);
    else if (cmd.k === 'tipCancel') tipoff.cancel(ctx, cmd.player);
  }
}

/** Sheets past their TTL close with `tipResult expired` and no fee (a forgotten sheet can't land). */
export function expireTips(ctx: StepContext): void {
  const w = ctx.world;
  for (const t of w.tips.filter((x) => w.tick >= x.expiresAt)) {
    close(w, t);
    ctx.emit({
      ch: 'phone',
      player: t.tipper,
      e: 'tipResult',
      tip: t.id,
      result: 'expired',
      fee: 0,
    });
  }
}
