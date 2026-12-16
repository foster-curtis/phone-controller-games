// Map checks (SPEC §6.5 "Rules that still hold", §6.6, §12.7; decision #79): the map rules, run once
// per map by tests instead of every round. Plain TS, no randomness: each check reads a `MapDef` (and
// its compiled `ZooMap` where colliders matter) and returns what it found, so tests and the map viewer
// can both show it. Slides never count as a way anywhere here.
import { distToShape, heightAt, type Vec2 } from '../../shared/sim/geom';
import type { ZooMap } from '../../shared/sim/map';
import type { MapDef, Path } from './types';

// ---- Small geometry ----

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });
const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x;
const d2 = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

/** Where segments a→b and c→d meet (ends included), as the fraction along a→b. */
function crossAt(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | undefined {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-12) return undefined;
  const t = cross(sub(c, a), s) / den;
  const u = cross(sub(c, a), r) / den;
  const e = 1e-9;
  return t >= -e && t <= 1 + e && u >= -e && u <= 1 + e ? Math.min(1, Math.max(0, t)) : undefined;
}

/** A polyline's segments (a closed one wraps). */
function segments(pts: readonly Vec2[], closed: boolean): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  for (let i = 1; i < pts.length; i++) out.push([pts[i - 1]!, pts[i]!]);
  if (closed && pts.length > 2) out.push([pts[pts.length - 1]!, pts[0]!]);
  return out;
}

