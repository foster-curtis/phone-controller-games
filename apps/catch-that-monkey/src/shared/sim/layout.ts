// Per-round gate states and vines (SPEC §6.6, §12.7, decisions #55–#57): the seeded RNG sets every
// one of the map's fixed gates open or closed (within its `closedGates` range) and fills some of its
// vine slots (within `vines`); the validator checks the four rules and the generator re-rolls on
// failure. Buildings, walls, fences and gate positions never move; only gate states and vines vary.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE } from '../../content/balance';
import { dist, type Vec2 } from './geom';
import {
  doorNormal,
  gateNormal,
  walkColliders,
  type GateState,
  type Layout,
  type ZooMap,
} from './map';
import { buildGrid, components, nearestFree, type NavGrid } from './nav';

/** Components smaller than this (cells) are slivers between shapes, not open areas. */
const MIN_AREA_CELLS = 12;
/** No gate or vine end within this distance of the enclosure door (rule 3). */
const DOOR_CLEARANCE = 4;
/** Probe distance across a gate or the door, to find the regions on its two sides. */
const GATE_PROBE = 1;
const DOOR_PROBE = 1.5;
const MAX_ATTEMPTS = 500;

export interface Validation {
  ok: boolean;
  problems: string[];
}

function shuffle<T>(rng: Rng, xs: readonly T[]): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** One unvalidated roll: every fixed gate gets a state; vines fill distinct obstacles. */
export function rollLayout(map: ZooMap, rng: Rng, seed: number): Layout {
  const [cMin, cMax] = map.closedGates;
  const nClosed = Math.min(map.gateSlots.length, rng.int(cMin, cMax));
  const closed = new Set(
    shuffle(rng, map.gateSlots)
      .slice(0, nClosed)
      .map((g) => g.id),
  );
  // Map order, so two layouts with the same states compare equal.
  const gates: Record<string, GateState> = {};
  for (const g of map.gateSlots) gates[g.id] = closed.has(g.id) ? 'closed' : 'open';

  const [vMin, vMax] = map.vines;
  const nVines = rng.int(vMin, vMax);
  const vines: string[] = [];
  const used = new Set<string>();
  for (const slot of shuffle(rng, map.vineSlots)) {
    if (vines.length >= nVines) break;
    if (used.has(slot.over)) continue; // two vines never span the same obstacle
    used.add(slot.over);
    vines.push(slot.id);
  }
  return { seed, gates, vines, attempts: 0 };
}

/** This round's layout for `seed`: deterministic, always valid (throws if the map can't be). */
export function generateLayout(map: ZooMap, seed: number): Layout {
  const rng = rngStream(seed, 'layout');
  const cache: RegionCache = new Map();
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const layout = rollLayout(map, rng, seed);
    if (validateLayout(map, layout, cache).ok) return { ...layout, attempts: attempt };
  }
  throw new Error(`No valid layout for ${map.id} after ${MAX_ATTEMPTS} rolls`);
}

export interface RegionGrid {
  grid: NavGrid;
  label: Int32Array;
  sizes: number[];
}

/** Region grids by vine set (the trunks change the walkable space, #56). */
export type RegionCache = Map<string, RegionGrid>;

/**
 * The open areas that gates and the door connect: walkable regions with every gate and the door
 * shut and the round's vine trunks standing (#56). Vines themselves are never a path.
 */
export function regionGrid(map: ZooMap, vines: readonly string[] = []): RegionGrid {
  const shut: Layout = { seed: 0, gates: {}, vines: [...vines], attempts: 0 };
  const grid = buildGrid(
    map.width,
    map.depth,
    walkColliders(map, shut, true, true),
    BALANCE.keeperRadius,
  );
  const { label, sizes } = components(grid);
  return { grid, label, sizes };
}

function regionAt(rg: RegionGrid, p: Vec2): number {
  const i = nearestFree(rg.grid, p, 3);
  return i < 0 ? -1 : rg.label[i]!;
}

/** The ground just outside and just inside the enclosure door. */
function doorProbes(map: ZooMap): { outside: Vec2; inside: Vec2 } {
  const d = map.enclosure.door;
  const n = doorNormal(map);
  const p = { x: d.x + n.x * DOOR_PROBE, z: d.z + n.z * DOOR_PROBE };
  const q = { x: d.x - n.x * DOOR_PROBE, z: d.z - n.z * DOOR_PROBE };
  const a = map.enclosure.area;
  const inside = (s: Vec2) => s.x > a.x0 && s.x < a.x1 && s.z > a.z0 && s.z < a.z1;
  return inside(p) ? { outside: q, inside: p } : { outside: p, inside: q };
}

interface Edge {
  id: string;
  a: number;
  b: number;
  /** The enclosure door: the one edge allowed to be a bridge (#57). */
  exempt: boolean;
}

/**
 * The §6.6 rules on a region graph. Nodes are the open areas with every gate and the door shut and
 * the vine trunks standing; edges are the open gates and the door. 1) no dead ends: no open gate
 * is a bridge, so every area keeps a second way out on foot; the enclosure hangs on its door alone
 * and is exempt (#57); 2) every open area is reachable on foot from the door; 3) the door is clear
 * (walkable on both sides, no gate or vine end within 4 m); 4) counts in the map's ranges, every
 * gate named, at least one open and one closed. Closed gates are blocked, vines are not paths.
 */
