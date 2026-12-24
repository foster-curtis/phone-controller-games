// The central plaza (SPEC §6.5 "raised central plaza, a fountain in the middle, water around it",
// §6.17): paving, a fence along every edge that has no ramp or slide, planters and the fountain.
// Looks only: the plaza's edge, its openings and the fountain's radius are the map's. Everything but
// the paving stands on the ledge line or outside it, closer than any body can get (a body's middle
// stays half a meter in), so there is nothing here to bump into.
import * as THREE from 'three';
import { BIOME_IDS, type BiomeId, type MapDef } from '../../../content/maps/types';
import { pointInPoly, type Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import type { GeoBuilder } from '../blockout/mesh';
import { Kit, PALETTE as P } from '../kit';
import { statue, type SpeciesId } from './species';
import { dropUndersides, INK, mix, reach, share, TAU, TONES, WHITE } from './common';

const Z = theme.zoo;

const IRON = mix(INK, Z.gate.num, 0.35);
const STONE = mix(Z.stone.num, WHITE, 0.25);
/** Paving lies under the characters' blob shadows (3 cm). */
const BED_M = 0.008;
const TILE_M = 0.018;

interface Edge {
  /** Distance from the middle to the ledge at angle `a` (0 = south, +z). */
  at: (a: number) => number;
  /** The stretches with neither ramp nor slide, as angles. */
  spans: [from: number, to: number][];
}

function edge(map: MapDef): Edge {
  const { center, radius, height } = map.plaza;
  const region = [...map.heightField.regions]
    .reverse()
    .find((g) => g.h === height && pointInPoly(center, g.outline));
  const local = region?.outline.map((p) => ({ x: p.x - center.x, z: p.z - center.z }));
  const at = (a: number): number => (local ? reach(local, Math.sin(a), Math.cos(a)) : radius);
  if (!local || map.heightField.base >= height) return { at, spans: [] };
  const angle = (p: Vec2): number => Math.atan2(p.x - center.x, p.z - center.z);
  const gaps: [mid: number, half: number][] = [];
  for (const r of map.ramps) {
    const near = r.region.filter((p) => Math.hypot(p.x - center.x, p.z - center.z) < radius + 1);
    if (!near.length) continue;
    const mid = angle(r.from.h > r.to.h ? r.from.at : r.to.at);
    const off = near.map((p) =>
      Math.abs(Math.atan2(Math.sin(angle(p) - mid), Math.cos(angle(p) - mid))),
    );
    gaps.push([mid, Math.max(...off) + 0.3 / radius]);
  }
  for (const s of map.slides)
    if (s.kind === 'plaza') gaps.push([angle(s.top), (s.width / 2 + 0.45) / radius]);
  gaps.sort((a, b) => a[0] - b[0]);
  return {
    at,
    spans: gaps.map(([mid, half], i) => {
      const next = gaps[(i + 1) % gaps.length]!;
      const wrap = i === gaps.length - 1 ? TAU : 0;
      return [mid + half, next[0] + wrap - next[1]];
    }),
  };
}

// ─── Paving ────────────────────────────────────────────────────────────────────────────────

type Tile = (ring: number, i: number, n: number, a: number) => number;

/** Rings of pavers on a darker bed, the outer ring cut to the plaza's own edge. */
function pave(
  map: MapDef,
  b: GeoBuilder,
  e: Edge,
  rings: readonly number[],
  size: number,
  bed: number,
  tile: Tile,
): void {
  const { center: c, height: h } = map.plaza;
  const p = (a: number, r: number): Vec2 => ({
    x: c.x + Math.sin(a) * r,
    z: c.z + Math.cos(a) * r,
  });
  const N = 72;
  b.flat(
    Array.from({ length: N }, (_, i) => p((i / N) * TAU, e.at((i / N) * TAU) - 0.02)),
    h + BED_M,
    bed,
  );
  const gap = 0.045;
  for (let k = 0; k + 1 < rings.length; k++) {
    const [r0, r1] = [rings[k]! + gap, rings[k + 1]! - gap];
    const n = 4 * Math.max(3, Math.round((TAU * r1) / size / 4));
    const turn = k % 2 ? Math.PI / n : 0;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + turn;
      const a1 = ((i + 1) / n) * TAU + turn;
      const out = (a: number): number => Math.min(r1, e.at(a) - gap);
      const [g0, g1] = [gap / r0, gap / r1];
      b.convex(
        [p(a0 + g0, r0), p(a1 - g0, r0), p(a1 - g1, out(a1)), p(a0 + g1, out(a0))],
        () => h + TILE_M,
        tile(k, i, n, (a0 + a1) / 2),
      );
    }
  }
}

