// Per-round gates and vines (SPEC §6.6): the seeded RNG fills a random subset of the map's slots,
// then the validator checks the four rules and the generator re-rolls on failure. Buildings, walls
// and fences never move; only slot contents change.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE } from '../../content/balance';
import { dist, type Vec2 } from './geom';
import { gateNormal, walkColliders, type GateState, type Layout, type ZooMap } from './map';
import { buildGrid, components, nearestFree, type NavGrid } from './nav';

/** Components smaller than this (cells) are slivers between shapes, not open areas. */
const MIN_AREA_CELLS = 12;
/** Nothing random within this distance of the enclosure door (rule 3). */
const DOOR_CLEARANCE = 4;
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

/** One unvalidated roll. */
export function rollLayout(map: ZooMap, rng: Rng, seed: number): Layout {
  const [gMin, gMax] = BALANCE.gatesPerRound;
  const nGates = Math.min(map.gateSlots.length, rng.int(gMin, gMax));
  const [fMin, fMax] = BALANCE.closedFraction;
  const nClosed = rng.int(Math.ceil(nGates * fMin), Math.floor(nGates * fMax));
  const gates: Record<string, GateState> = {};
  shuffle(rng, map.gateSlots)
    .slice(0, nGates)
    .forEach((slot, i) => {
      gates[slot.id] = i < nClosed ? 'closed' : 'open';
    });
  const [vMin, vMax] = BALANCE.vinesPerRound;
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
  const grids = regionGrid(map);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const layout = rollLayout(map, rng, seed);
    if (validateLayout(map, layout, grids).ok) return { ...layout, attempts: attempt };
  }
  throw new Error(`No valid layout for ${map.id} after ${MAX_ATTEMPTS} rolls`);
}

interface RegionGrid {
  grid: NavGrid;
  label: Int32Array;
  sizes: number[];
}

/** Walkable regions with every gate slot shut: the open areas that gates connect. */
export function regionGrid(map: ZooMap): RegionGrid {
  const grid = buildGrid(
    map.width,
    map.depth,
    walkColliders(map, null, true),
    BALANCE.keeperRadius,
  );
  const { label, sizes } = components(grid);
  return { grid, label, sizes };
}

function regionAt(rg: RegionGrid, p: Vec2): number {
  const i = nearestFree(rg.grid, p, 3);
  return i < 0 ? -1 : rg.label[i]!;
}

/**
 * The §6.6 rules on a region graph: nodes are the open areas with every slot shut, edges are open
 * gates. 1) no dead ends: no open gate is a bridge (every area keeps a second way out on foot);
 * 2) every open area is reachable from the enclosure door; 3) nothing random near the door;
 * 4) counts in range. Closed gates are blocked and vines are not paths, as the spec says.
 */
export function validateLayout(
  map: ZooMap,
  layout: Layout,
  rg: RegionGrid = regionGrid(map),
): Validation {
  const problems: string[] = [];
  const door = map.enclosure.door;
  const doorProbe = { x: door.x, z: door.z + 1.5 };
  const home = regionAt(rg, doorProbe);
  if (home < 0) problems.push('door: no walkable ground in front of the enclosure door');

  // Edges: one per open gate, between the regions on its two sides.
  const edges: { id: string; a: number; b: number }[] = [];
  for (const slot of map.gateSlots) {
    if (layout.gates[slot.id] !== 'open') continue;
    const n = gateNormal(slot);
    const a = regionAt(rg, { x: slot.center.x - n.x, z: slot.center.z - n.z });
    const b = regionAt(rg, { x: slot.center.x + n.x, z: slot.center.z + n.z });
    if (a >= 0 && b >= 0) edges.push({ id: slot.id, a, b });
  }

  const areas = rg.sizes.map((s, i) => (s >= MIN_AREA_CELLS ? i : -1)).filter((i) => i >= 0);
  const reach = (skip: string | null): Set<number> => {
    const seen = new Set<number>([home]);
    const queue = [home];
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
  for (const a of areas)
    if (!all.has(a)) problems.push(`reach: area ${a} (${rg.sizes[a]} cells) is cut off`);

  // Rule 1: no bridges. Removing any one open gate must leave every area reachable.
  if (problems.length === 0) {
    for (const e of edges) {
      if (e.a === e.b) continue; // a gate inside one area is a shortcut, never a bridge
      const without = reach(e.id);
      for (const a of areas) {
        if (!without.has(a)) {
          problems.push(`dead end: area ${a} hangs on gate ${e.id} alone`);
          break;
        }
      }
    }
  }

  // Rule 3: the enclosure door is never blocked or crowded by a random element.
  for (const slot of map.gateSlots) {
    if (layout.gates[slot.id] && dist(slot.center, door) < DOOR_CLEARANCE)
      problems.push(`door: gate ${slot.id} too close`);
  }
  for (const id of layout.vines) {
    const vine = map.vineSlots.find((s) => s.id === id);
    if (!vine) {
      problems.push(`vine: unknown slot ${id}`);
      continue;
    }
    for (const end of [vine.a, vine.b]) {
      if (dist(end, door) < DOOR_CLEARANCE) problems.push(`door: vine ${id} too close`);
      const r = regionAt(rg, end);
      if (r < 0 || !all.has(r)) problems.push(`vine: ${id} has an end off the walkable map`);
    }
  }

  // Rule 4: counts.
  const gateIds = Object.keys(layout.gates);
  const closed = gateIds.filter((id) => layout.gates[id] === 'closed').length;
  const [gMin, gMax] = BALANCE.gatesPerRound;
  if (gateIds.length < gMin || gateIds.length > gMax)
    problems.push(`count: ${gateIds.length} gates`);
  if (closed < 1) problems.push('count: no closed gate');
  if (gateIds.length - closed < 1) problems.push('count: no open gate');
  const [vMin, vMax] = BALANCE.vinesPerRound;
  if (layout.vines.length < vMin || layout.vines.length > vMax)
    problems.push(`count: ${layout.vines.length} vines`);

  return { ok: problems.length === 0, problems };
}

/** Exposed for tests: the walk grid a layout produces for a body radius. */
export function layoutGrid(map: ZooMap, layout: Layout, radius: number): NavGrid {
  return buildGrid(map.width, map.depth, walkColliders(map, layout), radius);
}