/** The nearest point on a polyline to p: its distance and arc length from the start. */
function project(p: Vec2, pts: readonly Vec2[], closed: boolean): { d: number; s: number } {
  let best = { d: Infinity, s: 0 };
  let s0 = 0;
  for (const [a, b] of segments(pts, closed)) {
    const ab = sub(b, a);
    const l2 = ab.x * ab.x + ab.z * ab.z;
    const t =
      l2 > 1e-12 ? Math.min(1, Math.max(0, ((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / l2)) : 0;
    const q = { x: a.x + ab.x * t, z: a.z + ab.z * t };
    const d = Math.sqrt(d2(p, q));
    const l = Math.sqrt(l2);
    if (d < best.d) best = { d, s: s0 + l * t };
    s0 += l;
  }
  return best;
}

function polylineLength(pts: readonly Vec2[], closed: boolean): number {
  return segments(pts, closed).reduce((n, [a, b]) => n + Math.sqrt(d2(a, b)), 0);
}

/** Points along a polyline about every `step` meters (ends included). */
export function samplePolyline(pts: readonly Vec2[], closed: boolean, step: number): Vec2[] {
  const out: Vec2[] = [];
  for (const [a, b] of segments(pts, closed)) {
    const n = Math.max(1, Math.ceil(Math.sqrt(d2(a, b)) / step));
    for (let i = 0; i < n; i++)
      out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
  }
  if (!closed && pts.length > 0) out.push({ ...pts[pts.length - 1]! });
  return out;
}

export function centroid(pts: readonly Vec2[]): Vec2 {
  let x = 0;
  let z = 0;
  for (const p of pts) {
    x += p.x;
    z += p.z;
  }
  return { x: x / pts.length, z: z / pts.length };
}

// ---- The walkable path graph (paths only; slides never count) ----

export interface PathGraph {
  /** Node positions; node 0 is the plaza. */
  nodes: Vec2[];
  /** Edges along path centerlines between consecutive junctions, with their length. */
  edges: { a: number; b: number; len: number; path: string }[];
  /** Per path, the node ids along it in order with their arc length. */
  along: Map<string, { node: number; s: number }[]>;
}

/** Two path points closer than this are the same junction, meters. */
const JOIN_TOL = 0.6;

/**
 * Builds the graph of the map's walkable paths: junctions where centerlines cross or a path's end
 * meets another path, the plaza as one node (every path end on it), and an edge for each stretch of
 * centerline between two junctions. Courts and the gaps round blocks only add ways round, so leaving
 * them out keeps the dead-end and spacing checks strict.
 */
export function pathGraph(def: MapDef): PathGraph {
  const nodes: Vec2[] = [{ ...def.plaza.center }];
  const onPlaza = (p: Vec2): boolean => Math.sqrt(d2(p, def.plaza.center)) <= def.plaza.radius;
  const nodeAt = (p: Vec2): number => {
    if (onPlaza(p)) return 0;
    for (let i = 1; i < nodes.length; i++) if (d2(nodes[i]!, p) < JOIN_TOL * JOIN_TOL) return i;
    nodes.push({ ...p });
    return nodes.length - 1;
  };
  const ends = (p: Path): Vec2[] =>
    p.closed ? [] : [p.centerline[0]!, p.centerline[p.centerline.length - 1]!];

  const along = new Map<string, { node: number; s: number }[]>();
  const edges: PathGraph['edges'] = [];
  for (const p of def.paths) {
    const hits: { p: Vec2; s: number }[] = [];
    const add = (q: Vec2): void => {
      const { s } = project(q, p.centerline, p.closed);
      hits.push({ p: q, s });
    };
    for (const e of ends(p)) add(e);
    for (const o of def.paths) {
      if (o === p) continue;
      // Crossings.
      let s0 = 0;
      for (const [a, b] of segments(p.centerline, p.closed)) {
        for (const [c, d] of segments(o.centerline, o.closed)) {
          const t = crossAt(a, b, c, d);
          if (t !== undefined)
            hits.push({
              p: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
              s: s0 + Math.sqrt(d2(a, b)) * t,
            });
        }
        s0 += Math.sqrt(d2(a, b));
      }
      // The other path's ends touching this one (T-junctions).
      for (const e of ends(o)) {
        const pr = project(e, p.centerline, p.closed);
        if (pr.d < JOIN_TOL && !onPlaza(e)) hits.push({ p: e, s: pr.s });
      }
    }
    hits.sort((x, y) => x.s - y.s);
    const list: { node: number; s: number }[] = [];
    for (const h of hits) {
      const node = nodeAt(h.p);
      const last = list[list.length - 1];
      if (last && (last.node === node || h.s - last.s < 1e-6)) continue;
      list.push({ node, s: h.s });
    }
    if (p.closed && list.length > 1 && list[0]!.node === list[list.length - 1]!.node) list.pop();
    along.set(p.id, list);
    for (let i = 1; i < list.length; i++) {
      edges.push({
        a: list[i - 1]!.node,
        b: list[i]!.node,
        len: list[i]!.s - list[i - 1]!.s,
        path: p.id,
      });
    }
    if (p.closed && list.length > 0) {
      const total = polylineLength(p.centerline, true);
      const first = list[0]!;
      const last = list[list.length - 1]!;
      edges.push({ a: last.node, b: first.node, len: total - last.s + first.s, path: p.id });
    }
  }
  return { nodes, edges, along };
}

/** Each node's degree (a loop edge counts twice). */
export function degrees(g: PathGraph): number[] {
  const deg = g.nodes.map(() => 0);
  for (const e of g.edges) {
    deg[e.a]!++;
    deg[e.b]!++;
  }
  return deg;
}

/** Nodes not reachable from the plaza (node 0). */
export function unreachable(g: PathGraph): number[] {
  const adj = g.nodes.map((): number[] => []);
  for (const e of g.edges) {
    adj[e.a]!.push(e.b);
    adj[e.b]!.push(e.a);
  }
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    for (const n of adj[stack.pop()!]!) {
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(n);
    }
  }
  return g.nodes.map((_, i) => i).filter((i) => !seen.has(i));
}

/**
 * Bridges: edges whose loss splits the graph (a dead-end stretch has one). The graph is
 * 2-edge-connected when there are none.
 */
export function bridges(g: PathGraph): number[] {
  const adj = g.nodes.map((): { to: number; e: number }[] => []);
  g.edges.forEach((e, i) => {
    adj[e.a]!.push({ to: e.b, e: i });
    adj[e.b]!.push({ to: e.a, e: i });
  });
  const disc = g.nodes.map(() => -1);
  const low = g.nodes.map(() => 0);
  const out: number[] = [];
  let time = 0;
  for (let root = 0; root < g.nodes.length; root++) {
    if (disc[root]! >= 0) continue;
    // Iterative DFS: [node, edge it came by, next neighbor index].
    const stack: [number, number, number][] = [[root, -1, 0]];
    disc[root] = low[root] = time++;
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const [u, via] = top;
      const nbrs = adj[u]!;
      if (top[2] < nbrs.length) {
        const { to, e } = nbrs[top[2]++]!;
        if (e === via) continue;
        if (disc[to]! < 0) {
          disc[to] = low[to] = time++;
          stack.push([to, e, 0]);
        } else low[u] = Math.min(low[u]!, disc[to]!);
      } else {
        stack.pop();
        const parent = stack[stack.length - 1];
        if (parent) {
          const p = parent[0];
          low[p] = Math.min(low[p]!, low[u]!);
          if (low[u]! > disc[p]!) out.push(via);
        }
      }
    }
  }
  return out;
}

