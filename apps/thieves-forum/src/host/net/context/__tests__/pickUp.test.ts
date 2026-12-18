// PICK UP wiring (SPEC §6.9, §6.17; BUILD_PLAN TF13-fix-1, D9): the main button reads PICK UP within
// `coins.pickUpReach` of a lying coin, first in priority (PICK UP > SELL > PICKPOCKET), and the tap
// queues the sim's `pickUp` command.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import { rig } from '../../../sim/merchants/__tests__/fixtures';
import type { Coin, SimCommand } from '../../../sim/types';
import pickUpHandler from '../../handlers/pickUp';
import { dispatchPhone, loadContextProviders, loadHandlers, mainAction } from '../../registry';
import type { ContextProvider, HandlerCtx } from '../../types';
import pickUp from '../pickUp';

const b = CONTENT.balance;

function setup() {
  const r = rig(1);
  const me = r.player(1);
  me.x = 10;
  me.y = 17;
  const coin: Coin = {
    id: 999,
    by: me.id,
    from: { x: 11, y: 17 },
    to: { x: 11, y: 17 },
    thrownAt: 0,
    landsAt: r.sim.world.tick,
    claimedBy: null,
    source: 'toss',
    spot: null,
    rolled: [],
  };
  r.sim.world.coins.push(coin);
  return { r, me, coin };
}

describe('PICK UP context (SPEC §6.17)', () => {
  it('shows within pickUpReach of a lying coin, not farther, not while it is still flying', () => {
    const { r, me, coin } = setup();
    const input = { world: r.sim.world, character: me, content: CONTENT };
    expect(pickUp.available(input)).toBe(true);
    me.x = coin.to.x - b.coins.pickUpReach - 0.1;
    expect(pickUp.available(input)).toBe(false);
    me.x = 10;
    coin.landsAt = r.sim.world.tick + 10;
    expect(pickUp.available(input)).toBe(false);
  });

  it('is first in priority: PICK UP > SELL > PICKPOCKET', () => {
    const on = (action: ContextProvider['action']): ContextProvider => ({
      action,
      available: () => true,
    });
    const list = loadContextProviders({
      './pickpocket.ts': on('pickpocket'),
      './sell.ts': on('sell'),
      './pickUp.ts': on('pickUp'),
    });
    expect(list.map((p) => p.action)).toEqual(['pickUp', 'sell', 'pickpocket']);
    expect(mainAction(list, {} as never)).toBe('pickUp');
    expect(loadContextProviders().map((p) => p.action)).toContain('pickUp');
  });

  it('the tap queues `pickUp` for that player, only in play', () => {
    const { r } = setup();
    const commands: SimCommand[] = [];
    let playing = true;
    const ctx: HandlerCtx = {
      now: () => 0,
      character: () => r.player(1),
      world: () => r.sim.world,
      playing: () => playing,
      command: (c) => void commands.push(c),
      match() {},
      send() {},
      resync() {},
      inputs: undefined as never,
    };
    expect(loadHandlers().get('pickUp')).toBe(pickUpHandler);
    dispatchPhone(loadHandlers(), { t: 'pickUp' }, 'p1', ctx);
    expect(commands).toEqual([{ k: 'pickUp', player: 'p1' }]);
    playing = false;
    dispatchPhone(loadHandlers(), { t: 'pickUp' }, 'p1', ctx);
    expect(commands).toHaveLength(1);
  });
});
