// Dressed zoo blocks (SPEC §6.5 "Landmarks and dressing", §6.17): each silhouette kind from the block
// name list (src/content/maps/names.ts) gets a builder that fills the block's own footprint. Looks
// only: outlines, floors and kiosk footprints come from the map and never change here. A kind
// without a builder keeps its block-out. One geometry per block, so it culls and fades on its own.
import * as THREE from 'three';
import type { Block, MapDef } from '../../../content/maps/types';
import { heightAt, type Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import { GeoBuilder } from '../blockout/mesh';
import { centroid, inset } from '../blockout/poly';
import { Kit, PALETTE as P } from '../kit';

const Z = theme.zoo;
const TAU = Math.PI * 2;

/** A token mixed toward another color: every shade here stays in the brand palette's family. */
export function mix(a: number, b: number, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}
const WHITE = P.white;
const INK = theme.color.brandInk.num;

/** Scene shades per biome, derived from the brand tokens. */
export const TONES = {
  jungle: {
    ground: mix(Z.grass.num, Z.jungleAccent.num, 0.15),
    accent: Z.jungleAccent.num,
    rock: mix(Z.stoneDark.num, Z.jungleAccent.num, 0.28),
    rockLight: mix(Z.stone.num, Z.grassDark.num, 0.3),
    wall: Z.wood.num,
    wallTop: Z.woodDark.num,
  },
  arctic: {
    ground: mix(Z.arcticGround.num, Z.arcticAccent.num, 0.1),
    accent: Z.arcticAccent.num,
    rock: mix(Z.sky.num, Z.water.num, 0.45),
    rockLight: mix(Z.sky.num, WHITE, 0.25),
    wall: mix(Z.sky.num, Z.arcticAccent.num, 0.45),
    wallTop: WHITE,
  },
  desert: {
    ground: mix(Z.sand.num, Z.desertAccent.num, 0.22),
    accent: Z.desertAccent.num,
    rock: mix(Z.desertAccent.num, INK, 0.12),
    rockLight: mix(Z.desertAccent.num, Z.sand.num, 0.4),
    wall: mix(Z.roof.num, Z.sand.num, 0.35),
    wallTop: mix(Z.roof.num, INK, 0.12),
  },
  savannah: {
    ground: mix(Z.savannahAccent.num, Z.path.num, 0.45),
    accent: Z.savannahAccent.num,
    rock: mix(Z.stoneDark.num, Z.wood.num, 0.45),
    rockLight: mix(Z.stone.num, Z.sand.num, 0.35),
    wall: mix(Z.stone.num, Z.wood.num, 0.3),
    wallTop: Z.woodDark.num,
  },
} as const;

/** How high the raised ground behind an enclosure's low wall stands over the block's floor (m). */
export const PEN_GROUND_M = 0.5;
const WALL_M = 0.9;

type Pt = { x: number; z: number };

/** Everything a builder needs, in the block's own frame: origin at its centroid, y = its floor. */
interface Ctx {
  k: Kit;
  b: GeoBuilder;
  block: Block;
  /** The outline around the origin. */
  outline: Vec2[];
  /** Lowest side of the block, relative to its floor. */
  y0: number;
  tone: (typeof TONES)[keyof typeof TONES];
  /** Unit vector from the plaza out through the block, and its yaw. */
  out: Pt;
  yaw: number;
  rnd: () => number;
  /** A point at angle `a` (0 = outward), `f` of the way from the middle to the outline. */
  at: (a: number, f: number) => Pt;
}

function hash(s: string): number {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 2147483647;
  return h || 1;
}

/** Distance from the origin to the outline along a direction. */
function reach(pts: readonly Vec2[], dx: number, dz: number): number {
  let best = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j]!;
    const e = pts[i]!;
    const ex = e.x - a.x;
    const ez = e.z - a.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = (a.x * ez - a.z * ex) / det;
    const u = (a.x * dz - a.z * dx) / det;
    if (t > best && u >= -1e-6 && u <= 1 + 1e-6) best = t;
  }
  return best;
}

/** Points every `step` meters along an outline, with the yaw of the edge there. */
function along(pts: readonly Vec2[], step: number): { p: Pt; yaw: number }[] {
  const out: { p: Pt; yaw: number }[] = [];
  let total = 0;
  const len = (i: number) => {
    const a = pts[i]!;
    const e = pts[(i + 1) % pts.length]!;
    return Math.hypot(e.x - a.x, e.z - a.z);
  };
  for (let i = 0; i < pts.length; i++) total += len(i);
  const n = Math.max(3, Math.round(total / step));
  let i = 0;
  let s = 0;
  for (let q = 0; q < n; q++) {
    const want = (q / n) * total;
    while (i < pts.length - 1 && s + len(i) < want) s += len(i++);
    const a = pts[i]!;
    const e = pts[(i + 1) % pts.length]!;
    const t = len(i) > 1e-6 ? (want - s) / len(i) : 0;
    out.push({
      p: { x: a.x + (e.x - a.x) * t, z: a.z + (e.z - a.z) * t },
      yaw: Math.atan2(e.x - a.x, e.z - a.z),
    });
  }
  return out;
}