/** The biome an angle from the middle points at. */
function biomeToward(map: MapDef, a: number): BiomeId {
  const p = { x: map.center.x + Math.sin(a) * 20, z: map.center.z + Math.cos(a) * 20 };
  return map.biomes.find((bio) => pointInPoly(p, bio.region))?.id ?? BIOME_IDS[0]!;
}

// ─── Edge pieces (origin on the ledge, +z outward, y = the plaza) ──────────────────────────

/** Iron railings between two points: rails and spear-topped bars. */
function railings(k: Kit, a: Vec2, b: Vec2, high: number): void {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const ry = Math.atan2(b.x - a.x, b.z - a.z);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ry };
  for (const y of [0.14, high - 0.16]) k.box(0.05, 0.05, len, IRON, { ...mid, y });
  const n = Math.max(2, Math.round(len / 0.27));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const at = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ry };
    k.box(0.035, high - 0.04, 0.035, IRON, at);
    k.cone(0.05, 0.14, IRON, { ...at, y: high - 0.05 }, 4);
  }
}

/** A mass of blooms over leaves; never in a player color. */
function blooms(
  k: Kit,
  w: number,
  d: number,
  y: number,
  at: { x: number; z: number; ry: number },
  colors: readonly number[],
): void {
  const g = new Kit();
  g.add(new THREE.SphereGeometry(0.5, 8, 4), Z.foliageDark.num, { sx: w, sy: 0.42, sz: d });
  const n = Math.round(6 + w * 7);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const r = Math.sqrt((i + 0.5) / n) * 0.46;
    g.add(new THREE.OctahedronGeometry(0.1), colors[i % colors.length]!, {
      x: Math.sin(a) * r * w,
      z: Math.cos(a) * r * d,
      y: 0.2 * Math.sqrt(Math.max(0, 1 - (r / 0.5) ** 2)) + 0.03,
    });
  }
  k.raw(g.build(), { ...at, y });
}

/** An iron lamp post with a warm globeand a biome's banner. */
function lamp(k: Kit, at: Vec2, ry: number, flag: number): void {
  k.cyl(0.16, 0.2, 0.3, IRON, { ...at }, 8);
  k.cyl(0.05, 0.07, 2.5, IRON, { ...at, y: 0.3 }, 6);
  k.cyl(0.16, 0.08, 0.1, IRON, { ...at, y: 2.75 }, 8);
  k.ball(0.21, mix(P.yellow, WHITE, 0.55), { ...at, y: 3.0 }, 1);
  k.cone(0.2, 0.16, IRON, { ...at, y: 3.16 }, 8);
  const g = new Kit();
  g.box(0.06, 0.05, 0.75, IRON, { z: 0.36, y: 2.5 });
  g.box(0.03, 1.05, 0.56, flag, { z: 0.4, y: 1.42 });
  g.box(0.034, 0.14, 0.56, WHITE, { z: 0.4, y: 1.6 });
  g.add(new THREE.ConeGeometry(0.28, 0.24, 4), flag, { z: 0.4, y: 1.31, rx: Math.PI, sx: 0.06 });
  k.raw(g.build(), { ...at, ry });
}

// ─── Fountains (origin on the plaza, radius `r`) ───────────────────────────────────────────

const WATER = Z.pool.num;
const SPRAY = mix(WATER, WHITE, 0.55);

/** The basin every fountain stands in. */
function basin(k: Kit, r: number, sides: number, rim: number): void {
  k.cyl(r * 0.96, r, 0.6, STONE, { y: -0.02 }, sides);
  k.cyl(r, r, 0.16, rim, { y: 0.56 }, sides);
  k.cyl(r * 0.86, r * 0.86, 0.03, WATER, { y: 0.71 }, sides);
}

/** An arc of water from height `y0` at `r0` out to the pool at `r1`. */
function jet(k: Kit, a: number, r0: number, y0: number, r1: number, up: number, w = 0.07): void {
  const n = 6;
  const at = (t: number): [number, number] => [
    r0 + (r1 - r0) * t,
    y0 + (0.74 - y0) * t + up * 4 * t * (1 - t),
  ];
  for (let i = 0; i < n; i++) {
    const [ra, ya] = at(i / n);
    const [rb, yb] = at((i + 1) / n);
    const len = Math.hypot(rb - ra, yb - ya);
    k.cyl(
      w,
      w * 0.9,
      len + 0.04,
      SPRAY,
      {
        x: Math.sin(a) * ra,
        z: Math.cos(a) * ra,
        y: ya,
        ry: a,
        rx: Math.atan2(rb - ra, yb - ya),
      },
      5,
    );
  }
  k.ball(w * 2.4, WHITE, { x: Math.sin(a) * r1, z: Math.cos(a) * r1, y: 0.76, sy: 0.45 }, 0);
}

