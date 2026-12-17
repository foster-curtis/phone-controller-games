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
import { SPECIES, type SpeciesId } from './animals';
import { dropUndersides, INK, mix, reach, share, TAU, TONES, WHITE } from './common';

const Z = theme.zoo;

/** The designs on offer; `garden` is the default until one is picked. */
export type PlazaStyle = 'garden' | 'compass' | 'fair';
export const PLAZA_STYLES: readonly PlazaStyle[] = ['garden', 'compass', 'fair'];

const IRON = mix(INK, Z.gate.num, 0.35);
const STONE = mix(Z.stone.num, WHITE, 0.25);
const CREAM = mix(Z.plaza.num, Z.sand.num, 0.3);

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

/** Iron railings between two points: posts, rails and spear-topped bars. */
function railings(k: Kit, a: Vec2, b: Vec2, high: number, tips: number, hoops: boolean): void {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const ry = Math.atan2(b.x - a.x, b.z - a.z);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ry };
  for (const y of [0.14, high - 0.16]) k.box(0.05, 0.05, len, IRON, { ...mid, y });
  const n = Math.max(2, Math.round(len / 0.27));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const at = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    k.box(0.035, high - 0.04, 0.035, IRON, { ...at, ry });
    if (hoops) {
      if (i % 2)
        k.add(new THREE.TorusGeometry(0.13, 0.022, 3, 6, Math.PI), IRON, {
          ...at,
          y: high - 0.03,
          ry: ry + Math.PI / 2,
        });
    } else k.cone(0.05, 0.14, tips, { ...at, y: high - 0.05, ry }, 4);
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

const FLOWERS = [P.yellow, WHITE, Z.desertAccent.num] as const;

/** A stone urn of flowers on a pillar. */
function urn(k: Kit, at: Vec2, ry: number): void {
  k.box(0.46, 0.95, 0.46, STONE, { ...at, ry });
  k.box(0.58, 0.12, 0.58, WHITE, { ...at, ry, y: 0.95 });
  k.cyl(0.12, 0.2, 0.14, STONE, { ...at, y: 1.07 }, 8);
  k.cyl(0.33, 0.14, 0.34, STONE, { ...at, y: 1.19 }, 9);
  k.cyl(0.37, 0.37, 0.07, WHITE, { ...at, y: 1.5 }, 9);
  blooms(k, 0.82, 0.82, 1.6, { ...at, ry }, FLOWERS);
}

/** An iron lamp post with a warm globe; `flag` hangs a biome's banner on it. */
function lamp(k: Kit, at: Vec2, ry: number, flag?: number): void {
  k.cyl(0.16, 0.2, 0.3, IRON, { ...at }, 8);
  k.cyl(0.05, 0.07, 2.5, IRON, { ...at, y: 0.3 }, 6);
  k.cyl(0.16, 0.08, 0.1, IRON, { ...at, y: 2.75 }, 8);
  k.ball(0.21, mix(P.yellow, WHITE, 0.55), { ...at, y: 3.0 }, 1);
  k.cone(0.2, 0.16, IRON, { ...at, y: 3.16 }, 8);
  if (flag === undefined) return;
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

/** Three stone bowls, each spilling into the next, in a ring of flowers. */
function tieredFountain(k: Kit, r: number): void {
  basin(k, r, 16, WHITE);
  let y = 0.7;
  for (const [bowl, stem, h] of [
    [r * 0.6, 0.3, 0.75],
    [r * 0.38, 0.2, 0.75],
    [r * 0.2, 0.13, 0.6],
  ] as const) {
    k.cyl(stem * 0.8, stem * 1.25, h, STONE, { y }, 8);
    y += h;
    k.cyl(bowl, bowl * 0.35, 0.26, STONE, { y: y - 0.06 }, 14);
    k.cyl(bowl * 1.04, bowl * 1.04, 0.07, WHITE, { y: y + 0.2 }, 14);
    k.cyl(bowl * 0.9, bowl * 0.9, 0.02, WATER, { y: y + 0.26 }, 14);
    const n = Math.round(bowl * 8);
    const drop = y + 0.2 - (bowl > r * 0.5 ? 0.72 : y - h + 0.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const p = { x: Math.sin(a) * bowl * 1.06, z: Math.cos(a) * bowl * 1.06 };
      k.cyl(0.03, 0.05, drop, SPRAY, { ...p, y: y + 0.22 - drop }, 4);
    }
    y += 0.22;
  }
  k.cone(0.13, 0.6, SPRAY, { y }, 6);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    blooms(
      k,
      0.62,
      0.34,
      0.78,
      { x: Math.sin(a) * (r - 0.17), z: Math.cos(a) * (r - 0.17), ry: a },
      FLOWERS,
    );
  }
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
    jungle: ['gorilla', 1.0],
    arctic: ['penguin', 1.25],
    desert: ['tortoise', 1.35],
    savannah: ['lion', 0.82],
  };
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * TAU;
    const [id, s] = guard[biomeToward(map, a)];
    const rr = r * 0.56;
    const at = { x: Math.sin(a) * rr, z: Math.cos(a) * rr };
    k.cyl(0.52, 0.6, 0.42, STONE, { ...at, y: 0.6 }, 8);
    const carve = (part: (g: Kit) => void, color: number): THREE.BufferGeometry => {
      const g = new Kit();
      part(g);
      const geo = g.build();
      const col = geo.getAttribute('color');
      const tint = new THREE.Color(color);
      const own = new THREE.Color();
      // Carved in one stone; only the dark features stay a shade deeper.
      const deep = new THREE.Color(mix(color, INK, 0.4));
      for (let v = 0; v < col.count; v++) {
        own.fromBufferAttribute(col, v);
        const use =
          own.r + own.g + own.b < 0.06 && id !== 'penguin' && id !== 'gorilla' ? deep : tint;
        col.setXYZ(v, use.r, use.g, use.b);
      }
      return geo;
    };
    const tone = mix(Z.stone.num, WHITE, 0.08);
    const figure = new Kit();
    figure.raw(carve(SPECIES[id].body, tone));
    const [nx, ny, nz] = SPECIES[id].neck;
    figure.raw(carve(SPECIES[id].head, mix(tone, WHITE, 0.18)), { x: nx, y: ny, z: nz });
    k.raw(figure.build(), { ...at, y: 1.0, ry: a, s });
    jet(k, a + TAU / 8, 0.9, 1.75, r * 0.72, 0.28);
  }
}