/** A step between two versions of the outline: sides, and the flat rim between them. */
/** A hair outside the outline, so a raised block's side never fights the ledge face behind it. */
const SKIN = 1.01;

function tier(c: Ctx, f0: number, f1: number, y0: number, y1: number, side: number, rim: number) {
  const lo = inset(c.outline, f0);
  const hi = inset(c.outline, f1);
  for (let i = 0, j = lo.length - 1; i < lo.length; j = i++) {
    c.b.wall(lo[j]!, lo[i]!, y0, y0, y1, y1, side);
    const q = (p: Vec2, y: number) => ({ x: p.x, y, z: p.z });
    c.b.quad(q(lo[j]!, y1), q(lo[i]!, y1), q(hi[i]!, y1), q(hi[j]!, y1), rim);
  }
}

/** The low wall, its coping and the raised ground every enclosure shares. */
function pen(c: Ctx, pool?: { a: number; f: number; r: number }): void {
  const t = c.tone;
  tier(c, SKIN, 0.9, c.y0, WALL_M, t.wall, t.wallTop);
  const inner = inset(c.outline, 0.9);
  for (let i = 0, j = inner.length - 1; i < inner.length; j = i++)
    c.b.wall(inner[j]!, inner[i]!, 0, 0, WALL_M, WALL_M, t.wall);
  c.b.flat(inner, PEN_GROUND_M, t.ground);
  if (pool) {
    const p = c.at(pool.a, pool.f);
    c.k.cyl(pool.r * 1.15, pool.r * 1.2, 0.05, t.rockLight, { ...p, y: PEN_GROUND_M }, 11);
    c.k.cyl(pool.r, pool.r, 0.03, Z.water.num, { ...p, y: PEN_GROUND_M + 0.04 }, 11);
  }
}

/** A natural landmark's foot: two organic steps that fill the footprint. */
function mound(c: Ctx, side: number, top: number, h = 0.8): void {
  tier(c, SKIN, 0.86, c.y0, h * 0.6, side, top);
  c.b.prism(inset(c.outline, 0.86), h * 0.5, h, side, top);
}

/** A chunky boulder: a low-detail ball, squashed and turned. */
function rock(c: Ctx, p: Pt, y: number, r: number, color: number, sy = 0.8): void {
  c.k.ball(r, color, { ...p, y, sy, ry: c.rnd() * TAU, rx: (c.rnd() - 0.5) * 0.4 }, 0);
}

/** A broad tropical leaf pair bent over its spine, drooping from its root. */
function leafFan(c: Ctx, p: Pt, y: number, n: number, len: number, color: number, droop = 0.5) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + c.rnd() * 0.4;
    const g = new THREE.ConeGeometry(len * 0.24, len, 4);
    g.scale(1, 1, 0.3);
    g.translate(0, len / 2, 0);
    c.k.add(g, i % 2 ? color : mix(color, WHITE, 0.14), {
      ...p,
      y,
      ry: a,
      rx: Math.PI / 2 - droop + c.rnd() * 0.25,
    });
  }
}

// ─── Jungle ────────────────────────────────────────────────────────────────────────────────

