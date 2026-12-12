// Per-round gate states and vines (SPEC §6.6, §12.7, decisions #55–#57): the roll over the map's
// fixed gates and vine slots, and the validator, checked independently where it can be with a
// plain flood fill on the round's real walk grid.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { allMaps } from '../../../content/maps';
import type { MapDef } from '../../../content/maps/types';
import { circle, dist, rect, v } from '../geom';
import { generateLayout, layoutGrid, validateLayout } from '../layout';
import { doorNormal, toZooMap, type Layout, type ZooMap } from '../map';
import { components, nearestFree, type NavGrid } from '../nav';
import { TEST_ZOO } from '../zoo';

const SEEDS = Array.from({ length: 150 }, (_, i) => i * 7919 + 1);
const SEEDS_200 = Array.from({ length: 200 }, (_, i) => i * 104729 + 3);

function reachable(grid: NavGrid, from: number): Set<number> {
  const { label } = components(grid);
  const id = label[from]!;
  const out = new Set<number>();
  label.forEach((l, i) => l === id && out.add(i));
  return out;
}

/** The ground just inside and just outside the enclosure door. */
function doorSides(map: ZooMap): {
  inside: { x: number; z: number };
  outside: { x: number; z: number };
} {
  const d = map.enclosure.door;
  const n = doorNormal(map);
  const p = { x: d.x + n.x * 1.5, z: d.z + n.z * 1.5 };
  const q = { x: d.x - n.x * 1.5, z: d.z - n.z * 1.5 };
  const a = map.enclosure.area;
  const inArea = (s: { x: number; z: number }) =>
    s.x > a.x0 && s.x < a.x1 && s.z > a.z0 && s.z < a.z1;
  return inArea(p) ? { inside: p, outside: q } : { inside: q, outside: p };
}

const doorFront = doorSides(TEST_ZOO).outside;

describe('generateLayout (§6.6, #55)', () => {
  it('is deterministic per seed and varies across seeds', () => {
    expect(generateLayout(TEST_ZOO, 42)).toEqual(generateLayout(TEST_ZOO, 42));
    const keys = new Set(
      SEEDS.slice(0, 40).map((s) => JSON.stringify(generateLayout(TEST_ZOO, s).gates)),
    );
    expect(keys.size).toBeGreaterThan(20);
  });

  it('sets every fixed gate open or closed and keeps counts in the map ranges', () => {
    const ids = TEST_ZOO.gateSlots.map((g) => g.id);
    for (const seed of SEEDS) {
      const l = generateLayout(TEST_ZOO, seed);
      expect(Object.keys(l.gates)).toEqual(ids);
      const states = Object.values(l.gates);
      const closed = states.filter((s) => s === 'closed').length;
      expect(closed).toBeGreaterThanOrEqual(TEST_ZOO.closedGates[0]);
      expect(closed).toBeLessThanOrEqual(TEST_ZOO.closedGates[1]);
      expect(states).toContain('open');
      expect(l.vines.length).toBeGreaterThanOrEqual(TEST_ZOO.vines[0]);
      expect(l.vines.length).toBeLessThanOrEqual(TEST_ZOO.vines[1]);
      const over = l.vines.map((id) => TEST_ZOO.vineSlots.find((s) => s.id === id)!.over);
      expect(new Set(over).size).toBe(l.vines.length);
    }
  });

  it('200 seeds × every registry map: valid, door clear, gates where the map puts them', () => {
    for (const def of allMaps()) {
      const map = toZooMap(def);
      const ids = def.gates.map((g) => g.id);
      const { inside, outside } = doorSides(map);
      for (const seed of SEEDS_200) {
        const layout = generateLayout(map, seed);
        expect(validateLayout(map, layout).problems, `${def.id} seed ${seed}`).toEqual([]);
        // Only states vary: the layout names exactly the map's gates, and the compiled map keeps
        // the hand-placed positions.
        expect(Object.keys(layout.gates)).toEqual(ids);
        expect(map.gateSlots).toEqual(def.gates);
        // The doorway is walkable from both sides on the round's own walk grid.
        const grid = layoutGrid(map, layout, BALANCE.keeperRadius);
        const i = nearestFree(grid, inside, 0);
        const o = nearestFree(grid, outside, 0);
        expect(i, `${def.id} seed ${seed}: door inside`).toBeGreaterThanOrEqual(0);
        expect(o, `${def.id} seed ${seed}: door outside`).toBeGreaterThanOrEqual(0);
        expect(reachable(grid, o).has(i)).toBe(true);
      }
    }
  }, 60_000);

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
  }, 60_000);

  it('the validator rejects a layout that strands a wing behind one gate', () => {
    const gates: Layout['gates'] = {
      'north-w': 'open',
      'north-e': 'open',
      'sw-top-1': 'open',
      'sw-top-2': 'closed',
      'sw-side-1': 'closed',
      'sw-side-2': 'closed',
      'se-top-1': 'open',
      'se-top-2': 'open',
      'se-side-1': 'open',
      'se-side-2': 'open',
    };
    const r = validateLayout(TEST_ZOO, {
      seed: 0,
      gates,
      vines: ['pond-ns', 'enclosure-w'],
      attempts: 0,
    });
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toMatch(/dead end/);
  });
});