/** A wide toy-town bowl with a giant golden banana: the monkey's favorite. */
function bananaFountain(k: Kit, r: number): void {
  basin(k, r, 12, P.yellow);
  k.cyl(0.34, 0.6, 1.1, WHITE, { y: 0.7 }, 8);
  k.cyl(1.1, 0.4, 0.4, STONE, { y: 1.75 }, 12);
  k.cyl(1.16, 1.16, 0.1, P.yellow, { y: 2.13 }, 12);
  k.cyl(1.0, 1.0, 0.03, WATER, { y: 2.21 }, 12);
  for (let i = 0; i < 12; i++) jet(k, (i / 12) * TAU, 1.12, 2.15, r * 0.74, 0.3);
  const gold = P.gold;
  const g = new Kit();
  g.add(new THREE.TorusGeometry(1.0, 0.27, 6, 10, 1.9), gold, { rz: -Math.PI / 2 - 0.95 });
  for (const s of [-1, 1]) {
    const a = -Math.PI / 2 + s * 0.95;
    g.ball(0.27, gold, { x: Math.cos(a), y: Math.sin(a), sx: 0.9 }, 1);
    g.cyl(
      0.07,
      0.11,
      0.3,
      Z.woodDark.num,
      { x: Math.cos(a) * 1.02, y: Math.sin(a) * 1.0 + 0.16, rz: -s * 0.4 },
      6,
    );
  }
  k.raw(g.build(), { y: 3.55, ry: 0.5, rz: 0.3 });
  k.ball(0.3, WHITE, { y: 2.35, sy: 0.6 }, 1);
}

// ─── The plaza ─────────────────────────────────────────────────────────────────────────────

/** The fountain alone (it blocks cameras; the rest of the plaza doesn't). */
export function fountainGeometry(map: MapDef, style: PlazaStyle = 'garden'): THREE.BufferGeometry {
  const { center, height, fountainRadius: r } = map.plaza;
  const k = new Kit();
  if (style === 'garden') tieredFountain(k, r);
  else if (style === 'compass') animalFountain(k, r, map);
  else bananaFountain(k, r);
  const g = share(dropUndersides(k.build()));
  g.translate(center.x, height, center.z);
  return g;
}