function gorillaGrove(c: Ctx): void {
  pen(c);
  for (const { p, yaw } of along(inset(c.outline, 0.95), 1.15)) {
    c.k.cyl(0.11, 0.12, 1.22, Z.woodDark.num, { ...p }, 6);
    c.k.cyl(0.125, 0.125, 0.07, Z.vineLight.num, { ...p, y: 0.98, ry: yaw }, 6);
  }
  // The core: a mossy boulder carved like a gorilla's head and shoulders, facing the plaza.
  const t = c.tone;
  const g = new Kit();
  const stone = t.rock;
  const pale = mix(t.rockLight, WHITE, 0.15);
  g.ball(1.55, stone, { y: 1.0, sx: 1.2, sy: 0.95, sz: 0.85 }); // shoulders
  g.ball(1.12, stone, { y: 2.75, sx: 0.98, sy: 1.08, sz: 0.92 }); // head
  g.ball(0.62, stone, { y: 3.8, z: -0.12, sx: 0.85, sy: 0.75, sz: 1.1 }, 1); // crest
  g.box(1.65, 0.34, 0.5, mix(stone, INK, 0.2), { y: 2.95, z: 0.78, rx: 0.12 }); // brow
  g.ball(0.62, pale, { y: 2.2, z: 0.78, sx: 1.15, sy: 0.82, sz: 0.75 }, 1); // muzzle
  for (const s of [-1, 1]) {
    g.ball(0.17, INK, { x: s * 0.36, y: 2.78, z: 0.98 }, 0); // eye hollows
    g.ball(0.1, INK, { x: s * 0.15, y: 2.42, z: 1.2 }, 0); // nostrils
    g.ball(0.3, stone, { x: s * 1.08, y: 2.75, sx: 0.5 }, 0); // ears
    g.ball(0.68, stone, { x: s * 1.45, y: 0.9, z: 0.25, sy: 1.15 }, 1); // arms
  }
  g.box(0.72, 0.07, 0.1, INK, { y: 1.98, z: 1.2 }); // mouth
  g.ball(0.66, Z.foliage.num, { y: 4.1, z: -0.2, sy: 0.4 }, 1); // moss cap
  g.ball(0.5, Z.foliageDark.num, { x: -1.2, y: 1.95, z: -0.2, sy: 0.4 }, 1);
  c.k.raw(g.build(), { y: 0.35, ry: c.yaw + Math.PI, s: 0.86 });
  for (const [a, f] of [
    [0.4, 0.66],
    [-0.5, 0.7],
    [2.1, 0.72],
  ] as const)
    leafFan(c, c.at(a, f), PEN_GROUND_M, 7, 1.0, Z.foliageDark.num, 0.75);
}

function kapokRoots(c: Ctx): void {
  mound(c, mix(Z.woodDark.num, Z.jungleAccent.num, 0.25), Z.grassDark.num, 0.75);
  const bark = mix(Z.wood.num, Z.stone.num, 0.35);
  const barkDark = mix(bark, Z.woodDark.num, 0.45);
  c.k.cyl(0.75, 1.35, 5.2, bark, { y: 0.3 }, 9);
  // Buttress roots: tall fins that run from the trunk to the footprint's edge.
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2;
    const p = c.at(a, 1);
    const len = Math.hypot(p.x, p.z) * 0.95;
    const ry = Math.atan2(p.x, p.z);
    const s = new THREE.Shape();
    s.moveTo(0.3, 0);
    s.lineTo(len, 0);
    s.lineTo(len, 0.5);
    s.quadraticCurveTo(len * 0.42, 0.9, 0.55, 3.1);
    s.lineTo(0.3, 3.1);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: false, curveSegments: 5 });
    g.translate(0, 0, -0.17);
    g.rotateY(-Math.PI / 2); // along +z
    c.k.add(g, i % 2 ? bark : barkDark, { y: 0.25, ry });
  }
  // A flat, layered canopy.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    c.k.ball(1.25, i % 2 ? Z.foliage.num : Z.foliageDark.num, {
      x: Math.cos(a) * 1.6,
      z: Math.sin(a) * 1.6,
      y: 5.2 + (i % 3) * 0.25,
      sy: 0.6,
    });
  }
  c.k.ball(1.7, Z.foliage.num, { y: 5.95, sy: 0.55 });
  for (const a of [0.9, 2.6, 4.4])
    c.k.cyl(0.04, 0.04, 2.6, Z.vine.num, { x: Math.cos(a) * 2, z: Math.sin(a) * 2, y: 2.4 }, 4);
}

// ─── Arctic ────────────────────────────────────────────────────────────────────────────────

/** A leaning ice crystal. */
function shard(c: Ctx, p: Pt, y: number, r: number, h: number, color: number, lean = 0.15): void {
  const a = c.rnd() * TAU;
  c.k.cyl(r * 0.62, r, h * 0.72, color, { ...p, y, ry: a, rx: lean }, 5);
  const tip = new THREE.ConeGeometry(r * 0.62, h * 0.28, 5);
  tip.translate(0, h * 0.86, 0);
  c.k.add(tip, mix(color, WHITE, 0.55), { ...p, y, ry: a, rx: lean });
}