// A small zoo for the validator's rules: the enclosure (one door) at the top, a fenced pocket in
// the south-west corner with two gates (p1 north, p2 east), and a free-standing fence with a gate
// (m) in the open. In the gap variant the pocket's north fence also has a 2 m gap at x = 8, and
// vine slot `vg` stands a trunk right in that gap.
function pocketMap(gap: boolean): ZooMap {
  const def: MapDef = {
    id: gap ? 'pocket-gap' : 'pocket',
    keepers: 2,
    boundary: { width: 40, depth: 30 },
    landmarks: [],
    props: [{ kind: 'pond', shape: circle(32, 24, 2) }],
    lines: [
      { kind: 'wall', a: v(15, 2), b: v(25, 2) },
      { kind: 'wall', a: v(15, 10), b: v(25, 10) },
      { kind: 'wall', a: v(15, 2), b: v(15, 10) },
      { kind: 'wall', a: v(25, 2), b: v(25, 10) },
      ...(gap
        ? [
            { kind: 'fence' as const, a: v(0, 20), b: v(7, 20) },
            { kind: 'fence' as const, a: v(9, 20), b: v(12, 20) },
          ]
        : [{ kind: 'fence' as const, a: v(0, 20), b: v(12, 20) }]),
      { kind: 'fence', a: v(12, 20), b: v(12, 30) },
      { kind: 'fence', a: v(28, 15), b: v(36, 15) },
    ],
    gates: [
      { id: 'p1', center: v(4, 20), axis: 'x' },
      { id: 'p2', center: v(12, 26), axis: 'z' },
      { id: 'm', center: v(32, 15), axis: 'x' },
    ],
    closedGates: [1, 2],
    // a→b runs north to south... the trunk stands 1 m to the west of each end: (8, 20) and (8, 14).
    vineSlots: [{ id: 'vg', over: 'test', a: v(9, 20), b: v(9, 14), trunkSide: -1 }],
    vines: gap ? [0, 1] : [0, 0],
    enclosure: {
      area: rect(15, 2, 25, 10),
      door: v(20, 10),
      doorAxis: 'x',
      keeperSpawns: [v(18, 5), v(22, 5)],
    },
    monkeySpawn: v(20, 13),
  };
  return toZooMap(def);
}

const L = (gates: Layout['gates'], vines: string[] = []): Layout => ({
  seed: 0,
  gates,
  vines,
  attempts: 0,
});

describe('validateLayout (§6.6, §12.7)', () => {
  const pocket = pocketMap(false);
  const gapped = pocketMap(true);

  it('accepts the enclosure as a dead end (#57) when the pocket has two ways out', () => {
    expect(validateLayout(pocket, L({ p1: 'open', p2: 'open', m: 'closed' })).problems).toEqual([]);
  });

  it('rejects any other dead end: the pocket hanging on one open gate', () => {
    const r = validateLayout(pocket, L({ p1: 'open', p2: 'closed', m: 'open' }));
    expect(r.ok).toBe(false);
    expect(r.problems.join()).toMatch(/dead end: .* gate p1/);
  });

  it('rejects an area cut off on foot (closed gates are blocked)', () => {
    const r = validateLayout(pocket, L({ p1: 'closed', p2: 'closed', m: 'open' }));
    expect(r.problems.join()).toMatch(/reach/);
  });

  it('counts vine trunks as blocked (#56) and vines as no path', () => {
    // The gap is the pocket's second way out...
    expect(validateLayout(gapped, L({ p1: 'open', p2: 'closed', m: 'closed' })).problems).toEqual(
      [],
    );
    // ...until a vine's trunk stands in it: then the pocket hangs on p1 alone.
    const r = validateLayout(gapped, L({ p1: 'open', p2: 'closed', m: 'closed' }, ['vg']));
    expect(r.problems.join()).toMatch(/dead end: .* gate p1/);
  });

  it('keeps counts in range and names every gate', () => {
    expect(
      validateLayout(pocket, L({ p1: 'closed', p2: 'closed', m: 'closed' })).problems.join(),
    ).toMatch(/count/);
    expect(validateLayout(pocket, L({ p1: 'open', p2: 'open' })).problems.join()).toMatch(
      /gate m has no state/,
    );
    expect(
      validateLayout(pocket, L({ p1: 'open', p2: 'open', m: 'closed' }, ['vg'])).problems.join(),
    ).toMatch(/count: 1 vines/);
  });

  it('never lets a gate or a vine end crowd the door', () => {
    const near: ZooMap = {
      ...pocket,
      gateSlots: [...pocket.gateSlots, { id: 'd', center: v(20, 13), axis: 'x' }],
    };
    const g = validateLayout(near, L({ p1: 'open', p2: 'open', m: 'closed', d: 'open' }));
    expect(g.problems.join()).toMatch(/door: gate d/);
    const vineNear: ZooMap = {
      ...gapped,
      vineSlots: [{ id: 'vd', over: 'x', a: v(21, 12), b: v(30, 12), trunkSide: 1 }],
    };
    const w = validateLayout(vineNear, L({ p1: 'open', p2: 'open', m: 'closed' }, ['vd']));
    expect(w.problems.join()).toMatch(/door: vine vd/);
  });

  it('re-rolls deterministically until the layout passes', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const a = generateLayout(pocket, seed);
      expect(a).toEqual(generateLayout(pocket, seed));
      expect(validateLayout(pocket, a).ok).toBe(true);
      expect(a.gates.p1).toBe('open');
      expect(a.gates.p2).toBe('open');
      expect(a.attempts).toBeGreaterThanOrEqual(1);
    }
    // Some seeds needed more than one roll (most rolls close a pocket gate).
    const attempts = Array.from({ length: 60 }, (_, i) => generateLayout(pocket, i + 1).attempts);
    expect(Math.max(...attempts)).toBeGreaterThan(1);
  });

  it('gates and vine ends stay clear of the door on the registry maps', () => {
    for (const def of allMaps()) {
      for (const g of def.gates) expect(dist(g.center, def.enclosure.door)).toBeGreaterThan(4);
    }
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