/**
 * The longest run along any path centerline between two consecutive junctions (degree ≥ 3), meters,
 * and where (SPEC §6.5: a junction about every 2–3 s of running).
 */
export function longestJunctionGap(g: PathGraph): { len: number; path: string } {
  const deg = degrees(g);
  let worst = { len: 0, path: '' };
  for (const e of g.edges) {
    // Every node on these maps is a junction; a degree-2 node would merge its two edges here.
    if (deg[e.a]! >= 3 && deg[e.b]! >= 3 && e.len > worst.len) worst = { len: e.len, path: e.path };
  }
  return worst;
}

// ---- Clearance and heights along paths ----

/**
 * Walks every path centerline in small steps: the closest any collider comes (meters) and the biggest
 * height jump between two steps (a path that crosses a ledge or a drop shows up here).
 */
export function pathWalk(
  map: ZooMap,
  step = 0.5,
): { minClearance: number; maxJump: number; at: string } {
  let minClearance = Infinity;
  let maxJump = 0;
  let at = '';
  for (const p of map.def.paths) {
    const pts = samplePolyline(p.centerline, p.closed, step);
    let prev: number | undefined;
    for (const q of pts) {
      for (const s of map.colliders) {
        const d = distToShape(q, s);
        if (d < minClearance) {
          minClearance = d;
          at = p.id;
        }
      }
      const h = heightAt(map, q.x, q.z);
      if (prev !== undefined && Math.abs(h - prev) > maxJump) maxJump = Math.abs(h - prev);
      prev = h;
    }
  }
  return { minClearance, maxJump, at };
}

// ---- Ledges ----

export interface LedgeFinding {
  id: string;
  problem: string;
}

/**
 * Every ledge separates two heights (probed `side` meters either side of each piece's middle) and
 * never cuts a path: no centerline crosses it or comes closer than `clear` meters.
 */
export function ledgeFindings(def: MapDef, side = 0.6, clear = 1): LedgeFinding[] {
  const out: LedgeFinding[] = [];
  for (const l of def.ledges) {
    for (const [a, b] of segments(l.line, false)) {
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const len = Math.sqrt(d2(a, b)) || 1;
      const n = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
      const h1 = heightAt(def, m.x + n.x * side, m.z + n.z * side);
      const h2 = heightAt(def, m.x - n.x * side, m.z - n.z * side);
      if (Math.abs(h1 - h2) < 0.05) out.push({ id: l.id, problem: `no height step at ${fmt(m)}` });
      if (Math.max(h1, h2) > l.highH + 1e-6 || Math.min(h1, h2) < l.lowH - 1e-6) {
        out.push({
          id: l.id,
          problem: `heights ${h1}/${h2} outside ${l.lowH}–${l.highH} at ${fmt(m)}`,
        });
      }
      for (const p of def.paths) {
        for (const [c, d] of segments(p.centerline, p.closed)) {
          if (crossAt(a, b, c, d) !== undefined) out.push({ id: l.id, problem: `cuts ${p.id}` });
        }
      }
    }
    for (const p of def.paths) {
      for (const q of samplePolyline(p.centerline, p.closed, 0.5)) {
        if (project(q, l.line, false).d < clear) {
          out.push({ id: l.id, problem: `within ${clear} m of ${p.id} at ${fmt(q)}` });
          break;
        }
      }
    }
  }
  return out;
}

