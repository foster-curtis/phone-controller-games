// Savannah blocks (SPEC §6.5, §6.17): enclosures and natural landmarks by silhouette kind.
import * as THREE from 'three';
import { Kit } from '../kit';
import {
  INK,
  local,
  mix,
  mound,
  pen,
  PEN_GROUND_M,
  pt,
  rock,
  TAU,
  WHITE,
  Z,
  type Ctx,
  type Pt,
  wallTrim,
} from './common';

/** An acacia: a forked trunk under a wide, flat, two-layer crown. */
export function acacia(c: Ctx, p: Pt, y: number, h: number, r: number): void {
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

export function giraffeHeights(c: Ctx): void {
  pen(c);
  const t = c.tone;
  wallTrim(c);
  // The core: termite-red rocks under three tall acacias.
  rock(c, { x: 0, z: 0 }, 0.95, 1.05, t.rock, 0.95);
  rock(c, c.at(1.8, 0.32), 0.85, 0.65, t.rockLight, 0.9);
  rock(c, c.at(-1.4, 0.34), 0.8, 0.6, mix(t.rock, INK, 0.1), 0.9);
  acacia(c, { x: 0.1, z: 0 }, 0.9, 3.9, 1.35);
  acacia(c, c.at(2.0, 0.4), 0.5, 3.1, 0.9);
  acacia(c, c.at(-1.1, 0.42), 0.5, 2.6, 0.85);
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

export function balancingRocks(c: Ctx): void {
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

/** A tuft of tall dry grass. Local coordinates. */
function tussock(g: Kit, x: number, z: number, y: number, h: number, r: number, n = 12): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const k = Math.sqrt(i / n);
    const blade = new THREE.ConeGeometry(0.1 * (0.6 + h / 4), h * (1 - k * 0.35), 4);
    blade.translate(0, (h * (1 - k * 0.35)) / 2, 0);
    g.add(
      blade,
      i % 3
        ? mix(Z.savannahAccent.num, Z.path.num, 0.5)
        : mix(Z.savannahAccent.num, Z.hedge.num, 0.3),
      {
        x: x + Math.sin(a) * k * r,
        z: z + Math.cos(a) * k * r,
        y,
        ry: a,
        rx: k * 0.38,
      },
    );
  }
}

/** Grass taller than the zebras, round a lone signpost tree stump. */
export function zebraPlains(c: Ctx): void {
  pen(c);
  wallTrim(c);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    tussock(g, 0, 0.2, y, 3.5, 0.85, 26);
    tussock(g, 0.9, 0.9, y, 1.7, 0.4, 10);
    tussock(g, -0.8, -0.6, y, 1.5, 0.35, 9);
    tussock(g, 0.5, 2.5, y, 0.8, 0.25, 7);
    g.ball(0.35, c.tone.rock, { x: -1.1, z: 0.8, y: y + 0.1 }, 0);
  });
}

/** A great slab jutting out over the pride. */
export function lionRock(c: Ctx): void {
  pen(c, { a: -1.65, f: 0.7, r: 0.75 });
  wallTrim(c);
  const t = c.tone;
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.cyl(0.95, 1.35, 1.7, t.rock, { x: 0.9, z: 0.2, y, sz: 0.95 }, 6);
    g.cyl(0.7, 0.95, 1.2, mix(t.rock, INK, 0.1), { x: 1.5, z: 0.4, y: y + 1.3 }, 6);
    // The ledge: a long wedge, its nose high over the pen.
    g.box(3.9, 0.42, 1.5, t.rockLight, { x: 0.0, z: 0.1, y: y + 1.75, rz: -0.2 });
    g.box(2.7, 0.3, 1.1, t.rock, { x: 0.35, z: 0.1, y: y + 1.48, rz: -0.2 });
    g.ball(0.75, t.rock, { x: 1.5, z: 0.3, y: y + 2.6, sy: 0.9 }, 0);
    g.ball(0.45, t.rockLight, { x: 1.2, z: -0.4, y: y + 3.1, sy: 0.8 }, 0);
    tussock(g, 3.2, 0.9, y, 0.9, 0.3, 8);
  });
}

