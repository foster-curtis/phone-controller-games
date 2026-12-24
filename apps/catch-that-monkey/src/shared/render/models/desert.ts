// Desert blocks (SPEC §6.5, §6.17): enclosures and natural landmarks by silhouette kind.
import * as THREE from 'three';
import { inset } from '../blockout/poly';
import { Kit, PALETTE as P } from '../kit';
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
  palm,
  wallTrim,
} from './common';
import { carved, tube, viperHead, type Section } from './species';

export function cactus(k: Kit, p: Pt, y: number, s: number, ry: number): void {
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

export function tortoiseGarden(c: Ctx): void {
  pen(c);
  const t = c.tone;
  wallTrim(c);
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
  tube(g, skin, [
    [0, 0.5, 1.5, 0.4, 0.36],
    [0, 0.85, 2.05, 0.3, 0.3],
    [0, 1.15, 2.35, 0.38, 0.32],
    [0, 1.1, 2.75, 0.3, 0.25],
    [0, 1.0, 3.0, 0.15, 0.14],
  ]);
  g.box(0.44, 0.05, 0.4, INK, { y: 0.93, z: 2.75 });
  for (const s of [-1, 1]) {
    g.box(0.06, 0.12, 0.14, INK, { x: s * 0.35, y: 1.2, z: 2.55, ry: s * 0.3 });
    for (const z of [-1.2, 1.2])
      tube(
        g,
        skin,
        [
          [s * 1.2, 0.55, z, 0.42],
          [s * 1.85, 0.4, z * 1.15, 0.34],
          [s * 1.9, 0.0, z * 1.2, 0.36],
        ],
        6,
      );
  }
  c.k.raw(g.build(), { y: 0.5, ry: c.yaw + Math.PI, s: 0.68 });
  cactus(c.k, c.at(0.4, 0.76), PEN_GROUND_M, 0.75, 1);
  cactus(c.k, c.at(-2.5, 0.74), PEN_GROUND_M, 0.6, 2);
  rock(c, c.at(2.3, 0.76), 0.6, 0.4, t.rock);
}

export function redMesa(c: Ctx): void {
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

/** A stone cobra, coiled and rearing: the live snakes are small and low. */
export function snakeHouse(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const s = mix(Z.sand.num, Z.stoneDark.num, 0.3);
  const d = mix(c.tone.rock, Z.sand.num, 0.25);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const f = new Kit();
    // One body wound up on itself, then rearing into a spread hood.
    const path: Section[] = [];
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = t * TAU * 2.7;
      const r = 1.02 - 0.52 * t;
      path.push([
        Math.sin(a) * r,
        0.24 + 1.0 * t ** 1.15,
        Math.cos(a) * r,
        0.06 + 0.2 * Math.min(1, t * 3),
      ]);
    }
    path.push(
      [0, 1.55, 0.05, 0.27],
      [0, 2.05, -0.08, 0.26, 0.21],
      [0, 2.4, -0.12, 0.42, 0.16],
      [0, 2.72, -0.06, 0.55, 0.13],
      [0, 3.02, 0.06, 0.44, 0.14],
      [0, 3.2, 0.2, 0.22, 0.16],
    );
    tube(f, (i, dir) => (dir.y > -0.1 && i % 4 === 0 ? d : s), path, 7);
    for (const x of [-1, 1])
      f.box(0.16, 0.2, 0.05, INK, { x: x * 0.28, y: 2.6, z: 0.07, rx: 0.25, rz: x * 0.3 });
    f.raw(
      carved(s, (g2) => viperHead(g2, 3)),
      { y: 3.22, z: 0.22, rx: 0.1 },
    );
    g.raw(f.build(), { y, ry: Math.PI });
  });
}

/** Basking slabs round a sun lounger and its parasol. */
export function lizardLounge(c: Ctx): void {
  pen(c, { a: 1.65, f: 0.68, r: 0.8 });
  wallTrim(c);
  const t = c.tone;
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.cyl(0.06, 0.07, 3.1, WHITE, { x: 0.3, z: 0.4, y }, 6);
    const n = 10;
    for (let i = 0; i < n; i++)
      g.add(
        new THREE.ConeGeometry(1.6, 0.75, 1, 1, false, (i / n) * TAU, TAU / n),
        i % 2 ? WHITE : t.accent,
        { x: 0.3, z: 0.4, y: y + 3.2 },
      );
    g.ball(0.11, P.gold, { x: 0.3, z: 0.4, y: y + 3.62 }, 1);
    // The lounger.
    g.box(0.85, 0.12, 1.5, WHITE, { x: -0.5, z: -0.2, y: y + 0.35 });
    g.box(0.85, 0.12, 0.9, WHITE, { x: -0.5, z: 0.85, y: y + 0.42, rx: -0.8 });
    for (const x of [-0.85, -0.15])
      for (const z of [-0.8, 0.5]) g.box(0.08, 0.38, 0.08, Z.wood.num, { x, z, y });
    for (const [x, z, r, h, color] of [
      [-2.5, 0.2, 1.0, 0.45, t.rock],
      [-2.2, 0.5, 0.65, 0.9, t.rockLight],
      [1.9, -0.5, 0.8, 0.4, t.rockLight],
      [1.75, 1.3, 0.75, 0.6, t.rock],
    ] as const)
      g.cyl(r * 0.88, r, h, color, { x, z, y, ry: x }, 6);
  });
}