const fmt = (p: Vec2): string => `(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;

// ---- Slides ----

/**
 * Every slide goes strictly downhill (its ends at its from/to heights) and lands on a path, clear of
 * every collider (SPEC §6.5).
 */
export function slideFindings(map: ZooMap, bodyR: number): string[] {
  const out: string[] = [];
  const def = map.def;
  for (const s of def.slides) {
    if (!(s.fromH > s.toH)) out.push(`${s.id}: not downhill`);
    if (Math.abs(heightAt(def, s.top.x, s.top.z) - s.fromH) > 1e-6)
      out.push(`${s.id}: top not at fromH`);
    if (Math.abs(heightAt(def, s.bottom.x, s.bottom.z) - s.toH) > 1e-6)
      out.push(`${s.id}: bottom not at toH`);
    if (d2(s.lane[0]!, s.top) > 1e-9 || d2(s.lane[s.lane.length - 1]!, s.bottom) > 1e-9) {
      out.push(`${s.id}: lane doesn't run top to bottom`);
    }
    const onPath = def.paths.some(
      (p) => project(s.bottom, p.centerline, p.closed).d <= p.width / 2,
    );
    if (!onPath) out.push(`${s.id}: bottom not on a path`);
    for (const end of [s.top, s.bottom]) {
      if (map.colliders.some((c) => distToShape(end, c) < bodyR))
        out.push(`${s.id}: end at ${fmt(end)} blocked`);
    }
  }
  return out;
}

// ---- Courts ----

/**
 * A court's longest stretch of outline open to the walkable ground outside it (no ledge or collider
 * on it, level with the court): frontage, not a pocket (SPEC §6.5 court slides), meters.
 */
export function courtFrontage(map: ZooMap, courtId: string, step = 0.5): number {
  const def = map.def;
  const court = def.blocks.find((b) => b.id === courtId);
  if (!court) return 0;
  const c = centroid(court.outline);
  const pts = samplePolyline(court.outline, true, step);
  const open = pts.map((p) => {
    const l = Math.sqrt(d2(p, c)) || 1;
    const out = { x: p.x + ((p.x - c.x) / l) * 0.8, z: p.z + ((p.z - c.z) / l) * 0.8 };
    const inn = { x: p.x - ((p.x - c.x) / l) * 0.8, z: p.z - ((p.z - c.z) / l) * 0.8 };
    if (map.colliders.some((s) => distToShape(p, s) < 0.3 || distToShape(out, s) < 0.3))
      return false;
    return Math.abs(heightAt(def, out.x, out.z) - heightAt(def, inn.x, inn.z)) < 0.1;
  });
  if (open.every(Boolean)) return polylineLength(court.outline, true);
  // Longest cyclic run of open samples.
  let best = 0;
  let run = 0;
  for (let i = 0; i < open.length * 2; i++) {
    run = open[i % open.length] ? run + 1 : 0;
    best = Math.max(best, Math.min(run, open.length));
  }
  return best * step;
}

// ---- Symmetry ----

/** Rotates p a quarter turn clockwise (east → south) about c. */
export function quarterTurn(p: Vec2, c: Vec2): Vec2 {
  return { x: c.x - (p.z - c.z), z: c.z + (p.x - c.x) };
}