function penguinPoint(c: Ctx): void {
  pen(c, { a: 2.75, f: 0.62, r: 1.0 });
  for (const { p, yaw } of along(inset(c.outline, 0.95), 0.95))
    c.k.box(0.3, 0.3, 0.62, c.rnd() > 0.5 ? WHITE : c.tone.rockLight, {
      ...p,
      y: WALL_M - 0.02,
      ry: yaw,
    });
  // The core: stacked floes the penguins hop up, with a peak and a flag on top.
  const t = c.tone;
  const floe = (r: number, y: number, h: number, dx: number, dz: number, ry: number) => {
    c.k.cyl(r * 0.96, r, h, t.rock, { x: dx, z: dz, y, ry }, 7);
    c.k.cyl(r * 0.98, r * 0.98, 0.16, WHITE, { x: dx, z: dz, y: y + h, ry }, 7);
  };
  floe(1.85, 0.4, 0.75, 0, 0, 0.2);
  floe(1.4, 1.25, 0.75, 0.15, -0.1, 0.9);
  floe(0.98, 2.1, 0.75, -0.05, 0.1, 0.4);
  shard(c, { x: 0, z: 0 }, 2.9, 0.62, 2.0, t.rockLight, 0.08);
  shard(c, { x: 0.75, z: 0.5 }, 1.9, 0.36, 1.3, t.rock, 0.2);
  shard(c, { x: -0.8, z: -0.35 }, 1.9, 0.34, 1.1, t.rock, -0.2);
}

function icicleGate(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, WHITE, 0.75);
  // The arch stands across the way out from the plaza, so it reads from both rings.
  const g = new Kit();
  const n = 9;
  const R = 2.0;
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * Math.PI;
    g.ball(
      0.78 + (i % 2) * 0.12,
      i % 2 ? t.rockLight : t.rock,
      {
        x: Math.cos(a) * R,
        y: 1.0 + Math.sin(a) * 2.6,
        sz: 1.25,
        ry: i,
      },
      0,
    );
    if (i > 0 && i < n - 1) {
      g.ball(
        0.6,
        WHITE,
        { x: Math.cos(a) * (R + 0.2), y: 1.55 + Math.sin(a) * 2.65, sy: 0.42, sz: 1.3 },
        0,
      );
      const len = 0.65 + ((i * 7) % 4) * 0.2;
      const ice = new THREE.ConeGeometry(0.15, len, 5);
      ice.rotateX(Math.PI);
      ice.translate(0, -len / 2, 0);
      for (const z of [-0.45, 0.4])
        g.add(ice.clone(), mix(t.rockLight, WHITE, 0.35), {
          x: Math.cos(a) * (R - 0.55),
          y: 0.75 + Math.sin(a) * 2.35,
          z: z + (i % 2) * 0.12,
        });
    }
  }
  c.k.raw(g.build(), { y: 0.3, ry: c.yaw });
  // Too low and too packed to look like a way through: ice fills the foot of the arch.
  shard(c, { x: 0, z: 0 }, 0.6, 0.5, 1.5, t.rock, 0.05);
  for (let i = 0; i < 9; i++)
    shard(c, c.at((i / 9) * TAU + 0.3, 0.72), 0.5, 0.32, 0.8 + c.rnd() * 0.7, t.rockLight, 0.2);
}

// ─── Desert ────────────────────────────────────────────────────────────────────────────────

function cactus(k: Kit, p: Pt, y: number, s: number, ry: number): void {
  const g = new Kit();
  const c = Z.hedge.num;
  const d = mix(c, Z.jungleAccent.num, 0.35);
  g.cyl(0.24, 0.27, 1.7, c, {}, 7);
  g.ball(0.24, c, { y: 1.7, sy: 0.8 }, 1);
  for (const [side, h, up] of [
    [1, 0.75, 0.65],
    [-1, 1.0, 0.5],
  ] as const) {
    g.cyl(0.14, 0.14, 0.45, d, { x: side * 0.15, y: h, rz: (-side * Math.PI) / 2 }, 6);
    g.cyl(0.14, 0.15, up, d, { x: side * 0.56, y: h - 0.05 }, 6);
    g.ball(0.15, d, { x: side * 0.56, y: h + up - 0.05 }, 0);
  }
  g.ball(0.12, P.yellow, { x: 0.05, y: 1.95 }, 0);
  k.raw(g.build(), { ...p, y, s, ry });
}

