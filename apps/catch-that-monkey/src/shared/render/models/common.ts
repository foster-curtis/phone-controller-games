// What every dressed block shares (SPEC §6.5, §6.17): shades mixed from the brand tokens, the block's
// own frame, and the pieces blocks have in common (pen, mound, boulders, posts along the wall).
import * as THREE from 'three';
import type { Block } from '../../../content/maps/types';
import type { Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import type { GeoBuilder } from '../blockout/mesh';
import { inset } from '../blockout/poly';
import { Kit, PALETTE as P } from '../kit';

export const Z = theme.zoo;
export const TAU = Math.PI * 2;

/** A token mixed toward another color: every shade here stays in the brand palette's family. */
export function mix(a: number, b: number, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}
export const WHITE = P.white;
export const INK = theme.color.brandInk.num;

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
export const WALL_M = 0.9;

export type Pt = { x: number; z: number };

/** Everything a builder needs, in the block's own frame: origin at its centroid, y = its floor. */
export interface Ctx {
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

/**
 * Builds in the block's own directions: +z outward, -z toward the plaza, +x along the ring; meters
 * from the middle, y = the block's floor.
 */
export function local(c: Ctx, build: (g: Kit) => void): void {
  const g = new Kit();
  build(g);
  c.k.raw(g.build(), { ry: c.yaw });
}

/** A local (x, z) as a point in the block's frame, for the helpers that take one. */
export function pt(c: Ctx, x: number, z: number): Pt {
  return {
    x: c.out.x * z + c.out.z * x,
    z: c.out.z * z - c.out.x * x,
  };
}

export function hash(s: string): number {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 2147483647;
  return h || 1;
}

/** Distance from the origin to the outline along a direction. */
export function reach(pts: readonly Vec2[], dx: number, dz: number): number {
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
export function along(pts: readonly Vec2[], step: number): { p: Pt; yaw: number }[] {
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
/**
 * The outline with the points a viewer can't tell apart taken out (Douglas-Peucker): nothing moves
 * more than `tol` meters, which stays inside the side's own skin.
 */
export function simplify(pts: readonly Vec2[], tol = 0.035): Vec2[] {
  const n = pts.length;
  const keep = new Set<number>();
  const split = (a: number, b: number): void => {
    const p = pts[a % n]!;
    const q = pts[b % n]!;
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    let far = -1;
    let d = tol;
    for (let i = a + 1; i < b; i++) {
      const c = pts[i % n]!;
      const e = Math.abs((q.x - p.x) * (c.z - p.z) - (q.z - p.z) * (c.x - p.x)) / l;
      if (e > d) {
        d = e;
        far = i;
      }
    }
    if (far < 0) return;
    keep.add(far % n);
    split(a, far);
    split(far, b);
  };
  // Four anchors round the loop, so no span is ever a closed curve.
  for (let k = 0; k < 4; k++) {
    const a = Math.round((k * n) / 4);
    keep.add(a % n);
    split(a, Math.round(((k + 1) * n) / 4));
  }
  return [...keep].sort((a, b) => a - b).map((i) => pts[i]!);
}

/**
 * Drops the faces that point straight down: no camera goes under the ground, the material is
 * double-sided, and most of them sit on something anyway.
 */
export function dropUndersides(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const p: number[] = [];
  const c: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i + 1) - pos.getX(i);
    const ay = pos.getY(i + 1) - pos.getY(i);
    const az = pos.getZ(i + 1) - pos.getZ(i);
    const bx = pos.getX(i + 2) - pos.getX(i);
    const by = pos.getY(i + 2) - pos.getY(i);
    const bz = pos.getZ(i + 2) - pos.getZ(i);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9 || ny / l < -0.94) continue;
    for (let j = i; j < i + 3; j++) {
      p.push(pos.getX(j), pos.getY(j), pos.getZ(j));
      c.push(col.getX(j), col.getY(j), col.getZ(j));
    }
  }
  geo.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/**
 * Shares the vertices of each flat-colored piece: the same picture for well under half the work.
 * Vertices merge when position and color agree to 1 mm / 0.001; triangles keep their order. It does
 * what three's `mergeVertices` does with number keys instead of strings, because the zoo merges
 * over a hundred thousand vertices while a round loads.
 */
export function share(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position').array;
  const col = geo.getAttribute('color').array;
  const given = geo.index;
  const n = given ? given.count : pos.length / 3;
  let bits = 4;
  while (1 << bits < n * 2) bits++;
  const mask = (1 << bits) - 1;
  /** Open addressing: slot → new vertex number + 1. */
  const table = new Int32Array(1 << bits);
  const keys: number[] = [];
  const p: number[] = [];
  const c: number[] = [];
  const index = new Uint32Array(n);
  const q = new Int32Array(6);
  for (let i = 0; i < n; i++) {
    const v = (given ? given.getX(i) : i) * 3;
    let h = 0;
    for (let j = 0; j < 6; j++) {
      q[j] = Math.round((j < 3 ? pos[v + j]! : col[v + j - 3]!) * 1000);
      h = Math.imul(h ^ q[j]!, 0x01000193);
    }
    let slot = (h >>> 0) & mask;
    for (;;) {
      const found = table[slot]! - 1;
      if (found < 0) {
        const next = p.length / 3;
        table[slot] = next + 1;
        for (let j = 0; j < 6; j++) keys.push(q[j]!);
        p.push(pos[v]!, pos[v + 1]!, pos[v + 2]!);
        c.push(col[v]!, col[v + 1]!, col[v + 2]!);
        index[i] = next;
        break;
      }
      const at = found * 6;
      if (
        keys[at] === q[0] &&
        keys[at + 1] === q[1] &&
        keys[at + 2] === q[2] &&
        keys[at + 3] === q[3] &&
        keys[at + 4] === q[4] &&
        keys[at + 5] === q[5]
      ) {
        index[i] = found;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  geo.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** The outline pushed out along its own edges by `d` meters (right for concave sides too). */
function outset(pts: readonly Vec2[], d: number): Vec2[] {
  const n = pts.length;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += pts[j]!.x * pts[i]!.z - pts[i]!.x * pts[j]!.z;
  const turn = area > 0 ? 1 : -1;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n]!;
    const b = pts[(i + 1) % n]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x + ((b.z - a.z) / l) * d * turn, z: p.z - ((b.x - a.x) / l) * d * turn };
  });
}

/** A block's side stands this far out, so it never fights the ledge face behind it (m). */
const SKIN_M = 0.05;

/** The block's outer step: its side up to `y1`, and the rim in to `f1` of the outline. */
export function tier(c: Ctx, f1: number, y0: number, y1: number, side: number, rim: number) {
  const lo = outset(c.outline, SKIN_M);
  const hi = inset(c.outline, f1);
  for (let i = 0, j = lo.length - 1; i < lo.length; j = i++) {
    c.b.wall(lo[j]!, lo[i]!, y0, y0, y1, y1, side);
    const q = (p: Vec2, y: number) => ({ x: p.x, y, z: p.z });
    c.b.quad(q(lo[j]!, y1), q(lo[i]!, y1), q(hi[i]!, y1), q(hi[j]!, y1), rim);
  }
}

/** The low wall, its coping and the raised ground every enclosure shares. */
export function pen(c: Ctx, pool?: { a: number; f: number; r: number }): void {
  const t = c.tone;
  tier(c, 0.9, c.y0, WALL_M, t.wall, t.wallTop);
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
export function mound(c: Ctx, side: number, top: number, h = 0.8): void {
  tier(c, 0.86, c.y0, h * 0.6, side, top);
  c.b.prism(inset(c.outline, 0.86), h * 0.5, h, side, top);
}

/** A chunky boulder: a low-detail ball, squashed and turned. */
export function rock(c: Ctx, p: Pt, y: number, r: number, color: number, sy = 0.8): void {
  c.k.ball(r, color, { ...p, y, sy, ry: c.rnd() * TAU, rx: (c.rnd() - 0.5) * 0.4 }, 0);
}

/** A broad tropical leaf pair bent over its spine, drooping from its root. */
export function leafFan(
  c: Ctx,
  p: Pt,
  y: number,
  n: number,
  len: number,
  color: number,
  droop = 0.5,
) {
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

/** Uprights and caps along an enclosure's wall, in its biome's material. */
export function wallTrim(c: Ctx): void {
  const line = inset(c.outline, 0.95);
  switch (c.block.biome) {
    case 'jungle': // bamboo posts, tied
      for (const { p, yaw } of along(line, 1.15)) {
        c.k.cyl(0.11, 0.12, 1.22, Z.woodDark.num, { ...p }, 6);
        c.k.cyl(0.125, 0.125, 0.07, Z.vineLight.num, { ...p, y: 0.98, ry: yaw }, 6);
      }
      break;
    case 'arctic': // ice blocks
      for (const { p, yaw } of along(line, 0.95))
        c.k.box(0.3, 0.3, 0.62, c.rnd() > 0.5 ? WHITE : c.tone.rockLight, {
          ...p,
          y: WALL_M - 0.02,
          ry: yaw,
        });
      break;
    case 'desert': // adobe merlons
      for (const { p, yaw } of along(line, 1.3))
        c.k.box(0.34, 0.26, 0.55, c.tone.wallTop, { ...p, y: WALL_M - 0.02, ry: yaw });
      break;
    case 'savannah': // a post-and-rail fence
      along(line, 1.25).forEach(({ p, yaw }, i, posts) => {
        const next = posts[(i + 1) % posts.length]!.p;
        const len = Math.hypot(next.x - p.x, next.z - p.z);
        c.k.box(0.17, 0.75, 0.17, Z.woodDark.num, { ...p, y: 0.6, ry: yaw });
        c.k.box(0.1, 0.12, len, Z.wood.num, {
          x: (p.x + next.x) / 2,
          z: (p.z + next.z) / 2,
          y: 1.12,
          ry: Math.atan2(next.x - p.x, next.z - p.z),
        });
      });
      break;
  }
}

/** A palm: a leaning, ringed trunk under drooping fronds. Local coordinates. */
export function palm(g: Kit, x: number, z: number, y: number, h: number, lean = 0.1): void {
  const n = 5;
  for (let i = 0; i < n; i++)
    g.cyl(
      0.13 - i * 0.008,
      0.17 - i * 0.008,
      h / n + 0.04,
      i % 2 ? Z.wood.num : Z.woodDark.num,
      {
        x: x + i * lean * (h / n),
        z,
        y: y + (i * h) / n,
        rz: -lean,
      },
      6,
    );
  const tx = x + lean * h;
  for (let i = 0; i < 7; i++) {
    const frond = new THREE.ConeGeometry(0.26, 1.5, 4);
    frond.scale(1, 1, 0.25);
    frond.translate(0, 0.7, 0);
    g.add(frond, i % 2 ? Z.foliage.num : Z.foliageDark.num, {
      x: tx,
      z,
      y: y + h,
      ry: (i / 7) * TAU,
      rx: 1.85 - (i % 2) * 0.35,
    });
  }
  for (const s of [-1, 1])
    g.ball(0.12, Z.woodDark.num, { x: tx + s * 0.12, z: z + 0.1, y: y + h - 0.1 }, 0);
}