/**
 * Elements of the skeleton that don't map onto an element of the same kind under a quarter turn:
 * blocks (kind and row), paths (kind), ramps, ledges, slides, water and biome regions (SPEC §6.5:
 * every biome has the same layout).
 */
export function quarterTurnMisfits(def: MapDef, tol = 1e-6): string[] {
  const c = def.center;
  const groups: { name: string; items: { id: string; tag: string; pts: Vec2[] }[] }[] = [
    {
      name: 'block',
      items: def.blocks.map((b) => ({ id: b.id, tag: `${b.kind}-${b.row}`, pts: b.outline })),
    },
    { name: 'path', items: def.paths.map((p) => ({ id: p.id, tag: p.kind, pts: p.centerline })) },
    { name: 'ramp', items: def.ramps.map((r) => ({ id: r.id, tag: '', pts: r.region })) },
    { name: 'ledge', items: def.ledges.map((l) => ({ id: l.id, tag: '', pts: l.line })) },
    { name: 'slide', items: def.slides.map((s) => ({ id: s.id, tag: s.kind, pts: s.lane })) },
    { name: 'water', items: def.water.map((w, i) => ({ id: `water-${i}`, tag: '', pts: w })) },
    { name: 'biome', items: def.biomes.map((b) => ({ id: b.id, tag: '', pts: b.region })) },
  ];
  const out: string[] = [];
  for (const g of groups) {
    for (const it of g.items) {
      const turned = it.pts.map((p) => quarterTurn(p, c));
      const ok = g.items.some(
        (o) =>
          o.tag === it.tag &&
          o.pts.length === turned.length &&
          turned.every((p) => o.pts.some((q) => d2(p, q) < tol)),
      );
      if (!ok) out.push(`${g.name} ${it.id}`);
    }
  }
  return out;
}

// ---- Simple polygons ----

/**
 * Twice the signed area (shoelace). Positive when the points turn from x (east) toward z (south):
 * clockwise on a north-up map, the order the ring outlines run in.
 */
export function signedArea2(pts: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j]!.x * pts[i]!.z - pts[i]!.x * pts[j]!.z;
  }
  return a;
}

/** Do closed segments a→b and c→d touch (collinear overlaps included)? */
function segmentsTouch(a: Vec2, b: Vec2, c: Vec2, d: Vec2, eps: number): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2): number => cross(sub(q, p), sub(r, p));
  const d1 = o(c, d, a);
  const d2_ = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  if (
    ((d1 > eps && d2_ < -eps) || (d1 < -eps && d2_ > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  ) {
    return true;
  }
  const near = (p: Vec2, q: Vec2, r: Vec2, orient: number): boolean => {
    if (Math.abs(orient) > eps) return false;
    return (
      Math.min(p.x, q.x) - 1e-9 <= r.x &&
      r.x <= Math.max(p.x, q.x) + 1e-9 &&
      Math.min(p.z, q.z) - 1e-9 <= r.z &&
      r.z <= Math.max(p.z, q.z) + 1e-9
    );
  };
  return near(c, d, a, d1) || near(c, d, b, d2_) || near(a, b, c, d3) || near(a, b, d, d4);
}

/**
 * Why a polygon (closed) or polyline (open) is not simple, or undefined if it is: too few points, a
 * zero-length edge, no area, or two non-adjacent edges that touch or cross.
 */
export function simpleFinding(pts: readonly Vec2[], closed = true): string | undefined {
  const n = pts.length;
  if (n < (closed ? 3 : 2)) return `${n} points`;
  const segs = segments(pts, closed);
  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i]!;
    if (d2(a, b) < 1e-12) return `zero-length edge ${i}`;
  }
  if (closed && Math.abs(signedArea2(pts)) < 1e-9) return 'no area';
  // Scale the collinearity tolerance by the edge lengths involved (cross product is area-like).
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const adjacent = j === i + 1 || (closed && i === 0 && j === segs.length - 1);
      if (adjacent) continue;
      const [a, b] = segs[i]!;
      const [c, d] = segs[j]!;
      if (
        Math.max(a.x, b.x) < Math.min(c.x, d.x) - 1e-9 ||
        Math.max(c.x, d.x) < Math.min(a.x, b.x) - 1e-9 ||
        Math.max(a.z, b.z) < Math.min(c.z, d.z) - 1e-9 ||
        Math.max(c.z, d.z) < Math.min(a.z, b.z) - 1e-9
      ) {
        continue;
      }
      if (segmentsTouch(a, b, c, d, 1e-9)) return `edges ${i} and ${j} meet`;
    }
  }
  // Adjacent edges that fold back onto each other (a spike) also make it non-simple.
  for (let i = 0; i < segs.length; i++) {
    if (!closed && i === segs.length - 1) break;
    const [a, b] = segs[i]!;
    const [, c] = segs[(i + 1) % segs.length]!;
    const ab = sub(b, a);
    const bc = sub(c, b);
    const dot = ab.x * bc.x + ab.z * bc.z;
    if (Math.abs(cross(ab, bc)) < 1e-9 * Math.sqrt(d2(a, b) * d2(b, c)) && dot < 0) {
      return `edges ${i} and ${(i + 1) % segs.length} fold back`;
    }
  }
  return undefined;
}