/** A broad waterhole with a bare, storm-struck tree. */
export function elephantWaterhole(c: Ctx): void {
  pen(c);
  wallTrim(c);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.cyl(1.75, 1.85, 0.05, c.tone.rockLight, { x: -0.4, z: -0.6, y, sx: 1.35 }, 12);
    g.cyl(1.55, 1.55, 0.03, Z.water.num, { x: -0.4, z: -0.6, y: y + 0.04, sx: 1.35 }, 12);
    const bark = mix(Z.stone.num, Z.wood.num, 0.35);
    g.cyl(0.2, 0.36, 2.5, bark, { x: 0.3, z: 1.5, y }, 7);
    for (const [rz, rx, h, at] of [
      [0.75, 0.1, 1.5, 1.7],
      [-0.65, -0.1, 1.6, 2.1],
      [0.15, 0.45, 1.2, 2.3],
      [-0.2, -0.6, 1.1, 1.9],
    ] as const)
      g.cyl(0.05, 0.13, h, bark, { x: 0.3, z: 1.5, y: y + at, rz, rx }, 5);
    g.ball(0.55, c.tone.rock, { x: 1.2, z: 1.8, y: y + 0.2, sy: 0.85 }, 0);
    g.ball(0.4, c.tone.rockLight, { x: -0.6, z: 1.9, y: y + 0.12 }, 0);
    tussock(g, 4.3, 0.9, y, 1.0, 0.3, 8);
  });
}

/** A mud wallow beside two horns of rock. */
export function rhinoRange(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const mud = mix(Z.woodDark.num, Z.stoneDark.num, 0.35);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.cyl(1.3, 1.4, 0.05, mix(mud, INK, 0.15), { z: -1.3, y, sx: 1.15 }, 10);
    g.cyl(1.2, 1.2, 0.03, mud, { z: -1.3, y: y + 0.04, sx: 1.15 }, 10);
    // Each horn curves along the ring, so it reads side-on from the paths.
    const horn = (x: number, z: number, h: number, r: number, bend: number) => {
      const n = 6;
      let yy = y;
      let xx = x;
      for (let i = 0; i < n; i++) {
        const lean = 0.35 - i * bend;
        const len = h / n;
        const top = r * (1 - (i + 1) / n) ** 0.8 + 0.03;
        const foot = r * (1 - i / n) ** 0.8 + 0.03;
        const color = i % 2 ? c.tone.rockLight : c.tone.rock;
        g.cyl(top, foot, len + 0.08, color, { x: xx, z, y: yy, rz: lean }, 8);
        yy += Math.cos(lean) * len;
        xx -= Math.sin(lean) * len;
      }
    };
    horn(0.0, 1.4, 4.1, 0.85, 0.24);
    horn(1.35, 1.5, 2.0, 0.52, 0.2);
    tussock(g, -1.6, 2.4, y, 0.9, 0.3, 8);
  });
}

/** Burrows with a stone lookout standing guard: the live meerkats are tiny. */
export function meerkatMound(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const earth = mix(c.tone.ground, Z.woodDark.num, 0.3);
  const s = mix(Z.stone.num, Z.sand.num, 0.4);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const burrow = (x: number, z: number, r: number) => {
      g.ball(r, earth, { x, z, y: y - 0.05, sy: 0.62 });
      for (const k of [-1, 1])
        g.ball(
          r * 0.34,
          INK,
          { x: x + k * r * 0.2, z: z + k * r * 0.82, y: y + r * 0.18, sz: 0.6 },
          1,
        );
    };
    burrow(0, 0.3, 1.45);
    burrow(-3.3, 0.5, 1.0);
    burrow(3.4, 0.2, 0.95);
    const f = new Kit();
    f.ball(0.48, s, { y: 0.55, sy: 1.25, sz: 0.85 });
    f.ball(0.38, s, { y: 1.25, sy: 1.4, sz: 0.82 });
    f.ball(0.28, mix(s, WHITE, 0.35), { y: 1.0, z: 0.2, sy: 1.9, sz: 0.6 }, 1);
    f.ball(0.36, s, { y: 2.0, z: 0.05, sy: 0.92 });
    f.ball(0.18, mix(s, WHITE, 0.35), { y: 1.92, z: 0.36, sz: 1.3 }, 1);
    f.ball(0.06, INK, { y: 1.96, z: 0.6 }, 0);
    for (const x of [-1, 1]) {
      f.ball(0.12, INK, { x: x * 0.16, y: 2.07, z: 0.3, sz: 0.5 }, 0);
      f.ball(0.045, WHITE, { x: x * 0.16, y: 2.1, z: 0.37 }, 0);
      f.ball(0.1, INK, { x: x * 0.34, y: 2.12, z: -0.02, sx: 0.6 }, 0);
      f.cyl(0.08, 0.09, 0.6, s, { x: x * 0.3, y: 1.1, z: 0.28, rx: 0.5, rz: x * 0.2 }, 5);
      f.ball(0.17, s, { x: x * 0.24, y: 0.08, z: 0.3, sz: 1.5, sy: 0.6 }, 0);
    }
    g.raw(f.build(), { z: 0.3, y: y + 0.78, ry: Math.PI, s: 1.02 });
    tussock(g, -5.0, -0.2, y, 0.8, 0.25, 7);
  });
}

