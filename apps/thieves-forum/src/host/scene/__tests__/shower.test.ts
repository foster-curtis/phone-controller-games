// The coin shower of a catch (SPEC §6.11, §6.13; TF9-fix-2): the TV shows the same effects whatever the
// pot, 0 included, so the room can't tell how full the bag was. Phaser is stubbed.
import { describe, expect, it, vi } from 'vitest';
import type { TvEvent, WorldView } from '../../sim/snapshot';
import { MarketScene } from '../market';

vi.mock('phaser', () => ({ Scene: class {} }));
// The scene picks its atlas from the page's URL when it is built.
vi.stubGlobal('location', { search: '?atlas=1' });

/** Every effect call the scene makes for a catch of character 1 by guard 2 with this pot. */
function effectsOf(coins: number): unknown[][] {
  const calls: unknown[][] = [];
  const scene = new MarketScene({ frame: () => null });
  Object.assign(scene, {
    world: {
      fx: {
        spawn: (...a: unknown[]) => void calls.push(['spawn', ...a]),
        coinArc: (...a: unknown[]) => void calls.push(['coinArc', ...a]),
      },
    },
  });
  const inside = scene as unknown as {
    feet: Map<number, { x: number; y: number }>;
    others: Map<number, { x: number; y: number }>;
    onEvent(e: TvEvent, view: WorldView): void;
  };
  inside.feet.set(1, { x: 400, y: 500 });
  inside.others.set(2, { x: 440, y: 500 });
  inside.onEvent({ ch: 'tv', e: 'caught', thief: 1, to: 2, coins }, {} as WorldView);
  return calls;
}

describe('coin shower of a catch', () => {
  it('looks the same for an empty pot as for a full one', () => {
    const full = effectsOf(25);
    expect(full.map((c) => c[0])).toEqual(['spawn', 'coinArc']);
    expect(effectsOf(0)).toEqual(full);
  });
});
