// Per-round gates and vines (SPEC §6.6) on the test zoo, checked independently of the validator:
// a plain flood fill on the round's real walk grid.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { dist } from '../geom';
import { generateLayout, layoutGrid, validateLayout } from '../layout';
import type { Layout } from '../map';
import { components, nearestFree, type NavGrid } from '../nav';
import { TEST_ZOO } from '../zoo';

const SEEDS = Array.from({ length: 150 }, (_, i) => i * 7919 + 1);

function reachable(grid: NavGrid, from: number): Set<number> {
  const { label } = components(grid);
  const id = label[from]!;
  const out = new Set<number>();
  label.forEach((l, i) => l === id && out.add(i));
  return out;
}

const door = TEST_ZOO.enclosure.door;
const doorFront = { x: door.x, z: door.z + 1.5 };

describe('generateLayout (§6.6)', () => {
  it('is deterministic per seed and varies across seeds', () => {
    expect(generateLayout(TEST_ZOO, 42)).toEqual(generateLayout(TEST_ZOO, 42));
    const keys = new Set(
      SEEDS.slice(0, 40).map((s) => JSON.stringify(generateLayout(TEST_ZOO, s).gates)),
    );
    expect(keys.size).toBeGreaterThan(20);
  });

  it('keeps counts in range: some gates closed, some open, two vines on different obstacles', () => {
    for (const seed of SEEDS) {
      const l = generateLayout(TEST_ZOO, seed);
      const states = Object.values(l.gates);
      expect(states.length).toBeGreaterThanOrEqual(BALANCE.gatesPerRound[0]);
      expect(states.length).toBeLessThanOrEqual(BALANCE.gatesPerRound[1]);
      expect(states).toContain('open');
      expect(states).toContain('closed');
      expect(l.vines).toHaveLength(2);
      const over = l.vines.map((id) => TEST_ZOO.vineSlots.find((s) => s.id === id)!.over);
      expect(new Set(over).size).toBe(2);
    }
  });

  it('never cuts off an open area and never creates a dead end (no gate is the only way out)', () => {
    for (const seed of SEEDS) {
      const layout = generateLayout(TEST_ZOO, seed);
      const grid = layoutGrid(TEST_ZOO, layout, BALANCE.keeperRadius);
      const start = nearestFree(grid, doorFront);
      const all = reachable(grid, start);
      // Every walkable cell (bar slivers) is reachable on foot from the door.
      const { label, sizes } = components(grid);
      label.forEach((l, i) => {
        if (l >= 0 && sizes[l]! >= 12)
          expect(all.has(i), `seed ${seed}: cell ${i} cut off`).toBe(true);
      });
      // Shut any single open gate: everything stays reachable, so no area hangs on one gate.
      for (const [id, state] of Object.entries(layout.gates)) {
        if (state !== 'open') continue;
        const shut: Layout = { ...layout, gates: { ...layout.gates, [id]: 'closed' } };
        const g2 = layoutGrid(TEST_ZOO, shut, BALANCE.keeperRadius);
        const without = reachable(g2, nearestFree(g2, doorFront));
        const lost = [...all].filter((i) => g2.free[i] && !without.has(i)).length;
        expect(lost, `seed ${seed}: shutting ${id} strands ${lost} cells`).toBe(0);
      }
    }
    // 150 seeds × a flood fill per open gate: several seconds, over the 5 s default.
  }, 30_000);

  it('never blocks the enclosure door', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const layout = generateLayout(TEST_ZOO, seed);
      const grid = layoutGrid(TEST_ZOO, layout, BALANCE.keeperRadius);
      // The doorway itself and the ground in front of it are walkable and connected.
      const inside = nearestFree(grid, { x: door.x, z: door.z - 1.5 }, 0);
      const outside = nearestFree(grid, doorFront, 0);
      expect(inside).toBeGreaterThanOrEqual(0);
      expect(outside).toBeGreaterThanOrEqual(0);
      expect(reachable(grid, outside).has(inside)).toBe(true);
      for (const id of Object.keys(layout.gates)) {
        expect(dist(TEST_ZOO.gateSlots.find((s) => s.id === id)!.center, door)).toBeGreaterThan(4);
      }
    }
  });

  it('the validator rejects a layout that strands a wing behind one gate', () => {
    const gates: Layout['gates'] = {
      'north-w': 'open',
      'north-e': 'open',
      'sw-top-1': 'open',
      'sw-top-2': 'closed',
      'sw-side-1': 'closed',
      'se-top-1': 'open',
      'se-side-1': 'open',
    };
    const v = validateLayout(TEST_ZOO, {
      seed: 0,
      gates,
      vines: ['pond-ns', 'enclosure-w'],
      attempts: 0,
    });
    expect(v.ok).toBe(false);
    expect(v.problems.join()).toMatch(/dead end/);
  });
});

describe('sim module boundary (SPEC §5)', () => {
  it('imports no renderer, DOM or network code', () => {
    const dir = join(import.meta.dirname, '..');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/from ['"](three|@pcg\/net-client)/);
      expect(src, f).not.toMatch(
        /\b(document\.|window\.|requestAnimationFrame\(|Math\.random|Date\.now|performance\.now)/,
      );
    }
  });
});