/** Every polygon and polyline of a map by kind and id (the shapes `polygonFindings` checks). */
export function mapPolygons(
  map: ZooMap,
): { kind: string; id: string; pts: readonly Vec2[]; closed: boolean }[] {
  const def = map.def;
  const out: { kind: string; id: string; pts: readonly Vec2[]; closed: boolean }[] = [];
  for (const b of def.blocks) {
    out.push({ kind: 'block', id: b.id, pts: b.outline, closed: true });
    b.kiosks.forEach((k, i) =>
      out.push({ kind: 'kiosk', id: `${b.id}-${i}`, pts: k, closed: true }),
    );
  }
  for (const r of def.ramps) out.push({ kind: 'ramp', id: r.id, pts: r.region, closed: true });
  for (const l of def.ledges) out.push({ kind: 'ledge', id: l.id, pts: l.line, closed: false });
  for (const s of def.slides) out.push({ kind: 'slide', id: s.id, pts: s.lane, closed: false });
  map.slideLanes.forEach((p, i) =>
    out.push({ kind: 'slide lane', id: def.slides[i]!.id, pts: p, closed: true }),
  );
  def.water.forEach((w, i) => out.push({ kind: 'water', id: `water-${i}`, pts: w, closed: true }));
  for (const b of def.biomes) out.push({ kind: 'biome', id: b.id, pts: b.region, closed: true });
  def.heightField.regions.forEach((g, i) =>
    out.push({ kind: 'height region', id: `${i}`, pts: g.outline, closed: true }),
  );
  out.push({ kind: 'wall', id: 'wall', pts: def.wall.outline, closed: true });
  for (const p of def.paths) {
    out.push({ kind: 'path', id: p.id, pts: p.centerline, closed: p.closed });
  }
  map.colliders.forEach((s, i) => {
    if (s.type === 'poly') out.push({ kind: 'collider', id: `${i}`, pts: s.pts, closed: true });
  });
  return out;
}

/**
 * Polygons that cross themselves (or fold, or have no area) and closed outlines not wound clockwise
 * on the map (`signedArea2` > 0, as the rings run): every block, kiosk, ramp, slide lane, water,
 * biome, height region, the wall and every polygon collider, plus ledge, slide and path lines.
 */
export function polygonFindings(map: ZooMap): string[] {
  const out: string[] = [];
  for (const p of mapPolygons(map)) {
    const why = simpleFinding(p.pts, p.closed);
    if (why) out.push(`${p.kind} ${p.id}: ${why}`);
    else if (p.closed && signedArea2(p.pts) < 0) out.push(`${p.kind} ${p.id}: wound anticlockwise`);
  }
  return out;
}