/** A city of termite mounds. */
export function termiteMounds(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.75);
  const clay = mix(Z.roof.num, Z.woodDark.num, 0.4);
  local(c, (g) => {
    for (const [x, z, h, r] of [
      [0, 0, 4.3, 0.95],
      [-1.5, 0.9, 2.9, 0.72],
      [1.5, -0.7, 3.2, 0.75],
      [-1.0, -1.7, 2.1, 0.6],
      [1.1, 1.8, 2.3, 0.62],
      [0.2, -2.7, 1.2, 0.42],
    ] as const) {
      g.cyl(r * 0.3, r, h, clay, { x, z, y: 0.6, ry: x }, 7);
      g.ball(r * 0.34, clay, { x, z, y: 0.6 + h, sy: 1.3 }, 1);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + x;
        const fh = h * (0.45 + (i % 2) * 0.2);
        g.cyl(
          0.07,
          r * 0.42,
          fh,
          i % 2 ? mix(clay, WHITE, 0.13) : mix(clay, INK, 0.12),
          {
            x: x + Math.cos(a) * r * 0.55,
            z: z + Math.sin(a) * r * 0.55,
            y: 0.6,
          },
          5,
        );
      }
      g.ball(0.1, INK, { x, z: z - r * 0.7, y: 0.6 + h * 0.3 }, 0);
    }
  });
}

/** The baobab: a barrel of a trunk with a crown of stubby branches. */
export function baobab(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.75);
  const bark = mix(Z.stone.num, Z.roof.num, 0.28);
  local(c, (g) => {
    g.cyl(1.35, 1.75, 1.6, bark, { y: 0.6 }, 10);
    g.cyl(0.95, 1.36, 1.9, mix(bark, WHITE, 0.07), { y: 2.15 }, 10);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      g.cyl(0.2, 0.5, 1.0, bark, { x: Math.cos(a) * 1.5, z: Math.sin(a) * 1.5, y: 0.55 }, 5);
      const len = 1.5 + (i % 3) * 0.25;
      const lean = 0.75;
      g.cyl(
        0.09,
        0.3,
        len,
        bark,
        { x: Math.sin(a) * 0.6, z: Math.cos(a) * 0.6, y: 3.75, ry: a, rx: lean },
        5,
      );
      const r = 0.6 + Math.sin(lean) * len;
      g.ball(
        0.58,
        i % 2 ? Z.foliageDark.num : mix(Z.foliage.num, Z.savannahAccent.num, 0.25),
        {
          x: Math.sin(a) * r,
          z: Math.cos(a) * r,
          y: 3.8 + Math.cos(lean) * len,
          sy: 0.55,
        },
        1,
      );
    }
    g.cyl(0.1, 0.32, 1.3, bark, { y: 3.9 }, 5);
    g.ball(0.7, Z.foliageDark.num, { y: 5.3, sy: 0.55 }, 1);
    for (const z of [-1, 1]) g.ball(0.36, INK, { y: 1.5, z: z * 1.45, sy: 1.5, sz: 0.5 }, 1);
  });
}

/** Five acacias, their flat crowns at different heights. */
export function acaciaGrove(c: Ctx): void {
  mound(c, c.tone.rock, c.tone.ground, 0.75);
  for (const [x, z, h, r] of [
    [0, 0, 4.3, 1.6],
    [-1.5, 1.4, 3.2, 1.15],
    [1.4, 1.7, 3.6, 1.2],
    [1.5, -1.2, 2.9, 1.1],
    [-1.2, -1.8, 3.4, 1.1],
  ] as const)
    acacia(c, pt(c, x, z), 0.6, h, r);
  local(c, (g) => {
    tussock(g, 0.3, -2.3, 0.7, 0.9, 0.3, 8);
    tussock(g, -2.2, 0.1, 0.7, 0.8, 0.25, 8);
    g.ball(0.6, c.tone.rock, { x: 0.4, z: 2.6, y: 0.9 }, 0);
  });
}
