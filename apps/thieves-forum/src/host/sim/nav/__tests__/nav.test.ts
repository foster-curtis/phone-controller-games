// Navigation and line of sight from the layout (SPEC §6.3, §12.3).
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import { clearPath, findPath, findRoute, lineOfSight, navGraph } from '..';
import { pushOutOfRect, rectDist } from '../../geometry';
import type { Vec2 } from '../../../../content/types';

// Some 1700 places to and from each goal take seconds on a loaded machine; nothing here is timed.
vi.setConfig({ testTimeout: 30_000 });

const layout = CONTENT.layout;
const g = navGraph(layout, CONTENT.balance.movement.bodyRadius);

describe('line of sight (SPEC §6.3)', () => {
  it('stalls block it; the lanes and alleys do not', () => {
    expect(lineOfSight(layout, { x: 5, y: 15 }, { x: 35, y: 15 })).toBe(true);
    // Upper lane to lower lane through a middle-row stall.
    expect(lineOfSight(layout, { x: 12, y: 15 }, { x: 12, y: 31 })).toBe(false);
    // Straight down alley A.
    const ax = layout.alleys[0]!.rect.x + layout.alleys[0]!.rect.w / 2;
    expect(lineOfSight(layout, { x: ax, y: 15 }, { x: ax, y: 31 })).toBe(true);
  });

  it('the closed gate blocks; an open one does not', () => {
    const r = layout.gate.rect;
    // Down the gated aisle from off the top into the upper lane.
    const a = { x: r.x + r.w / 2, y: r.y - 1 };
    const b = { x: r.x + r.w / 2, y: r.y + r.h + 1 };
    expect(lineOfSight(layout, a, b)).toBe(false);
    expect(lineOfSight(layout, a, b, true)).toBe(true);
  });
});

describe('waypoint graph', () => {
  it('every node is reachable from every other', () => {
    const seen = new Set([0]);
    const stack = [0];
    while (stack.length)
      for (const e of g.edges[stack.pop()!]!)
        if (!seen.has(e.to)) {
          seen.add(e.to);
          stack.push(e.to);
        }
    expect(seen.size).toBe(g.nodes.length);
  });

  it('a cross-lane path goes through an alley or passage, every leg clear', () => {
    const from = { x: 12, y: 15 };
    const to = { x: 12, y: 31 };
    const path = findPath(g, from, to);
    expect(path.length).toBeGreaterThan(1);
    expect(path[path.length - 1]).toEqual(to);
    let p = from;
    for (const q of path) {
      expect(clearPath(g, p, q)).toBe(true);
      p = q;
    }
  });

  it('a clear straight line is one waypoint', () => {
    expect(findPath(g, { x: 3, y: 30 }, { x: 30, y: 33 })).toEqual([{ x: 30, y: 33 }]);
  });
});

describe('a route from and to anywhere a body can be (TF2-fix-5)', () => {
  const R = CONTENT.balance.movement.bodyRadius;
  /** Walks a body's circle along the path; the deepest it goes into a blocker, tiles. */
  const depth = (from: Vec2, path: readonly Vec2[]) => {
    let worst = 0;
    let p = from;
    for (const q of path) {
      const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 0.1));
      for (let i = 0; i <= n; i++) {
        const x = p.x + ((q.x - p.x) * i) / n;
        const y = p.y + ((q.y - p.y) * i) / n;
        for (const r of layout.blockers) worst = Math.max(worst, R - rectDist(x, y, r));
      }
      p = q;
    }
    return worst;
  };
  const { x0, y0, x1, y1 } = g.bounds;
  /** Everywhere on the map a body can stand: a grid, plus points touching every blocker all round. */
  const spots: Vec2[] = [];
  const add = (x: number, y: number) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return;
    if (layout.blockers.every((r) => rectDist(x, y, r) >= R - 1e-9)) spots.push({ x, y });
  };
  for (let x = x0; x <= x1; x += 0.45) for (let y = y0; y <= y1; y += 0.45) add(x, y);
  for (const r of layout.blockers)
    for (let k = 0; k <= 12; k++) {
      const x = r.x + (r.w * k) / 12;
      const y = r.y + (r.h * k) / 12;
      for (const off of [R, R + 0.05]) {
        add(x, r.y - off);
        add(x, r.y + r.h + off);
        add(r.x - off, y);
        add(r.x + r.w + off, y);
      }
    }
  const goals: Vec2[] = [
    { x: 12.21, y: 26.6 }, // against the perfume counter
    { x: 12.25, y: 20.48 }, // against its back
    { x: x0, y: y1 }, // behind the stocks
    { x: 16.1, y: 23 }, // in an alley
    { x: x1, y: y0 },
  ];

  it('the soak repro goes round the stall', () => {
    const from = { x: 12.25, y: 20.48 };
    const path = findPath(g, from, { x: 12.21, y: 26.6 });
    expect(path.length).toBeGreaterThan(1);
    expect(path.at(-1)).toEqual({ x: 12.21, y: 26.6 });
    expect(depth(from, path)).toBeLessThan(1e-6);
  });

  it('never leads into a blocker, whether the body or the goal touches one', () => {
    expect(spots.length).toBeGreaterThan(1500);
    for (const s of spots)
      for (const goal of goals) {
        const there = findPath(g, s, goal);
        const back = findPath(g, goal, s);
        const at = JSON.stringify([s, goal]);
        expect(there.at(-1), at).toEqual(goal);
        expect(back.at(-1), at).toEqual(s);
        expect(depth(s, there), at).toBeLessThan(1e-6);
        expect(depth(goal, back), at).toBeLessThan(1e-6);
      }
  });

  it('a goal inside a stall ends beside it, and a body inside one steps out first', () => {
    const inside = { x: 12, y: 25.5 };
    const end = findPath(g, { x: 12, y: 15 }, inside).at(-1)!;
    expect(pushOutOfRect({ ...end }, R, layout.stalls[6]!.footprint)).toBe(false);
    expect(end.y).toBeGreaterThan(26.25); // the counter side, the nearest
    const out = findPath(g, inside, { x: 12, y: 15 })[0]!;
    expect(out.x).toBeCloseTo(12, 5);
    expect(out.y).toBeGreaterThan(26.25 + R);
  });

  it('avoids an area when it can, and says so when it cannot', () => {
    const alley = layout.alleys[0]!.rect;
    const from = { x: 16.1, y: 23 };
    const to = { x: 16.1, y: 31 };
    expect(findRoute(g, from, to, alley)).toBeNull(); // it stands in it
    expect(findPath(g, from, to, alley)).toEqual([to]);
    const round = findRoute(g, { x: 16.1, y: 19 }, to, alley)!;
    expect(round.length).toBeGreaterThan(1);
  });
});
