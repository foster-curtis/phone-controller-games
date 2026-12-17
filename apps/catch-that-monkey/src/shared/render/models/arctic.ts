// Arctic blocks (SPEC §6.5, §6.17): enclosures and natural landmarks by silhouette kind.
import * as THREE from 'three';
import { Kit, PALETTE as P } from '../kit';
import {
  INK,
  local,
  mix,
  mound,
  pen,
  PEN_GROUND_M,
  rock,
  TAU,
  WHITE,
  Z,
  type Ctx,
  type Pt,
  wallTrim,
} from './common';
import { carved, pair, SPECIES, tube } from './species';

/** A leaning ice crystal. */
export function shard(
  c: Ctx,
  p: Pt,
  y: number,
  r: number,
  h: number,
  color: number,
  lean = 0.15,
): void {
  const a = c.rnd() * TAU;
  c.k.cyl(r * 0.62, r, h * 0.72, color, { ...p, y, ry: a, rx: lean }, 5);
  const tip = new THREE.ConeGeometry(r * 0.62, h * 0.28, 5);
  tip.translate(0, h * 0.86, 0);
  c.k.add(tip, mix(color, WHITE, 0.55), { ...p, y, ry: a, rx: lean });
}

export function penguinPoint(c: Ctx): void {
  pen(c, { a: 2.75, f: 0.62, r: 1.0 });
  wallTrim(c);
  // The core: stacked floes the penguins hop up, with a peak and a flag on top.
  const t = c.tone;
  const floe = (r: number, y: number, h: number, dx: number, dz: number, ry: number) => {
    c.k.cyl(r * 0.96, r, h, t.rock, { x: dx, z: dz, y, ry }, 7);
    c.k.cyl(r * 0.98, r * 0.98, 0.16, WHITE, { x: dx, z: dz, y: y + h, ry }, 7);
  };
  floe(1.4, 0.4, 0.7, 0, 0, 0.2);
  floe(1.05, 1.2, 0.7, 0.15, -0.1, 0.9);
  floe(0.72, 2.0, 0.65, -0.05, 0.1, 0.4);
  shard(c, { x: 0, z: 0 }, 2.7, 0.46, 1.7, t.rockLight, 0.08);
  shard(c, { x: 0.55, z: 0.4 }, 1.75, 0.36, 1.3, t.rock, 0.2);
  shard(c, { x: -0.6, z: -0.3 }, 1.75, 0.34, 1.1, t.rock, -0.2);
}

export function icicleGate(c: Ctx): void {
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

/** Slabs of rock round a pool, with a beach ball balanced on top. */
export function sealRock(c: Ctx): void {
  pen(c, { a: 3.0, f: 0.62, r: 0.95 });
  wallTrim(c);
  local(c, (g) => {
    const r = mix(Z.stoneDark.num, Z.arcticAccent.num, 0.25);
    const l = mix(Z.stone.num, Z.sky.num, 0.35);
    g.cyl(1.0, 1.25, 0.95, r, { y: 0.45, z: 0.5, ry: 0.3 }, 7);
    g.cyl(0.7, 0.95, 0.9, l, { y: 1.4, z: 0.55, ry: 0.9 }, 6);
    g.cyl(0.4, 0.66, 0.65, r, { y: 2.3, z: 0.5 }, 6);
    // The ball: panels in gold and white.
    g.ball(0.52, WHITE, { y: 3.42, z: 0.5 }, 2);
    for (let i = 0; i < 3; i++)
      g.add(
        new THREE.SphereGeometry(0.54, 3, 8, (i / 3) * TAU, TAU / 6),
        i ? P.gold : Z.desertAccent.num,
        {
          y: 3.42,
          z: 0.5,
          rz: 0.35,
        },
      );
  });
}

/** A jagged ice cliff with a den at its foot. */
export function polarBearPeak(c: Ctx): void {
  pen(c, { a: 1.65, f: 0.68, r: 0.95 });
  wallTrim(c);
  const t = c.tone;
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const slab = (x: number, z: number, r: number, h: number, color: number, lean: number) => {
      g.cyl(r * 0.55, r, h, color, { x, z, y, rz: lean, ry: x * 2 }, 5);
      g.cyl(
        r * 0.2,
        r * 0.58,
        h * 0.14,
        WHITE,
        {
          x: x - Math.sin(lean) * h,
          z,
          y: y + Math.cos(lean) * h,
          rz: lean,
          ry: x * 2,
        },
        5,
      );
    };
    slab(0, 0.2, 1.25, 3.7, t.rockLight, 0.06);
    slab(-1.15, 0.3, 0.95, 2.6, t.rock, 0.16);
    slab(1.1, 0.1, 0.9, 2.1, t.rock, -0.18);
    for (const z of [-1, 1]) {
      g.ball(0.72, WHITE, { x: 0.1, y: y + 0.3, z: z * 1.0 + 0.1, sy: 1.1, sz: 0.6 }, 1);
      g.ball(
        0.48,
        mix(INK, Z.waterDeep.num, 0.35),
        { x: 0.1, y: y + 0.25, z: z * 1.32 + 0.1, sz: 0.5 },
        1,
      );
    }
    g.ball(0.5, WHITE, { x: -3.2, z: 0.9, y, sy: 0.6 }, 1);
  });
}

