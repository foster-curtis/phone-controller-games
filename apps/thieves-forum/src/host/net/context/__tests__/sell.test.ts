// SELL wiring (SPEC §6.17, §6.4, §6.9; BUILD_PLAN TF13): the main button shows SELL at the pawnbroker
// and beside a shopper who wants something you carry (else PICKPOCKET stays free), the tap sends the
// right private sheet to that phone only, and the buy / sell / toss handlers queue sim commands.
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT, item } from '../../../../content';
import type { HostMsg, PhoneMsg } from '../../../../shared/messages';
import { createLedger } from '../../../sim/ledger';
import type { Ledger, Side } from '../../../sim/ledger/types';
import { rig, type Rig } from '../../../sim/merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../../../sim/stalls';
import type { Character, SimCommand } from '../../../sim/types';
import buy from '../../handlers/buy';
import pawn from '../../handlers/pawn';
import sellHandler from '../../handlers/sell';
import toss from '../../handlers/toss';
import { dispatchPhone, loadContextProviders, loadHandlers, mainAction } from '../../registry';
import type { HandlerCtx, MessageHandler } from '../../types';
import sell, { pawnSheetFor, sellSheetFor } from '../sell';

const P1: Side = { kind: 'player', id: 'p1' };
const PAWN = 0;
const BAKERY = 1;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

function setup(players = 2): { r: Rig; l: Ledger; me: Character } {
  const r = rig(players);
  const l = createLedger();
  l.open(P1, 20);
  THEFT_HOOKS.ledger = l;
  return { r, l, me: r.player(1) };
}

function standAt(c: Character, stall: number, down = 0): void {
  const d = CONTENT.layout.stalls[stall]!.customer;
  c.x = (d.x0 + d.x1) / 2;
  c.y = d.y + down;
}

function shopper(r: Rig, i: number, beside: Character, wants: string[]): Character {
  const c = r.player(i);
  c.control = { k: 'npc' };
  c.side = null;
  c.npc.state = 'wandering';
  c.npc.wants = wants;
  c.x = beside.x + 0.8;
  c.y = beside.y;
  return c;
}

const giveItem = (l: Ledger, id: string) => {
  const d = item(id);
  l.addItem(P1, { item: d.id, value: d.value, weight: d.weight });
};

function fakeCtx(r: Rig, playing = true) {
  const sent: HostMsg[] = [];
  const commands: SimCommand[] = [];
  const ctx: HandlerCtx = {
    now: () => 0,
    character: (p) =>
      r.sim.world.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ??
      null,
    world: () => r.sim.world,
    playing: () => playing,
    command: (c) => void commands.push(c),
    match() {},
    send: (m) => void sent.push(m),
    resync() {},
    inputs: undefined as never,
  };
  return { ctx, sent, commands };
}

const run = <T extends PhoneMsg['t']>(
  h: MessageHandler<T>,
  msg: Extract<PhoneMsg, { t: T }>,
  ctx: HandlerCtx,
) => h.handle(msg, 'p1', ctx);

describe('SELL on the main button (SPEC §6.17)', () => {
  it('at the pawnbroker, beside a shopper who wants a pack item, never beside one who wants nothing of yours', () => {
    const { r, l, me } = setup();
    const at = () => ({ world: r.sim.world, character: me, content: CONTENT });
    standAt(me, BAKERY, 1.5);
    expect(sell.available(at())).toBe(false);
    const npc = shopper(r, 2, me, ['honey-jar']);
    expect(sell.available(at())).toBe(false); // nothing it wants: PICKPOCKET stays free
    giveItem(l, 'honey-jar');
    expect(sell.available(at())).toBe(true);
    npc.x += 4;
    expect(sell.available(at())).toBe(false);
    standAt(me, PAWN);
    expect(sell.available(at())).toBe(true); // at his counter, pack or not
    expect(mainAction(loadContextProviders(), at())).toBe('sell');
    me.activity = { k: 'caught', until: 1e9 };
    expect(sell.available(at())).toBe(false);
  });
});

