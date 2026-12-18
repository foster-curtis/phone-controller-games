// Tip-off rules (SPEC §6.13, §6.17, §12.6): the sheet records the hot set at the snapshot tick, a send
// pays the fee and lands if the target was hot at the snapshot or at send time, a landed tip is a
// locked-in guard collect that walks to the thief (never toward the tipper) and pays the tipper ¼ of
// the pot on their phone only; a miss costs the fee and shows nothing on the TV; NPCs always miss; the
// sheet expires after the balance TTL.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import { dist } from '../../geometry';
import { spawnPatrolGuard } from '../../guards';
import { harness, phoneOf, tvOf, UPPER_Y } from '../../pickpocket/__tests__/fixtures';
import type { SimCommand } from '../../types';

const b = CONTENT.balance;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const THIEF = 'p1';
const TIPPER = 'p2';

/** Thief (id 1), tipper (id 2) and one NPC; one patrolling guard. */
function scene() {
  const h = harness(2);
  const thief = h.char(1);
  const tipper = h.char(2);
  const npc = h.npcAt(26, UPPER_Y);
  Object.assign(thief, { x: 16, y: UPPER_Y });
  Object.assign(tipper, { x: 30, y: UPPER_Y });
  const g = spawnPatrolGuard(h.ctx(), 0);
  Object.assign(g, { x: 8, y: UPPER_Y, facing: 0 });
  const targets = [
    { targetId: 7, character: thief.id },
    { targetId: 3, character: npc.id },
  ];
  const open: SimCommand = { k: 'tipOpen', player: TIPPER, tip: 101, targets };
  const send = (target: number): SimCommand => ({ k: 'tipSend', player: TIPPER, target });
  return { h, thief, tipper, npc, g, open, send };
}