function tortoiseGarden(c: Ctx): void {
  pen(c);
  const t = c.tone;
  for (const { p, yaw } of along(inset(c.outline, 0.95), 1.3))
    c.k.box(0.34, 0.26, 0.55, t.wallTop, { ...p, y: WALL_M - 0.02, ry: yaw });
  // The core: a giant tortoise shell, with raised plates, on a sand ring.
  const shell = mix(Z.woodDark.num, Z.hedge.num, 0.25);
  const plate = mix(Z.hedge.num, Z.wood.num, 0.35);
  const skin = mix(Z.hedgeLight.num, Z.sand.num, 0.5);
  const g = new Kit();
  const R = 1.95;
  const H = 2.95;
  const dome = new THREE.SphereGeometry(1, 12, 5, 0, TAU, 0, Math.PI / 2);
  g.add(dome, shell, { sx: R, sy: H, sz: R });
  g.cyl(R * 1.08, R * 1.12, 0.34, mix(Z.sand.num, Z.wood.num, 0.45), {}, 12);
  const scute = (a: number, v: number, r: number) => {
    // A hexagon plate lying on the dome at polar angle v.
    const n = new THREE.Vector3(Math.sin(v) * Math.cos(a), Math.cos(v), Math.sin(v) * Math.sin(a));
    const at = new THREE.Vector3(n.x * R, n.y * H, n.z * R);
    const nrm = new THREE.Vector3(n.x / R, n.y / H, n.z / R).normalize();
    const hex = new THREE.CylinderGeometry(r * 0.78, r, 0.13, 6);
    hex.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm));
    g.add(hex, plate, { x: at.x, y: at.y, z: at.z });
  };
  scute(0, 0, 0.62);
  for (let i = 0; i < 6; i++) scute((i / 6) * TAU, 0.66, 0.62);
  for (let i = 0; i < 9; i++) scute((i / 9) * TAU + 0.2, 1.22, 0.6);
  // Its head and feet: a stone tortoise, looking toward the plaza.
  g.cyl(0.26, 0.34, 0.9, skin, { y: 0.42, z: 1.75, rx: 0.75 }, 7);
  g.ball(0.46, skin, { y: 1.2, z: 2.35, sz: 1.2, sy: 0.9 }, 1);
  for (const s of [-1, 1]) {
    g.ball(0.085, INK, { x: s * 0.27, y: 1.36, z: 2.66 }, 0);
    for (const z of [-1.35, 1.3]) g.ball(0.46, skin, { x: s * 1.5, y: 0.12, z, sy: 0.75 }, 0);
  }
  c.k.raw(g.build(), { y: 0.5, ry: c.yaw + Math.PI, s: 1 });
  cactus(c.k, c.at(0.4, 0.76), PEN_GROUND_M, 0.75, 1);
  cactus(c.k, c.at(-2.5, 0.74), PEN_GROUND_M, 0.6, 2);
  rock(c, c.at(2.3, 0.76), 0.6, 0.4, t.rock);
}

function redMesa(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.7);
  // Flat-topped bands of rock, each a little smaller and turned.
  const bands: [number, number, number][] = [
    [0.78, 1.15, t.rock],
    [0.72, 0.55, t.rockLight],
    [0.67, 1.15, mix(t.rock, INK, 0.12)],
    [0.62, 0.45, t.rockLight],
    [0.58, 1.1, t.rock],
  ];
  let y = 0.6;
  for (const [f, h, color] of bands) {
    c.b.prism(inset(c.outline, f), y, y + h, color, mix(color, WHITE, 0.12));
    y += h;
  }
  c.b.prism(inset(c.outline, 0.61), y, y + 0.3, t.rockLight, mix(t.rockLight, WHITE, 0.2));
  for (let i = 0; i < 8; i++)
    rock(c, c.at((i / 8) * TAU + c.rnd() * 0.4, 0.86), 0.65, 0.3 + c.rnd() * 0.35, t.rock, 0.75);
  cactus(c.k, c.at(1.2, 0.3), y + 0.28, 0.6, 0.6);
}

// ─── Savannah ──────────────────────────────────────────────────────────────────────────────

/** An acacia: a forked trunk under a wide, flat, two-layer crown. */
function acacia(c: Ctx, p: Pt, y: number, h: number, r: number): void {
  const a = c.rnd() * TAU;
  c.k.cyl(0.13, 0.22, h * 0.6, Z.woodDark.num, { ...p, y }, 6);
  for (const s of [-1, 1])
    c.k.cyl(0.07, 0.11, h * 0.48, Z.woodDark.num, { ...p, y: y + h * 0.55, ry: a, rz: s * 0.5 }, 5);
  const leaf = mix(Z.foliageDark.num, Z.savannahAccent.num, 0.25);
  c.k.cyl(r * 0.72, r, 0.42, leaf, { ...p, y: y + h * 0.95, ry: a }, 8);
  c.k.cyl(
    r * 0.4,
    r * 0.66,
    0.36,
    mix(leaf, Z.savannahAccent.num, 0.3),
    { ...p, y: y + h * 0.95 + 0.4, ry: a },
    8,
  );
}