/** Paving (into `b`) and everything round the edge (returned; empty when the plaza has no ledge). */
export function dressPlaza(
  map: MapDef,
  b: GeoBuilder,
  style: PlazaStyle = 'garden',
): THREE.BufferGeometry | null {
  const { center, height, fountainRadius: fr } = map.plaza;
  const e = edge(map);
  const rings = (n: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => fr + 0.1 + ((9.7 - fr) * i) / n);

  if (style === 'garden') {
    const sage = mix(Z.hedge.num, Z.plaza.num, 0.62);
    const warm = [CREAM, mix(CREAM, WHITE, 0.35), mix(CREAM, Z.path.num, 0.22)];
    pave(map, b, e, rings(8), 0.95, mix(Z.stone.num, Z.plaza.num, 0.3), (k, i) =>
      k === 1 || k === 6 ? sage : warm[((i * 7 + k * 3) % 5) % 3]!,
    );
  } else if (style === 'compass') {
    const pale = (a: number): number => mix(TONES[biomeToward(map, a)].accent, Z.plaza.num, 0.74);
    pave(map, b, e, rings(8), 1.0, mix(Z.stone.num, Z.plaza.num, 0.25), (k, i, _n, a) => {
      if (k === 0 || k === 5) return mix(Z.padlock.num, Z.plaza.num, 0.45);
      // A star's points reach out between the biomes, along the ramps.
      const off = Math.abs(Math.sin(2 * a));
      if (k < 5 && off < 0.62 - k * 0.12) return mix(Z.plaza.num, WHITE, 0.6);
      return i % 2 ? pale(a) : mix(pale(a), WHITE, 0.22);
    });
  } else {
    pave(map, b, e, rings(6), 1.3, mix(Z.wood.num, Z.plaza.num, 0.55), (k, i) => {
      if (k === 5) return i % 2 ? mix(P.yellow, Z.plaza.num, 0.35) : WHITE;
      return (i + k) % 2 ? mix(Z.plaza.num, WHITE, 0.65) : mix(Z.roof.num, Z.plaza.num, 0.68);
    });
  }

  const k = new Kit();
  const at = (a: number, out = 0): Vec2 => {
    const r = e.at(a) + out;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r };
  };
  for (const [from, to] of e.spans) {
    const mid = (from + to) / 2;
    const accent = TONES[biomeToward(map, mid)].accent;
    const steps = 3;
    const post = 0.3 / e.at(mid);
    for (let i = 0; i < steps; i++) {
      const a = from + post + ((to - from - 2 * post) * i) / steps;
      const z = from + post + ((to - from - 2 * post) * (i + 1)) / steps;
      railings(
        k,
        at(a),
        at(z),
        style === 'fair' ? 0.85 : 1.05,
        style === 'garden' ? P.gold : IRON,
        style === 'fair',
      );
      const m = (a + z) / 2;
      // Flower boxes hang on the water side of the railings.
      if (style === 'garden' || (style === 'fair' && i !== 1)) {
        const p = { ...at(m, 0.3), ry: m };
        k.box(0.95, 0.3, 0.36, style === 'garden' ? Z.woodDark.num : WHITE, { ...p, y: 0.42 });
        blooms(k, 0.95, 0.42, 0.74, p, style === 'garden' ? FLOWERS : [P.yellow, WHITE]);
      }
      if (i) k.box(0.1, 1.2, 0.1, IRON, { ...at(a), ry: a });
    }
    for (const a of [from + post * 0.5, to - post * 0.5]) {
      if (style === 'garden') urn(k, at(a), a);
      else if (style === 'compass') lamp(k, at(a), a, accent);
      else {
        // Ball topiary in a painted tub, with a bunting pole behind.
        const p = at(a, 0.05);
        k.cyl(0.32, 0.25, 0.5, accent, { ...p }, 9);
        k.cyl(0.35, 0.35, 0.08, WHITE, { ...p, y: 0.48 }, 9);
        k.cyl(0.05, 0.06, 0.5, Z.woodDark.num, { ...p, y: 0.5 }, 5);
        k.ball(0.38, Z.foliage.num, { ...p, y: 1.2 });
        k.ball(0.22, Z.foliageDark.num, { ...p, y: 1.68 }, 1);
        k.cyl(0.05, 0.06, 3.0, WHITE, { ...at(a, 0.42), y: -0.4 }, 6);
        k.ball(0.11, P.gold, { ...at(a, 0.42), y: 2.65 }, 1);
      }
    }
    if (style === 'compass') {
      // A planter in the middle of each stretch, between the lamps.
      const p = { ...at(mid, 0.28), ry: mid };
      k.box(1.5, 0.34, 0.4, accent, { ...p, y: 0.4 });
      k.box(1.56, 0.07, 0.46, WHITE, { ...p, y: 0.72 });
      blooms(k, 1.5, 0.44, 0.78, p, [WHITE, P.yellow]);
    }
    if (style === 'fair') {
      // Bunting between the two poles, in the four biomes' colors.
      const [p0, p1] = [at(from + post * 0.5, 0.42), at(to - post * 0.5, 0.42)];
      const n = 9;
      const ry = Math.atan2(p1.x - p0.x, p1.z - p0.z);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const y = 2.5 - 0.55 * 4 * t * (1 - t);
        const p = { x: p0.x + (p1.x - p0.x) * t, z: p0.z + (p1.z - p0.z) * t, ry };
        k.box(0.025, 0.025, Math.hypot(p1.x - p0.x, p1.z - p0.z) / n + 0.04, WHITE, {
          ...p,
          y,
          rx: (t - 0.5) * -0.9,
        });
        k.add(new THREE.ConeGeometry(0.2, 0.36, 4), TONES[BIOME_IDS[i % 4]!].accent, {
          ...p,
          y: y - 0.17,
          rx: Math.PI,
          sx: 0.08,
        });
      }
    }
  }
  if (k.empty) return null;
  const g = share(dropUndersides(k.build()));
  g.translate(center.x, height, center.z);
  return g;
}