/** Four stone animals, one facing each biome, round a column with a globe on top. */
function animalFountain(k: Kit, r: number, map: MapDef): void {
  basin(k, r, 8, mix(Z.padlock.num, WHITE, 0.15));
  k.cyl(0.62, 0.78, 1.0, STONE, { y: 0.68 }, 8);
  k.cyl(0.95, 0.8, 0.18, WHITE, { y: 1.68 }, 8);
  k.cyl(0.36, 0.46, 1.1, STONE, { y: 1.86 }, 8);
  k.cyl(0.6, 0.45, 0.14, WHITE, { y: 2.96 }, 8);
  k.ball(0.55, Z.waterDeep.num, { y: 3.6 }, 2);
  k.add(new THREE.TorusGeometry(0.66, 0.045, 4, 18), P.gold, { y: 3.6, rx: 0.4 });
  for (const [x, y, z, s] of [
    [0.22, 3.82, 0.36, 0.22],
    [-0.34, 3.62, 0.3, 0.2],
    [0.1, 3.5, -0.46, 0.26],
    [-0.2, 3.95, -0.26, 0.2],
  ] as const)
    k.ball(s, Z.grass.num, { x, y, z, sy: 0.9 }, 0);
  const guard: Record<BiomeId, [SpeciesId, number]> = {
    jungle: ['gorilla', 0.82],
    arctic: ['penguin', 1.35],
    desert: ['tortoise', 1.25],
    savannah: ['lion', 0.74],
  };
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * TAU;
    const [id, s] = guard[biomeToward(map, a)];
    const rr = r * 0.56;
    const at = { x: Math.sin(a) * rr, z: Math.cos(a) * rr };
    k.cyl(0.6, 0.68, 0.42, STONE, { ...at, y: 0.6 }, 8);
    statue(k, id, mix(Z.stone.num, WHITE, 0.12), { ...at, y: 1.0, ry: a, s });
    jet(k, a + TAU / 8, 0.9, 1.75, r * 0.72, 0.28);
  }
}

// ─── The plaza ─────────────────────────────────────────────────────────────────────────────

/** The fountain alone (it blocks cameras; the rest of the plaza doesn't). */
export function fountainGeometry(map: MapDef): THREE.BufferGeometry {
  const { center, height, fountainRadius } = map.plaza;
  const k = new Kit();
  animalFountain(k, fountainRadius, map);
  const g = share(dropUndersides(k.build()));
  g.translate(center.x, height, center.z);
  return g;
}

/**
 * Paving (into `b`) and everything round the edge (returned; null when the plaza has no ledge). The
 * floor is a compass: each quarter is tinted toward its biome, a pale star points down the ramps,
 * and the lamp posts fly the biome's banner.
 */
export function dressPlaza(map: MapDef, b: GeoBuilder): THREE.BufferGeometry | null {
  const { center, height, fountainRadius: fr } = map.plaza;
  const e = edge(map);
  const rings = Array.from({ length: 9 }, (_, i) => fr + 0.1 + ((9.7 - fr) * i) / 8);
  const pale = (a: number): number => mix(TONES[biomeToward(map, a)].accent, Z.plaza.num, 0.74);
  pave(map, b, e, rings, 1.0, mix(Z.stone.num, Z.plaza.num, 0.25), (k, i, _n, a) => {
    if (k === 0 || k === 5) return mix(Z.padlock.num, Z.plaza.num, 0.45);
    const off = Math.abs(Math.sin(2 * a));
    if (k < 5 && off < 0.62 - k * 0.12) return mix(Z.plaza.num, WHITE, 0.6);
    return i % 2 ? pale(a) : mix(pale(a), WHITE, 0.22);
  });

  const k = new Kit();
  const at = (a: number, out = 0): Vec2 => {
    const r = e.at(a) + out;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r };
  };
  for (const [from, to] of e.spans) {
    const mid = (from + to) / 2;
    const accent = TONES[biomeToward(map, mid)].accent;
    const post = 0.3 / e.at(mid);
    const steps = 3;
    const turn = (i: number): number => from + post + ((to - from - 2 * post) * i) / steps;
    for (let i = 0; i < steps; i++) {
      railings(k, at(turn(i)), at(turn(i + 1)), 1.05);
      if (i) k.box(0.1, 1.2, 0.1, IRON, { ...at(turn(i)), ry: turn(i) });
    }
    for (const a of [from + post * 0.5, to - post * 0.5]) lamp(k, at(a), a, accent);
    // A planter hangs on the water side, between the lamps.
    const p = { ...at(mid, 0.28), ry: mid };
    k.box(1.5, 0.34, 0.4, accent, { ...p, y: 0.4 });
    k.box(1.56, 0.07, 0.46, WHITE, { ...p, y: 0.72 });
    blooms(k, 1.5, 0.44, 0.78, p, [WHITE, P.yellow]);
  }
  if (k.empty) return null;
  const g = share(dropUndersides(k.build()));
  g.translate(center.x, height, center.z);
  return g;
}
