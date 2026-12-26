// Phone router integration (SPEC §6.4, §6.9, §6.17, §12.5; BUILD_PLAN TF12-fix-2): the context carries
// the real Toss coin cooldown in wall ms (÷ timeScale) and isn't re-sent every step while it runs; a
// lucky sale or pickpocket reads "Lucky! +N"; the dialog's Buy… rows carry each item's weight.
// TF12-fix-3: a coin Pick up (`pickedUp`) toasts "+N" to the picking phone only (SPEC §6.9, §6.11).
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../content';
import { isHostMsg, type HostMsg } from '../../../shared/messages';
import { createSim } from '../../sim/world';
import { STEP_MS } from '../../sim/types';
import { createPhoneRouter } from '../phone';
import type { ContextProvider } from '../types';

function setup(timeScale = 1, providers: ContextProvider[] = []) {
  const sim = createSim({
    seed: 3,
    round: 1,
    players: [{ id: 'p1', side: { kind: 'player', id: 'p1' } }],
    openStalls: CONTENT.layout.stalls.map((s) => s.id),
    guards: 0,
  });
  sim.step();
  sim.world.phase = 'play';
  const sent: HostMsg[] = [];
  const to: string[] = [];
  const char = sim.world.characters[0]!;
  const r = createPhoneRouter({
    content: CONTENT,
    world: () => sim.world,
    ledger: () => null,
    character: () => char,
    send: (msg, player) => {
      sent.push(msg);
      to.push(player);
    },
    timeScale: () => timeScale,
    providers,
    onReleased: () => {},
  });
  const of = <T extends HostMsg['t']>(t: T) =>
    sent.filter((m): m is Extract<HostMsg, { t: T }> => m.t === t);
  return { sim, char, r, sent, to, of };
}

describe('phone router (TF12-fix-2)', () => {
  it('sends the toss cooldown in wall ms and resends only when the ready tick changes', () => {
    const { sim, char, r, of } = setup(2);
    char.tossReadyAt = sim.world.tick + 480; // 8 s of sim time
    r.flush(0);
    const first = of('context');
    expect(first).toHaveLength(1);
    expect(first[0]!.tossReadyInMs).toBe(Math.round((480 * STEP_MS) / 2));
    expect(isHostMsg(first[0])).toBe(true);
    // The cooldown runs down: no resend per step.
    sim.world.tick += 10;
    r.flush(10);
    expect(of('context')).toHaveLength(1);
    // A new toss moves the ready tick: resent.
    char.tossReadyAt = sim.world.tick + 480;
    r.flush(20);
    expect(of('context')).toHaveLength(2);
    // Past the ready tick: 0.
    sim.world.tick += 1000;
    r.resync('p1', 30);
    expect(of('context').at(-1)!.tossReadyInMs).toBe(0);
  });

  it('a watched main button is sent greyed, once per change (TF0-fix-5, SPEC §6.17)', () => {
    let watched = false;
    const { r, of } = setup(1, [
      { action: 'pickpocket', available: () => false, watched: () => watched },
    ]);
    r.flush(0);
    expect(of('context').at(-1)).toMatchObject({ main: null });
    expect(of('context').at(-1)).not.toHaveProperty('watched');
    watched = true;
    r.flush(10);
    r.flush(20);
    expect(of('context')).toHaveLength(2);
    expect(of('context').at(-1)).toMatchObject({ main: 'pickpocket', watched: true });
    expect(isHostMsg(of('context').at(-1))).toBe(true);
    watched = false;
    r.flush(30);
    expect(of('context').at(-1)).toMatchObject({ main: null });
    expect(of('context').at(-1)).not.toHaveProperty('watched');
  });

  it('a lucky sale or pickpocket toast reads "Lucky! +N"; a plain one "+N"', () => {
    const { r, of } = setup();
    r.event({ ch: 'phone', player: 'p1', e: 'sold', item: 'honey-jar', price: 11, lucky: true }, 0);
    r.event({ ch: 'phone', player: 'p1', e: 'sold', item: 'honey-jar', price: 9, lucky: false }, 0);
    r.event({ ch: 'phone', player: 'p1', e: 'pickpocketed', amount: 18, lucky: true }, 0);
    expect(of('toast').map((t) => [t.kind, t.text])).toEqual([
      ['lucky', 'Lucky! +11'],
      ['gain', '+9'],
      ['lucky', 'Lucky! +18'],
    ]);
  });

  it('a coin Pick up toasts "+N" to the picking phone only (TF12-fix-3)', () => {
    const { r, sent, to, of } = setup();
    r.event({ ch: 'phone', player: 'p1', e: 'pickedUp', coin: 4, amount: 1 }, 0);
    expect(of('toast').map((t) => [t.kind, t.text, t.amount])).toEqual([['gain', '+1', 1]]);
    expect(isHostMsg(of('toast')[0])).toBe(true);
    expect(sent).toHaveLength(1);
    expect(to).toEqual(['p1']);
  });

  it("the dialog's Buy… rows carry the item's weight", () => {
    const { sim, r, of } = setup();
    const stall = sim.world.stalls.find((s) => s.slots.some((x) => x.item !== null))!;
    r.event({ ch: 'phone', player: 'p1', e: 'dialog', open: true, stall: stall.id }, 0);
    const d = of('dialog')[0]!;
    expect(d.buy.length).toBeGreaterThan(0);
    for (const row of d.buy)
      expect(row.weight).toBe(CONTENT.items.find((i) => i.id === row.item)!.weight);
    expect(isHostMsg(d)).toBe(true);
  });
});