/** A small sandstone keep with one broken corner. */
export function komodoKeep(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const s = mix(Z.sand.num, Z.roof.num, 0.3);
  const d = mix(s, Z.woodDark.num, 0.3);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.box(2.7, 0.35, 2.3, d, { y });
    g.box(2.2, 2.4, 1.8, s, { y: y + 0.35 });
    g.box(2.4, 0.2, 2.0, d, { y: y + 2.75 });
    for (let i = 0; i < 4; i++)
      for (const z of [-1, 1])
        if (i !== 3 || z > 0)
          g.box(0.36, 0.36, 0.3, s, { x: -1.0 + i * 0.67, z: z * 0.84, y: y + 2.95 });
    g.cyl(0.52, 0.6, 3.7, s, { x: -1.1, z: 0.75, y }, 8);
    g.cyl(0.66, 0.6, 0.24, d, { x: -1.1, z: 0.75, y: y + 3.6 }, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      g.box(0.24, 0.3, 0.2, s, {
        x: -1.1 + Math.cos(a) * 0.5,
        z: 0.75 + Math.sin(a) * 0.5,
        y: y + 3.82,
        ry: -a,
      });
    }
    for (const z of [-1, 1]) {
      g.box(0.75, 1.0, 0.08, INK, { y: y + 0.3, z: z * 0.9 });
      g.cyl(0.375, 0.375, 0.08, INK, { y: y + 1.3, z: z * 0.9 - 0.04, rx: Math.PI / 2 }, 10);
      g.box(0.16, 0.5, 0.08, INK, { x: 0.65, y: y + 1.85, z: z * 0.9 });
    }
    for (const [x, z, r] of [
      [1.7, -1.1, 0.35],
      [2.1, -0.6, 0.25],
      [1.5, -1.6, 0.22],
    ] as const)
      g.box(r * 1.5, r, r * 1.3, s, { x, z, y, ry: x * 3 });
  });
  cactus(c.k, pt(c, 3.8, 0.9), PEN_GROUND_M, 0.95, 1);
  cactus(c.k, pt(c, -4.5, 1.1), PEN_GROUND_M, 0.7, 2);
}

/** Two banded canyon walls with a gulch between. */
export function gilaGulch(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const t = c.tone;
  local(c, (g) => {
    const wall = (x: number, z: number, h: number, ry: number) => {
      const bands = [t.rock, t.rockLight, mix(t.rock, INK, 0.12), t.rockLight, t.rock];
      const n = bands.length;
      bands.forEach((color, i) =>
        g.box(
          0.95 - (i % 2) * 0.1 - i * 0.04,
          h / n + 0.02,
          2.5 - (i % 2) * 0.14 - i * 0.22,
          color,
          { x, z, y: PEN_GROUND_M + (i * h) / n, ry },
        ),
      );
    };
    wall(-0.95, 0.2, 3.5, 0.12);
    wall(1.0, 0.05, 2.7, -0.15);
    // A plank across the top, and the pale gulch floor.
    g.box(1.5, 0.16, 0.4, Z.wood.num, { x: 0.1, z: 0.2, y: PEN_GROUND_M + 2.35, rz: -0.05 });
    g.box(0.75, 0.03, 3.2, mix(t.ground, WHITE, 0.3), { x: 0.03, y: PEN_GROUND_M });
  });
  rock(c, pt(c, 0.6, -2.5), 0.6, 0.35, t.rock);
}