function giraffeHeights(c: Ctx): void {
  pen(c);
  const t = c.tone;
  for (const { p, yaw } of along(inset(c.outline, 0.95), 1.25)) {
    c.k.box(0.17, 0.75, 0.17, Z.woodDark.num, { ...p, y: 0.6, ry: yaw });
    c.k.box(0.1, 0.12, 1.2, Z.wood.num, { ...p, y: 1.12, ry: yaw });
  }
  // The core: termite-red rocks under three tall acacias.
  rock(c, { x: 0, z: 0 }, 1.1, 1.55, t.rock, 0.95);
  rock(c, c.at(1.8, 0.32), 1.0, 1.0, t.rockLight, 0.9);
  rock(c, c.at(-1.4, 0.34), 0.95, 0.95, mix(t.rock, INK, 0.1), 0.9);
  acacia(c, { x: 0.1, z: 0 }, 1.6, 3.6, 1.75);
  acacia(c, c.at(2.0, 0.4), 0.5, 3.5, 1.2);
  acacia(c, c.at(-1.1, 0.42), 0.5, 3.0, 1.15);
  for (const a of [0.2, 1.2, 2.9, 4.2])
    for (let i = 0; i < 3; i++)
      c.k.cone(
        0.07,
        0.5 + c.rnd() * 0.25,
        Z.savannahAccent.num,
        {
          ...c.at(a + i * 0.07, 0.78),
          y: PEN_GROUND_M,
          rx: (i - 1) * 0.25,
        },
        4,
      );
}

function balancingRocks(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.75);
  const dark = mix(t.rock, INK, 0.12);
  rock(c, { x: 0, z: 0 }, 1.2, 1.75, t.rock, 0.75);
  c.k.ball(1.15, t.rockLight, { x: 0.15, y: 2.75, sy: 0.62, ry: 0.5, rz: 0.08 }, 1);
  c.k.ball(0.55, dark, { x: -0.05, y: 3.55, sy: 0.6, ry: 1.2 }, 1);
  c.k.ball(1.4, t.rock, { x: 0.12, y: 4.35, sy: 0.55, ry: 0.2, rz: -0.14 }, 1);
  const p = c.at(1.65, 0.6);
  rock(c, p, 1.0, 0.85, dark, 0.8);
  c.k.ball(0.75, t.rockLight, { ...p, y: 1.95, sy: 0.6, rz: 0.15 }, 1);
  const q = c.at(-1.6, 0.62);
  rock(c, q, 1.0, 0.95, t.rockLight, 0.85);
  c.k.ball(0.5, t.rock, { ...q, y: 2.0, sy: 0.65 }, 1);
  for (let i = 0; i < 7; i++)
    rock(c, c.at((i / 7) * TAU, 0.86), 0.6, 0.28 + c.rnd() * 0.25, i % 2 ? dark : t.rockLight);
}

// ─── Shop courts ───────────────────────────────────────────────────────────────────────────

/** Never a player color (cobalt, crimson, berry, sky, rose): those are the keepers' hats only. */
type Topper = (k: Kit) => void;