describe('tip-offs (SPEC §6.13)', () => {
  it('the sheet records the hot set and stands the tipper still', () => {
    const { h, thief, tipper, open } = scene();
    thief.hotUntil = h.sim.world.tick + 100;
    h.tick(1, new Map(), [open]);
    const tip = h.sim.world.tips[0]!;
    expect(tip.hotAtSnapshot).toEqual([thief.id]);
    expect(tip.expiresAt - tip.takenAt).toBe(ticks(b.tip.snapshotTtlMs));
    expect(tipper.activity.k).toBe('tipping');
  });

  it('hot at the snapshot but not at send time still lands', () => {
    const { h, thief, g, open, send } = scene();
    thief.hotUntil = h.sim.world.tick + 10;
    h.tick(1, new Map(), [open]);
    h.tick(60);
    expect(thief.hotUntil).toBeLessThan(h.sim.world.tick);
    const ev = h.tick(1, new Map(), [send(7)]);
    expect(phoneOf(ev, TIPPER).find((e) => e.e === 'tipResult')).toMatchObject({
      result: 'landed',
      fee: b.tip.fee,
    });
    expect(g.mode).toMatchObject({ k: 'collect', thief: thief.id, tipper: TIPPER });
    expect(h.sim.world.activations).toBe(1);
  });

  it('cold at the snapshot but hot at send time lands', () => {
    const { h, thief, g, open, send } = scene();
    h.tick(1, new Map(), [open]);
    thief.hotUntil = h.sim.world.tick + 100;
    h.tick(1, new Map(), [send(7)]);
    expect(g.mode.k).toBe('collect');
  });

  it('cold at both misses: the fee is lost and nothing happens on the TV', () => {
    const { h, g, open, send } = scene();
    h.tick(1, new Map(), [open]);
    const purse = h.ledger.account({ kind: 'player', id: TIPPER })!.purse;
    const ev = h.tick(1, new Map(), [send(7)]);
    expect(phoneOf(ev, TIPPER).find((e) => e.e === 'tipResult')).toMatchObject({
      result: 'missed',
      fee: b.tip.fee,
    });
    expect(phoneOf(ev, TIPPER).find((e) => e.e === 'tipPaid')).toMatchObject({
      fee: b.tip.fee,
      landed: false,
    });
    expect(h.ledger.account({ kind: 'player', id: TIPPER })!.purse).toBe(purse - b.tip.fee);
    expect(tvOf(ev)).toEqual([]);
    expect(g.mode.k).toBe('patrol');
    expect(h.sim.world.activations).toBe(0);
  });

  it('tipping an NPC always misses, even one "hot"', () => {
    const { h, npc, g, open, send } = scene();
    npc.hotUntil = h.sim.world.tick + 1000;
    h.tick(1, new Map(), [open]);
    const ev = h.tick(1, new Map(), [send(3)]);
    expect(phoneOf(ev, TIPPER).find((e) => e.e === 'tipResult')).toMatchObject({
      result: 'missed',
    });
    expect(g.mode.k).toBe('patrol');
  });

  it('a landed tip: the guard jogs to the thief (never toward the tipper), catches, ¼ on the phone', () => {
    const { h, thief, tipper, g, open, send } = scene();
    // The tipper stands behind the guard: walking to the thief takes him away from the tipper.
    Object.assign(tipper, { x: 3, y: UPPER_Y });
    h.ledger.open({ kind: 'player', id: THIEF }, 80);
    thief.hotUntil = h.sim.world.tick + 100;
    h.tick(1, new Map(), [open]);
    h.tick(1, new Map(), [send(7)]);
    let toTipper = dist(g.x, g.y, tipper.x, tipper.y);
    let toThief = dist(g.x, g.y, thief.x, thief.y);
    const all = [];
    for (let i = 0; i < 600 && thief.activity.k !== 'caught'; i++) {
      all.push(...h.tick(1));
      const dTipper = dist(g.x, g.y, tipper.x, tipper.y);
      const dThief = dist(g.x, g.y, thief.x, thief.y);
      if (dThief > 0.5) expect(dThief).toBeLessThanOrEqual(toThief + 1e-9);
      expect(dTipper).toBeGreaterThanOrEqual(toTipper - 1e-9);
      toTipper = dTipper;
      toThief = dThief;
    }
    expect(thief.activity.k).toBe('caught');
    expect(
      h.sim.world.guards.every((x) => !('thief' in x.mode) || x.mode.thief !== tipper.id),
    ).toBe(true);
    const pot = Math.floor(80 * b.catch.potShare);
    const cut = Math.floor(pot * b.tip.share);
    expect(phoneOf(all, TIPPER).find((e) => e.e === 'tipPayout')).toMatchObject({ amount: cut });
    // The TV shows the catch (pot flies to the guard), and nothing names the tipper or the payout.
    const tv = tvOf(all);
    expect(tv.filter((e) => e.e === 'caught')).toEqual([
      { ch: 'tv', e: 'caught', thief: thief.id, to: g.id, coins: pot },
    ]);
    expect(JSON.stringify(tv)).not.toContain(TIPPER);
    expect(tv.some((e) => Object.values(e).includes(tipper.id))).toBe(false);
  });

  it('the sheet expires after the TTL: no fee, the tipper walks again', () => {
    const { h, tipper, open, send } = scene();
    h.tick(1, new Map(), [open]);
    const ev = h.tick(ticks(b.tip.snapshotTtlMs) + 1);
    expect(phoneOf(ev, TIPPER).find((e) => e.e === 'tipResult')).toMatchObject({
      result: 'expired',
      fee: 0,
    });
    expect(h.sim.world.tips).toEqual([]);
    expect(tipper.activity.k).toBe('free');
    // A send after expiry pays nothing.
    const purse = h.ledger.account({ kind: 'player', id: TIPPER })!.purse;
    h.tick(1, new Map(), [send(7)]);
    expect(h.ledger.account({ kind: 'player', id: TIPPER })!.purse).toBe(purse);
  });

  it('cancel closes the sheet without a fee', () => {
    const { h, tipper, open } = scene();
    h.tick(1, new Map(), [open]);
    const ev = h.tick(1, new Map(), [{ k: 'tipCancel', player: TIPPER }]);
    expect(h.sim.world.tips).toEqual([]);
    expect(tipper.activity.k).toBe('free');
    expect(phoneOf(ev, TIPPER)).toEqual([]);
  });

  it('the tipper is never a target of their own sheet', () => {
    const { h, tipper } = scene();
    h.tick(1, new Map(), [
      {
        k: 'tipOpen',
        player: TIPPER,
        tip: 5,
        targets: [{ targetId: 1, character: tipper.id }],
      },
    ]);
    expect(h.sim.world.tips[0]!.targets).toEqual([]);
  });
});