describe('the SELL tap (`browse`)', () => {
  it("at the pawnbroker: today's offers to that phone only", () => {
    const { r, l, me } = setup();
    giveItem(l, 'honey-cake');
    giveItem(l, 'honey-cake');
    giveItem(l, 'tunic');
    standAt(me, PAWN);
    r.sim.world.pawn.rate = 0.5;
    const { ctx, sent } = fakeCtx(r);
    run(pawn, { t: 'browse' }, ctx);
    expect(sent).toHaveLength(1);
    const m = sent[0]!;
    expect(m.t).toBe('pawnSheet');
    if (m.t !== 'pawnSheet' || !m.sheet) throw new Error('no sheet');
    expect(m.sheet.offers).toEqual([
      { item: 'honey-cake', name: 'Honey cake', price: 10 },
      { item: 'tunic', name: 'Tunic', price: 6 },
    ]);
    expect(m.sheet.endsInMs).toBeGreaterThanOrEqual(0);
    expect(m.sheet.endsInMs).toBeLessThanOrEqual(CONTENT.balance.pawn.rerollMs);
  });

  it("beside a shopper: its wants and over-value offers for matching items; nothing when it isn't there", () => {
    const { r, l, me } = setup();
    giveItem(l, 'honey-jar');
    giveItem(l, 'tunic');
    standAt(me, BAKERY, 1.5);
    const { ctx, sent } = fakeCtx(r);
    run(pawn, { t: 'browse' }, ctx);
    expect(sent).toEqual([]);
    const npc = shopper(r, 2, me, ['honey-jar', 'gem-ring']);
    npc.npc.saleRate = 1.3;
    run(pawn, { t: 'browse' }, ctx);
    expect(sent).toEqual([
      {
        t: 'sellSheet',
        sheet: {
          to: npc.id,
          wants: ['honey-jar', 'gem-ring'],
          offers: [{ item: 'honey-jar', name: 'Honey jar', price: 10 }],
        },
      },
    ]);
    expect(sellSheetFor(r.sim.world, CONTENT, me, npc.id + 99, l)).toBeNull();
    expect(pawnSheetFor(r.sim.world, CONTENT, me, l)).toBeNull();
  });

  it('does nothing outside play', () => {
    const { r, me } = setup();
    standAt(me, PAWN);
    const { ctx, sent } = fakeCtx(r, false);
    run(pawn, { t: 'browse' }, ctx);
    expect(sent).toEqual([]);
  });
});

describe('buy, sell and toss handlers', () => {
  it('queue the sim commands; unknown items are dropped', () => {
    const { r } = setup();
    const { ctx, commands, sent } = fakeCtx(r);
    run(buy, { t: 'buy', item: 'honey-jar' }, ctx);
    run(buy, { t: 'buy', item: 'no-such-thing' }, ctx);
    run(sellHandler, { t: 'sell', item: 'tunic', to: 'pawn' }, ctx);
    run(sellHandler, { t: 'sell', item: 'tunic', to: 42 }, ctx);
    run(toss, { t: 'toss', x: 50, y: -100 }, ctx);
    expect(commands).toEqual([
      { k: 'buy', player: 'p1', item: 'honey-jar' },
      { k: 'sell', player: 'p1', item: 'tunic', to: 'pawn' },
      { k: 'sell', player: 'p1', item: 'tunic', to: 42 },
      { k: 'toss', player: 'p1', dir: { x: 0.5, y: -1 } },
    ]);
    // A shopper's sheet closes after its sale (what it wants changed).
    expect(sent).toEqual([{ t: 'sellSheet', sheet: null }]);
  });

  it('are registered by tag (`browse` is the pawnbroker / SELL tap)', () => {
    const handlers = loadHandlers();
    for (const t of ['browse', 'buy', 'sell', 'toss'] as const) expect(handlers.has(t)).toBe(true);
    const { r } = setup();
    const { ctx, commands } = fakeCtx(r);
    dispatchPhone(handlers, { t: 'toss', x: 0, y: 0 }, 'p1', ctx);
    expect(commands).toEqual([{ k: 'toss', player: 'p1', dir: { x: 0, y: 0 } }]);
  });
});