/** Giant goods on the kiosk roofs: what the court sells, readable from across a ring. */
const TOPPERS: Record<string, Topper[]> = {
  'market-stalls': [
    // A hand of bananas.
    (k) => {
      for (const i of [-1, 0, 1]) {
        const g = new THREE.TorusGeometry(0.75, 0.15, 6, 7, 1.9);
        k.add(g, i ? P.yellow : mix(P.yellow, WHITE, 0.25), {
          y: 0.95 + Math.abs(i) * 0.04,
          z: i * 0.24,
          rx: i * 0.28,
          rz: -Math.PI / 2 - 0.95,
        });
      }
      for (const s of [-1, 1]) k.ball(0.12, Z.woodDark.num, { x: s * 0.62, y: 0.55 }, 0);
      k.ball(0.17, Z.woodDark.num, { x: 0.66, y: 0.62, sz: 2 }, 0);
    },
    // A coconut with a straw.
    (k) => {
      k.ball(0.5, Z.woodDark.num, { y: 0.45 }, 1);
      k.cyl(0.36, 0.36, 0.06, WHITE, { y: 0.83 }, 9);
      k.cyl(0.04, 0.04, 0.7, P.yellow, { x: 0.12, y: 0.75, rz: -0.3 }, 5);
    },
    // A pineapple.
    (k) => {
      k.ball(0.42, mix(P.gold, Z.desertAccent.num, 0.3), { y: 0.5, sy: 1.35 }, 1);
      for (let i = 0; i < 6; i++)
        k.cone(0.13, 0.6, Z.foliageDark.num, { y: 0.95, ry: (i / 6) * TAU, rx: 0.45 }, 4);
    },
  ],
  'kiosk-row': [
    ...[mix(P.yellow, WHITE, 0.35), Z.pool.num].map((scoop): Topper => (k) => {
      const cone = new THREE.ConeGeometry(0.4, 0.95, 8);
      cone.rotateX(Math.PI);
      k.add(cone, Z.wood.num, { y: 0.45 });
      k.ball(0.46, scoop, { y: 1.05 }, 1);
      k.ball(0.36, WHITE, { y: 1.5 }, 1);
      k.ball(0.1, Z.desertAccent.num, { y: 1.88 }, 0);
    }),
    // An ice pop.
    (k) => {
      k.box(0.12, 0.45, 0.1, Z.path.num, {});
      k.box(0.6, 0.95, 0.26, Z.desertAccent.num, { y: 0.4 });
      k.cyl(0.3, 0.3, 0.26, Z.desertAccent.num, { y: 1.35, z: -0.13, rx: Math.PI / 2 }, 10);
    },
  ],
  'adobe-stalls': [
    (k) => cactus(k, { x: 0, z: 0 }, 0, 0.8, 0),
    // A taco.
    (k) => {
      for (const s of [-1, 1])
        k.cyl(0.6, 0.6, 0.08, P.gold, { y: 0.12, z: s * 0.17, rx: Math.PI / 2 + s * 0.2 }, 12);
      for (let i = 0; i < 5; i++)
        k.ball(
          0.16,
          i % 2 ? Z.desertAccent.num : Z.foliage.num,
          {
            x: Math.cos((i / 4) * Math.PI) * 0.5,
            y: 0.16 + Math.sin((i / 4) * Math.PI) * 0.52,
          },
          0,
        );
    },
    // A green chili.
    (k) => {
      const g = new THREE.ConeGeometry(0.25, 1.1, 7);
      k.add(g, Z.hedge.num, { y: 0.4, rz: 1.9 });
      k.ball(0.25, Z.hedge.num, { x: -0.5, y: 0.6 }, 1);
      k.cyl(0.05, 0.06, 0.3, Z.woodDark.num, { x: -0.6, y: 0.75, rz: 0.4 }, 5);
    },
  ],
  'safari-tents': [
    // A drink cup.
    (k) => {
      k.cyl(0.42, 0.3, 0.9, Z.desertAccent.num, {}, 10);
      k.cyl(0.46, 0.46, 0.1, WHITE, { y: 0.9 }, 10);
      k.cyl(0.04, 0.04, 0.55, WHITE, { x: 0.1, y: 0.95, rz: -0.25 }, 5);
    },
    // Popcorn.
    (k) => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        k.box(0.2, 0.75, 0.06, i % 2 ? WHITE : Z.desertAccent.num, {
          x: Math.sin(a) * 0.34,
          z: Math.cos(a) * 0.34,
          ry: a,
          rx: 0.12,
        });
      }
      for (let i = 0; i < 9; i++)
        k.ball(
          0.17,
          i % 3 ? mix(P.yellow, WHITE, 0.6) : P.yellow,
          {
            x: Math.cos(i * 2.4) * 0.07 * (i % 5),
            z: Math.sin(i * 2.4) * 0.07 * (i % 5),
            y: 0.8 + (i % 3) * 0.1,
          },
          0,
        );
    },
    // A hot dog.
    (k) => {
      for (const s of [-1, 1])
        k.ball(0.3, Z.path.num, { y: 0.3, z: s * 0.17, sx: 2.1, sy: 0.75, sz: 0.7 }, 1);
      k.ball(0.2, Z.desertAccent.num, { y: 0.42, sx: 3.7, sy: 0.85 }, 1);
      for (let i = -3; i <= 3; i++)
        k.box(0.17, 0.05, 0.06, P.yellow, { x: i * 0.16, y: 0.57, ry: i % 2 ? 0.6 : -0.6 });
    },
  ],
};

/** Kiosk heights over the court floor (m): the awning clears a keeper's hat. */
const KIOSK = { counter: 0.95, eave: 1.75, ridge: 2.2 } as const;