/** A shingle beach with a lifeguard's chair. */
export function walrusBeach(c: Ctx): void {
  pen(c, { a: -1.65, f: 0.6, r: 1.5 });
  wallTrim(c);
  for (let i = 0; i < 34; i++)
    rock(
      c,
      c.at(i * 2.4, 0.35 + c.rnd() * 0.48),
      PEN_GROUND_M + 0.02,
      0.13 + c.rnd() * 0.15,
      i % 3 ? Z.stone.num : Z.stoneDark.num,
      0.5,
    );
  local(c, (g) => {
    const y = PEN_GROUND_M;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        g.cyl(
          0.07,
          0.08,
          2.35,
          WHITE,
          { x: 0.7 + sx * 0.6, z: 0.2 + sz * 0.5, y, rz: sx * 0.12 },
          5,
        );
    for (let i = 0; i < 4; i++)
      g.box(1.1 - i * 0.06, 0.08, 0.08, WHITE, { x: 0.7, z: -0.35, y: y + 0.4 + i * 0.45 });
    g.box(1.15, 0.14, 1.1, c.tone.accent, { x: 0.7, z: 0.2, y: y + 2.2 });
    g.box(1.15, 0.8, 0.12, c.tone.accent, { x: 0.7, z: 0.7, y: y + 2.3, rx: 0.12 });
    g.cyl(0.04, 0.04, 1.7, Z.wood.num, { x: 1.2, z: 0.75, y: y + 2.2 }, 5);
    g.add(new THREE.ConeGeometry(0.5, 0.8, 3), P.gold, {
      x: 1.55,
      z: 0.75,
      y: y + 3.6,
      rz: -Math.PI / 2,
      sz: 0.1,
    });
    // A life ring on the side.
    g.add(new THREE.TorusGeometry(0.3, 0.1, 5, 12), Z.desertAccent.num, {
      x: 0.7,
      z: -0.48,
      y: y + 1.7,
    });
    g.ball(0.8, c.tone.rock, { x: 3.1, z: 0.9, y: y + 0.3, sy: 0.75 }, 0);
    g.cyl(0.14, 0.18, 2.0, Z.stone.num, { x: 2.3, z: -1.5, y: y + 0.15, rz: 1.45, ry: 0.4 }, 6);
  });
}

/** A snowy den, with the fox carved in ice on top: the live foxes are small and white. */
export function foxDen(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const ice = mix(c.tone.rock, Z.water.num, 0.2);
  const pale = mix(c.tone.rockLight, WHITE, 0.3);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.ball(1.45, WHITE, { y: y + 0.1, sy: 0.85 });
    for (const z of [-1, 1])
      g.ball(0.45, mix(INK, Z.waterDeep.num, 0.35), { y: y + 0.3, z: z * 1.15, sz: 0.6 }, 1);
    const f = new Kit();
    tube(f, (n, d) => (d.z > 0.6 && n > 0 ? pale : ice), [
      [0, 0.1, -0.28, 0.36, 0.34],
      [0, 0.5, -0.2, 0.39, 0.38],
      [0, 1.0, 0.0, 0.29, 0.29],
      [0, 1.4, 0.12, 0.22, 0.23],
      [0, 1.7, 0.18, 0.17, 0.18],
    ]);
    pair(f, ice, [
      [0.15, 1.0, 0.16, 0.14],
      [0.16, 0.5, 0.32, 0.09],
      [0.16, 0.08, 0.34, 0.08],
      [0.16, 0.04, 0.46, 0.09, 0.05],
    ]);
    pair(f, ice, [
      [0.26, 0.5, -0.25, 0.18, 0.26],
      [0.37, 0.26, 0.02, 0.17],
      [0.32, 0.07, 0.3, 0.1, 0.07],
    ]);
    tube(
      f,
      (n) => (n > 2 ? WHITE : ice),
      [
        [0.1, 0.12, -0.55, 0.1],
        [0.5, 0.17, -0.5, 0.18],
        [0.75, 0.18, -0.1, 0.21],
        [0.68, 0.15, 0.28, 0.16],
        [0.48, 0.1, 0.55, 0.02],
      ],
      7,
    );
    f.raw(carved(ice, SPECIES.arcticFox.head), { y: 1.82, z: 0.22, s: 2.3 });
    g.raw(f.build(), { y: y + 1.1, ry: Math.PI, s: 1.02 });
  });
}