export function validateLayout(
  map: ZooMap,
  layout: Layout,
  cache: RegionCache = new Map(),
): Validation {
  const problems: string[] = [];
  const vineKey = [...layout.vines].sort().join('|');
  let rg = cache.get(vineKey);
  if (!rg) {
    rg = regionGrid(map, layout.vines);
    cache.set(vineKey, rg);
  }

  // Rule 3 (ground): the door is walkable from both sides.
  const door = map.enclosure.door;
  const probes = doorProbes(map);
  const home = regionAt(rg, probes.outside);
  const pen = regionAt(rg, probes.inside);
  if (home < 0) problems.push('door: no walkable ground outside the enclosure door');
  if (pen < 0) problems.push('door: no walkable ground inside the enclosure door');

  const edges: Edge[] = [];
  if (home >= 0 && pen >= 0) edges.push({ id: 'door', a: home, b: pen, exempt: true });
  for (const slot of map.gateSlots) {
    if (layout.gates[slot.id] !== 'open') continue;
    const n = gateNormal(slot);
    const a = regionAt(rg, {
      x: slot.center.x - n.x * GATE_PROBE,
      z: slot.center.z - n.z * GATE_PROBE,
    });
    const b = regionAt(rg, {
      x: slot.center.x + n.x * GATE_PROBE,
      z: slot.center.z + n.z * GATE_PROBE,
    });
    if (a >= 0 && b >= 0) edges.push({ id: slot.id, a, b, exempt: false });
  }

  const areas = rg.sizes.map((s, i) => (s >= MIN_AREA_CELLS ? i : -1)).filter((i) => i >= 0);
  const reach = (skip: string | null): Set<number> => {
    const seen = new Set<number>(home >= 0 ? [home] : []);
    const queue = [...seen];
    while (queue.length) {
      const r = queue.shift()!;
      for (const e of edges) {
        if (e.id === skip) continue;
        const other = e.a === r ? e.b : e.b === r ? e.a : -1;
        if (other >= 0 && !seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    return seen;
  };

  // Rule 2: every open area reachable on foot from the door.
  const all = reach(null);
  if (home >= 0) {
    for (const a of areas)
      if (!all.has(a)) problems.push(`reach: area ${a} (${rg.sizes[a]} cells) is cut off`);
  }

  // Rule 1: no bridges. Removing any one open gate must leave every area reachable.
  if (problems.length === 0) {
    for (const e of edges) {
      if (e.exempt || e.a === e.b) continue; // the door (#57); a gate inside one area is a shortcut
      const without = reach(e.id);
      for (const a of areas) {
        if (!without.has(a)) {
          problems.push(`dead end: area ${a} hangs on gate ${e.id} alone`);
          break;
        }
      }
    }
  }

  // Rule 3 (clearance): no gate or vine end crowds the door.
  for (const slot of map.gateSlots) {
    if (dist(slot.center, door) < DOOR_CLEARANCE) problems.push(`door: gate ${slot.id} too close`);
  }
  const overs = new Set<string>();
  for (const id of layout.vines) {
    const vine = map.vineSlots.find((s) => s.id === id);
    if (!vine) {
      problems.push(`vine: unknown slot ${id}`);
      continue;
    }
    if (overs.has(vine.over)) problems.push(`vine: two vines over ${vine.over}`);
    overs.add(vine.over);
    for (const end of [vine.a, vine.b]) {
      if (dist(end, door) < DOOR_CLEARANCE) problems.push(`door: vine ${id} too close`);
      const r = regionAt(rg, end);
      if (r < 0 || !all.has(r)) problems.push(`vine: ${id} has an end off the walkable map`);
    }
  }

  // Rule 4: counts, and every fixed gate (and only those) has a state.
  for (const slot of map.gateSlots) {
    if (!layout.gates[slot.id]) problems.push(`count: gate ${slot.id} has no state`);
  }
  for (const id of Object.keys(layout.gates)) {
    if (!map.gateSlots.some((s) => s.id === id)) problems.push(`count: unknown gate ${id}`);
  }
  const states = Object.values(layout.gates);
  const closed = states.filter((s) => s === 'closed').length;
  const [cMin, cMax] = map.closedGates;
  if (closed < cMin || closed > cMax) problems.push(`count: ${closed} closed gates`);
  if (closed < 1) problems.push('count: no closed gate');
  if (states.length - closed < 1) problems.push('count: no open gate');
  const [vMin, vMax] = map.vines;
  if (layout.vines.length < vMin || layout.vines.length > vMax)
    problems.push(`count: ${layout.vines.length} vines`);

  return { ok: problems.length === 0, problems };
}

/** Exposed for tests: the walk grid a layout produces for a body radius (the door open). */
export function layoutGrid(map: ZooMap, layout: Layout, radius: number): NavGrid {
  return buildGrid(map.width, map.depth, walkColliders(map, layout), radius);
}