function court(c: Ctx): void {
  const t = c.tone;
  // Paving with a biome-color edge, flat on the ground: it's walkable.
  c.b.flat(c.outline, 0.03, mix(t.accent, Z.plaza.num, 0.35));
  c.b.flat(inset(c.outline, 0.93), 0.04, Z.plaza.num);
  const origin = centroid(c.block.outline);
  const toppers = TOPPERS[c.block.silhouette ?? ''] ?? [];
  c.block.kiosks.forEach((world, i) => {
    const quad = world.map((p) => ({ x: p.x - origin.x, z: p.z - origin.z }));
    const m = centroid(quad);
    const a = quad[0]!;
    const b = quad[1]!;
    const d = quad[3]!;
    const w = Math.hypot(b.x - a.x, b.z - a.z);
    const dep = Math.hypot(d.x - a.x, d.z - a.z);
    const ry = Math.atan2(-(b.z - a.z), b.x - a.x);
    const k = new Kit();
    k.box(w, KIOSK.counter - 0.1, dep, Z.wood.num);
    for (const s of [-1, 1]) {
      k.box(w * 0.86, 0.5, 0.05, t.accent, { y: 0.18, z: s * (dep / 2 - 0.01) });
      k.box(0.05, 0.5, dep * 0.86, t.accent, { y: 0.18, x: s * (w / 2 - 0.01) });
    }
    k.box(w + 0.04, 0.12, dep + 0.04, WHITE, { y: KIOSK.counter - 0.1 });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        k.box(0.1, KIOSK.eave - 0.9, 0.1, Z.woodDark.num, {
          x: sx * (w / 2 - 0.1),
          z: sz * (dep / 2 - 0.1),
          y: 0.9,
        });
    // The awning: a striped, two-sided roof with a scalloped hem.
    const n = 6;
    const ow = w + 0.5;
    const od = dep / 2 + 0.25;
    const rise = KIOSK.ridge - KIOSK.eave;
    const slope = Math.atan2(rise, od);
    for (let j = 0; j < n; j++) {
      const color = j % 2 ? WHITE : t.accent;
      const x = -ow / 2 + (j + 0.5) * (ow / n);
      for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(ow / n, 0.09, Math.hypot(rise, od));
        k.add(g, color, { x, y: (KIOSK.eave + KIOSK.ridge) / 2, z: (s * od) / 2, rx: s * slope });
        k.cyl(
          ow / n / 2,
          ow / n / 2,
          0.07,
          color,
          { x, y: KIOSK.eave - 0.02, z: s * od - 0.035, rx: Math.PI / 2 },
          8,
        );
      }
    }
    const top = new Kit();
    toppers[i % Math.max(1, toppers.length)]?.(top);
    if (!top.empty) k.raw(top.build(), { y: KIOSK.ridge - 0.08, s: 0.95 });
    c.k.raw(k.build(), { x: m.x, z: m.z, ry });
  });
}

// ─── Registry ──────────────────────────────────────────────────────────────────────────────

const DRESSERS: Readonly<Record<string, (c: Ctx) => void>> = {
  'gorilla-rock': gorillaGrove,
  'market-stalls': court,
  'giant-roots': kapokRoots,
  'ice-floe': penguinPoint,
  'kiosk-row': court,
  'ice-arch': icicleGate,
  'shell-dome': tortoiseGarden,
  'adobe-stalls': court,
  mesa: redMesa,
  'tall-trees': giraffeHeights,
  'safari-tents': court,
  'boulder-pile': balancingRocks,
};

/** The silhouette kinds that have art; the rest still show their block-out. */
export const DRESSED_KINDS: readonly string[] = Object.keys(DRESSERS);

/** A point in a block at angle `a` from its outward direction, `f` of the way to its outline. */
export function spotIn(map: MapDef, block: Block, a: number, f: number): Pt {
  const o = centroid(block.outline);
  const local = block.outline.map((p) => ({ x: p.x - o.x, z: p.z - o.z }));
  const yaw = Math.atan2(o.x - map.center.x, o.z - map.center.z);
  const dx = Math.sin(yaw + a);
  const dz = Math.cos(yaw + a);
  const r = reach(local, dx, dz) * f;
  return { x: o.x + dx * r, z: o.z + dz * r };
}

/** A block's art in world space, or null while its kind has none. */
export function dressBlock(map: MapDef, block: Block): THREE.BufferGeometry | null {
  const build = DRESSERS[block.silhouette ?? ''];
  if (!build) return null;
  const o = centroid(block.outline);
  const outline = block.outline.map((p) => ({ x: p.x - o.x, z: p.z - o.z }));
  const yaw = Math.atan2(o.x - map.center.x, o.z - map.center.z);
  let low = 0;
  for (const p of outline) {
    const l = Math.hypot(p.x, p.z) || 1;
    const h = heightAt(map, o.x + p.x + (p.x / l) * 0.4, o.z + p.z + (p.z / l) * 0.4);
    low = Math.min(low, h - block.floorHeight);
  }
  let seed = hash(block.id);
  const k = new Kit();
  const b = new GeoBuilder();
  build({
    k,
    b,
    block,
    outline,
    y0: low - 0.05,
    tone: TONES[block.biome],
    out: { x: Math.sin(yaw), z: Math.cos(yaw) },
    yaw,
    rnd: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    at: (a, f) => {
      const dx = Math.sin(yaw + a);
      const dz = Math.cos(yaw + a);
      const r = reach(outline, dx, dz) * f;
      return { x: dx * r, z: dz * r };
    },
  });
  k.raw(b.geometry());
  const g = k.build();
  g.translate(o.x, block.floorHeight, o.z);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