/** Dunes, date palms and a water trough. */
export function camelCorral(c: Ctx): void {
  pen(c);
  wallTrim(c);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const sand = mix(c.tone.ground, Z.desertAccent.num, 0.16);
    g.ball(1.7, sand, { x: -0.6, z: 0.4, y: y - 0.1, sy: 0.62, sx: 1.3 }, 2);
    g.ball(1.1, mix(sand, WHITE, 0.16), {
      x: 1.1,
      z: 0.1,
      y: y - 0.1,
      sy: 0.7,
      sx: 1.3,
    });
    palm(g, -0.9, 0.5, y + 0.9, 2.7, 0.12);
    palm(g, -0.4, 0.2, y + 0.9, 2.0, -0.2);
    palm(g, 4.6, 0.9, y, 2.6, -0.1);
    g.box(1.7, 0.5, 0.7, Z.woodDark.num, { x: -4.5, z: 0.6, y });
    g.box(1.5, 0.04, 0.5, Z.water.num, { x: -4.5, z: 0.6, y: y + 0.48 });
    for (let i = 0; i < 4; i++)
      g.ball(
        0.3,
        mix(Z.padlock.num, Z.path.num, 0.4),
        {
          x: 3.2 + (i % 2) * 0.4,
          z: -1.3 + Math.floor(i / 2) * 0.35,
          y: y + 0.1,
        },
        0,
      );
  });
}

/** Saguaros and barrel cacti. */
export function cactusPatch(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.7);
  cactus(c.k, pt(c, 0.1, 0.1), 0.6, 2.35, c.yaw);
  for (const [x, z, s, r] of [
    [-1.5, 0.9, 1.6, 0.6],
    [1.5, -0.8, 1.75, 2.1],
    [-1.2, -1.6, 1.25, 1.2],
    [1.3, 1.6, 1.35, 0.1],
    [0.1, -2.4, 1.0, 2.6],
    [-0.4, 2.3, 1.05, 1.7],
  ] as const)
    cactus(c.k, pt(c, x, z), 0.6, s, c.yaw + r);
  local(c, (g) => {
    for (const [x, z, r] of [
      [2.2, 0.5, 0.48],
      [-2.3, -0.4, 0.5],
      [0.9, -1.8, 0.36],
      [-1.7, 2.1, 0.38],
    ] as const) {
      g.ball(r, Z.hedge.num, { x, z, y: 0.7 + r * 0.6, sy: 0.95 }, 1);
      g.ball(r * 0.35, P.yellow, { x, z, y: 0.7 + r * 1.5 }, 0);
    }
  });
}

/** A smooth sandstone arch, its gap full of boulders so it never looks like a way through. */
export function rockArch(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.7);
  local(c, (g) => {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI;
      const thick = 1.0 - Math.sin(a) * 0.3;
      g.box(1.15 * thick, 1.15, 1.5 * thick, i % 2 ? t.rock : t.rockLight, {
        x: Math.cos(a) * 2.35,
        y: 0.35 + Math.sin(a) * 3.3,
        rz: a,
        ry: 0.05 * (i % 3),
      });
    }
    g.cyl(1.0, 1.3, 1.1, t.rock, { x: 2.5, y: 0.5 }, 7);
    g.cyl(1.0, 1.25, 1.3, mix(t.rock, INK, 0.1), { x: -2.5, y: 0.5 }, 7);
    g.ball(0.85, t.rock, { x: 0.1, y: 1.0, sy: 0.9 }, 0);
    g.ball(0.55, t.rockLight, { x: -0.85, y: 0.95, z: 0.4 }, 0);
    g.ball(0.5, t.rockLight, { x: 0.9, y: 0.9, z: -0.5 }, 0);
  });
  cactus(c.k, pt(c, 1.2, -2.5), 0.65, 0.8, 0.4);
}

/** Hoodoos: thin banded spires, each with a hat of hard rock. */
export function hoodooSpires(c: Ctx): void {
  const t = c.tone;
  mound(c, t.rock, t.ground, 0.7);
  local(c, (g) => {
    for (const [x, z, h, r] of [
      [0, 0.1, 4.6, 0.62],
      [-1.3, -1.0, 3.2, 0.5],
      [1.3, -0.9, 3.7, 0.52],
      [-1.0, 1.6, 2.6, 0.48],
      [1.1, 1.8, 2.1, 0.45],
    ] as const) {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const w = r * (1.15 - i * 0.13 + (i % 2) * 0.12);
        g.cyl(
          w * 0.88,
          w,
          h / n + 0.02,
          i % 2 ? t.rockLight : t.rock,
          {
            x,
            z,
            y: 0.6 + (i * h) / n,
            ry: i + x,
          },
          7,
        );
      }
      const cap = { x: x + 0.05, z, y: 0.6 + h + r * 0.35, sy: 0.55, rz: 0.1 };
      g.ball(r * 1.15, mix(t.rock, INK, 0.2), cap, 1);
    }
  });
}