/** Three sea stacks of dark columns, capped with snow; the puffins nest on top. */
export function puffinCliffs(c: Ctx): void {
  pen(c, { a: 1.7, f: 0.66, r: 1.15 });
  wallTrim(c);
  const dark = mix(Z.gate.num, Z.arcticAccent.num, 0.2);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    for (const [sx, sz, r, h] of PUFFIN_STACKS) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * TAU;
        const k = i === 6 ? 0 : 0.58;
        const top = i === 6 ? h : h - 0.2 - (i % 3) * 0.28;
        const x = sx + Math.cos(a) * r * k;
        const z = sz + Math.sin(a) * r * k;
        g.cyl(r * 0.36, r * 0.4, top, i % 2 ? dark : mix(dark, WHITE, 0.14), { x, z, y }, 6);
        g.cyl(r * 0.34, r * 0.38, 0.12, WHITE, { x, z, y: y + top }, 6);
      }
    }
    g.ball(0.4, c.tone.rock, { x: 2.3, z: 1.4, y: y + 0.1 }, 0);
  });
}
/** x, z, radius, height (m) of each stack: the puffins' perches too. */
export const PUFFIN_STACKS = [
  [-2.2, 0.1, 0.95, 2.6],
  [-0.2, 0.3, 1.1, 3.9],
  [1.75, -0.1, 0.85, 1.7],
] as const;

/** Giant snowballs, stacked by somebody. */
export function snowballStack(c: Ctx): void {
  mound(c, c.tone.rock, WHITE, 0.75);
  local(c, (g) => {
    const shade = mix(WHITE, Z.sky.num, 0.35);
    for (const [x, y, z, r] of [
      [-0.95, 1.45, -0.75, 1.05],
      [1.0, 1.4, -0.6, 1.0],
      [0.05, 1.5, 1.0, 1.08],
      [0.0, 2.95, 0.0, 0.98],
      [0.05, 4.15, 0.05, 0.62],
    ] as const)
      g.ball(r, y > 2 && y < 4 ? shade : WHITE, { x, y, z }, 2);
    g.ball(0.45, shade, { x: 0.3, y: 0.95, z: -2.6 }, 1);
    g.ball(0.35, WHITE, { x: -1.4, y: 0.95, z: 2.2 }, 1);
    // A shovel, left in the snow.
    g.cyl(0.05, 0.05, 1.5, Z.wood.num, { x: 1.35, y: 0.9, z: 1.75, rx: 0.25 }, 5);
    g.box(0.42, 0.5, 0.07, c.tone.accent, { x: 1.35, y: 0.55, z: 1.65, rx: 0.25 });
  });
}

/** A long saw-toothed ridge of glacier ice. */
export function frostbiteRidge(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, WHITE, 0.75);
  local(c, (g) => {
    const teeth = [1.5, 2.5, 3.4, 4.3, 3.2, 3.8, 2.4, 1.6];
    teeth.forEach((h, i) => {
      const x = -3.0 + i * 0.86;
      const r = 0.78;
      g.add(new THREE.ConeGeometry(r, h, 4), i % 2 ? t.rock : t.rockLight, {
        x,
        y: 0.6 + h / 2,
        z: (i % 2 ? 0.18 : -0.15) + x * 0.06,
        ry: Math.PI / 4 + i * 0.13,
        sz: 1.45,
      });
      g.add(new THREE.ConeGeometry(r * 0.42, h * 0.36, 4), WHITE, {
        x,
        y: 0.64 + h - h * 0.17,
        z: (i % 2 ? 0.18 : -0.15) + x * 0.06,
        ry: Math.PI / 4 + i * 0.13,
        sz: 1.45,
      });
    });
    for (const [x, z] of [
      [-1.5, -2.0],
      [0.8, -2.2],
      [1.9, 1.9],
      [-1.0, 2.1],
    ] as const)
      g.ball(0.42, t.rockLight, { x, z, y: 0.85, sy: 0.8 }, 0);
  });
}

/** Spikes of clear ice, fanned out like a crown. */
export function iceSpikes(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, WHITE, 0.75);
  const clear = mix(Z.pool.num, WHITE, 0.45);
  local(c, (g) => {
    const spike = (a: number, r: number, h: number, w: number, lean: number, color: number) => {
      const cone = new THREE.ConeGeometry(w, h, 5);
      cone.translate(0, h / 2, 0);
      g.add(cone, color, { x: Math.sin(a) * r, z: Math.cos(a) * r, y: 0.6, ry: a, rx: lean });
    };
    spike(0, 0, 5.3, 0.62, 0.03, clear);
    for (let i = 0; i < 6; i++)
      spike((i / 6) * TAU, 0.55, 3.9 - (i % 2) * 0.7, 0.48, 0.27, i % 2 ? t.rockLight : clear);
    for (let i = 0; i < 9; i++)
      spike((i / 9) * TAU + 0.3, 1.1, 2.2 - (i % 3) * 0.35, 0.34, 0.55, i % 2 ? clear : t.rock);
  });
}
