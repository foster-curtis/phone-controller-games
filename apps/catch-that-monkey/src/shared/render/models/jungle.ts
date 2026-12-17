// Jungle blocks (SPEC §6.5, §6.17): enclosures and natural landmarks by silhouette kind.
import * as THREE from 'three';
import { Kit, PALETTE as P } from '../kit';
import {
  INK,
  leafFan,
  local,
  mix,
  mound,
  pen,
  PEN_GROUND_M,
  pt,
  TAU,
  WHITE,
  Z,
  type Ctx,
  palm,
  wallTrim,
} from './common';

export function gorillaGrove(c: Ctx): void {
  pen(c);
  wallTrim(c);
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
  c.k.raw(g.build(), { y: 0.42, ry: c.yaw + Math.PI, s: 0.68 });
  for (const [a, f] of [
    [0.4, 0.66],
    [-0.5, 0.7],
    [2.1, 0.72],
  ] as const)
    leafFan(c, c.at(a, f), PEN_GROUND_M, 7, 1.0, Z.foliageDark.num, 0.75);
}

export function kapokRoots(c: Ctx): void {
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

/** A domed cage round a leafy tree; the parrots sit inside and out. */
export function parrotPerch(c: Ctx): void {
  pen(c);
  wallTrim(c);
  local(c, (g) => {
    const R = 1.2;
    const bar = mix(Z.padlock.num, Z.woodDark.num, 0.35);
    g.cyl(R + 0.1, R + 0.15, 0.2, Z.stone.num, { y: PEN_GROUND_M }, 10);
    g.cyl(0.14, 0.2, 1.9, Z.woodDark.num, { y: 0.6 }, 6);
    g.ball(0.8, Z.foliage.num, { y: 2.7, sy: 0.85 });
    g.ball(0.5, Z.foliageDark.num, { x: 0.35, y: 2.15, z: 0.3 }, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const x = Math.cos(a);
      const z = Math.sin(a);
      g.cyl(0.035, 0.035, 2.2, bar, { x: x * R, z: z * R, y: 0.6 }, 4);
      // The dome's ribs: a quarter arc each.
      const rib = new THREE.TorusGeometry(R, 0.035, 3, 6, Math.PI / 2);
      g.add(rib, bar, { y: 2.8, ry: -a });
    }
    for (const y of [1.6, 2.8])
      g.add(new THREE.TorusGeometry(R, 0.045, 3, 14), bar, { y, rx: Math.PI / 2 });
    g.ball(0.16, P.gold, { y: 4.08 }, 1);
    for (const [x, z] of [
      [1.35, 1.65],
      [-1.5, -1.2],
      [0.2, -2.35],
    ] as const) {
      g.cyl(0.05, 0.07, 1.15, Z.woodDark.num, { x, z, y: PEN_GROUND_M }, 5);
      g.box(0.8, 0.07, 0.07, Z.wood.num, { x, z, y: 1.6 });
    }
  });
}

/** A stepped temple, half fallen, with a tiger's face over the door. */
export function tigerTemple(c: Ctx): void {
  pen(c, { a: -1.7, f: 0.68, r: 0.8 });
  wallTrim(c);
  const s = mix(Z.stone.num, Z.grassDark.num, 0.22);
  const d = mix(s, INK, 0.16);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.box(3.4, 0.7, 2.6, d, { y });
    g.box(2.7, 1.15, 2.0, s, { y: y + 0.7 });
    g.box(2.95, 0.22, 2.25, d, { y: y + 1.85 });
    g.box(1.9, 0.9, 1.45, s, { y: y + 2.07 });
    g.box(2.1, 0.2, 1.65, d, { y: y + 2.97 });
    g.box(1.0, 0.55, 0.8, s, { y: y + 3.17 });
    g.ball(0.7, Z.foliageDark.num, { x: 0.9, y: y + 3.2, z: 0.4, sy: 0.4 }, 1);
    for (const z of [-1, 1]) {
      g.box(0.8, 1.1, 0.1, INK, { y: y + 0.55, z: z * 1.0 });
      for (let i = 0; i < 3; i++)
        g.box(1.1, 0.24 * (3 - i), 0.24, s, { y, z: z * (1.42 + i * 0.22) });
      // The face: ears, brow and a mouth band, cut in relief.
      g.ball(0.4, Z.stone.num, { y: y + 2.5, z: z * 0.72, sz: 0.5, sx: 1.15 }, 1);
      for (const x of [-1, 1]) {
        g.ball(0.14, Z.stone.num, { x: x * 0.34, y: y + 2.85, z: z * 0.74, sz: 0.5 }, 0);
        g.ball(0.07, INK, { x: x * 0.17, y: y + 2.58, z: z * 0.92 }, 0);
        g.box(0.22, 0.04, 0.05, INK, { x: x * 0.3, y: y + 2.4, z: z * 0.9, rz: x * 0.2 });
      }
    }
    for (const [x, z, h] of [
      [2.7, -1.5, 2.3],
      [2.9, 1.2, 1.1],
      [-2.5, 1.6, 1.7],
    ] as const) {
      g.cyl(0.24, 0.28, h, s, { x, z, y }, 7);
      g.box(0.62, 0.16, 0.62, d, { x, z, y: y + h, ry: 0.3 });
    }
  });
}

/** Two thatched lookouts joined by a rope bridge, with a tire swing. */
export function orangutanTowers(c: Ctx): void {
  pen(c);
  wallTrim(c);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const rope = mix(Z.path.num, Z.wood.num, 0.4);
    const tower = (x: number, z: number, h: number) => {
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          g.cyl(0.08, 0.1, h + 1.2, Z.woodDark.num, { x: x + sx * 0.55, z: z + sz * 0.55, y }, 5);
      g.box(1.5, 0.14, 1.5, Z.wood.num, { x, z, y: y + h });
      g.box(1.5, 0.1, 0.07, Z.woodDark.num, { x, z: z + 0.72, y: y + h + 0.5 });
      g.box(1.5, 0.1, 0.07, Z.woodDark.num, { x, z: z - 0.72, y: y + h + 0.5 });
      g.cone(1.2, 0.95, mix(Z.path.num, Z.padlock.num, 0.25), { x, z, y: y + h + 1.15 }, 8);
      for (let i = 0; i < 5; i++)
        g.box(0.5, 0.06, 0.06, Z.wood.num, { x, z: z - 0.62, y: y + 0.25 + i * (h / 5) });
    };
    tower(-2.1, 0.2, 2.1);
    tower(2.1, -0.1, 1.5);
    // The bridge sags between the decks.
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = -1.35 + 2.7 * t;
      const h = y + 2.2 - 0.6 * t - Math.sin(t * Math.PI) * 0.4;
      g.box(0.24, 0.06, 0.75, i % 2 ? Z.wood.num : Z.woodDark.num, { x, z: 0.05, y: h });
      for (const z of [-0.35, 0.45]) g.box(0.36, 0.05, 0.05, rope, { x, z, y: h + 0.5 });
    }
    g.cyl(0.02, 0.02, 1.0, rope, { x: 0, z: 0.05, y: y + 0.55 }, 4);
    g.add(new THREE.TorusGeometry(0.28, 0.1, 5, 10), INK, { y: y + 0.45, z: 0.05 });
    g.ball(0.75, Z.foliageDark.num, { x: 3.7, z: 1.0, y: y + 0.4, sy: 0.8 }, 1);
    g.ball(0.6, Z.foliage.num, { x: -3.7, z: -1.0, y: y + 0.35, sy: 0.8 }, 1);
  });
}

/** A wide mud pool under a pair of palms. */
export function hippoWallow(c: Ctx): void {
  pen(c);
  wallTrim(c);
  const mud = mix(Z.woodDark.num, Z.stoneDark.num, 0.35);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    g.cyl(1.85, 1.95, 0.05, mix(mud, INK, 0.15), { y, z: -0.9, sx: 1.1 }, 11);
    g.cyl(1.7, 1.7, 0.03, mud, { y: y + 0.04, z: -0.9, sx: 1.1 }, 11);
    g.ball(0.8, c.tone.rock, { x: 0.3, z: 1.75, y: y + 0.4, sy: 0.9 }, 0);
    g.ball(0.55, c.tone.rockLight, { x: -0.6, z: 1.9, y: y + 0.25 }, 0);
    palm(g, 0.1, 1.9, y, 3.3, 0.14);
    palm(g, -0.3, 2.1, y, 2.5, -0.22);
    for (let i = 0; i < 9; i++)
      g.cone(
        0.05,
        0.9 + (i % 3) * 0.25,
        Z.hedgeLight.num,
        {
          x: 1.75 + (i % 3) * 0.14,
          z: 0.3 + Math.floor(i / 3) * 0.16,
          y,
          rx: ((i % 3) - 1) * 0.12,
        },
        4,
      );
  });
}

/** A giant hollow log to trot through, and a mossy stump. */
export function tapirTrail(c: Ctx): void {
  pen(c, { a: 1.75, f: 0.62, r: 1.0 });
  wallTrim(c);
  local(c, (g) => {
    const y = PEN_GROUND_M;
    const bark = mix(Z.wood.num, Z.woodDark.num, 0.5);
    // The log: an open tube of staves, dark inside.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      g.box(3.0, 0.2, 0.68, i % 2 ? bark : Z.woodDark.num, {
        x: -0.5,
        y: y + 0.95 + Math.cos(a) * 0.95,
        z: Math.sin(a) * 0.95,
        rx: a,
      });
    }
    g.ball(0.9, Z.foliage.num, { x: -0.9, y: y + 2.0, sy: 0.3, sx: 1.3 }, 1);
    g.ball(0.5, Z.foliageDark.num, { x: 0.5, y: y + 1.95, z: 0.3, sy: 0.35 }, 1);
    // A forked tree growing over it.
    g.cyl(0.16, 0.28, 3.0, Z.woodDark.num, { x: -2.6, z: 0.9, y }, 7);
    g.ball(0.95, Z.foliageDark.num, { x: -2.6, z: 0.9, y: y + 3.2, sy: 0.75 });
    g.ball(0.6, Z.foliage.num, { x: -2.0, z: 0.6, y: y + 2.8, sy: 0.75 });
    g.cyl(0.5, 0.62, 0.65, bark, { x: 4.6, z: 0.9, y }, 8);
    g.cyl(0.42, 0.42, 0.04, Z.path.num, { x: 4.6, z: 0.9, y: y + 0.65 }, 8);
    for (const x of [-4.6, -4.1]) g.cone(0.12, 0.5, WHITE, { x, z: -0.4, y }, 5);
  });
  leafFan(c, pt(c, 3.0, 1.6), PEN_GROUND_M, 7, 0.9, Z.foliageDark.num, 0.75);
}

/** A packed stand of bamboo. */
export function bambooThicket(c: Ctx): void {
  mound(c, mix(Z.woodDark.num, Z.jungleAccent.num, 0.25), Z.grassDark.num, 0.75);
  const tube = (top: number, foot: number, h: number): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(top, foot, h, 5, 1, true);
    g.translate(0, h / 2, 0);
    return g;
  };
  const N = 28;
  for (let i = 0; i < N; i++) {
    const p = c.at(i * 2.4, 0.12 + 0.62 * Math.sqrt(i / N));
    const h = 3.3 + c.rnd() * 1.9;
    const green = i % 3 ? Z.hedgeLight.num : mix(Z.hedgeLight.num, Z.padlock.num, 0.35);
    const lean = { rx: (c.rnd() - 0.5) * 0.14, rz: (c.rnd() - 0.5) * 0.14 };
    const cane = new Kit();
    cane.add(tube(0.09, 0.11, h), green);
    cane.cone(0.09, 0.12, green, { y: h }, 5);
    for (const f of [0.3, 0.6, 0.88])
      cane.add(tube(0.13, 0.13, 0.07), mix(green, INK, 0.25), { y: h * f });
    for (let j = 0; j < 3; j++)
      cane.cone(
        0.14,
        0.9,
        j % 2 ? Z.foliage.num : Z.foliageDark.num,
        {
          y: h - 0.3 - j * 0.4,
          ry: j * 2.1 + i,
          rx: 1.15,
          sz: 0.35,
        },
        3,
      );
    c.k.raw(cane.build(), { ...p, y: 0.65, ...lean });
  }
}

/** A cliff with water pouring down both faces. */
export function vineFalls(c: Ctx): void {
  mound(c, c.tone.rock, Z.grassDark.num, 0.75);
  local(c, (g) => {
    const r = mix(Z.stoneDark.num, INK, 0.18);
    const l = c.tone.rock;
    for (const [x, z, w, h, d, t] of [
      [0, 0, 3.0, 3.3, 1.9, 0],
      [-1.7, 0.2, 1.6, 2.5, 1.9, 0.2],
      [1.75, -0.1, 1.5, 2.9, 1.8, -0.25],
      [2.7, 0.4, 1.1, 1.4, 1.4, 0.3],
      [-2.6, -0.2, 1.0, 1.2, 1.5, -0.2],
    ] as const)
      g.cyl(w * 0.42, w * 0.6, h, x ? l : r, { x, z, y: 0.6, sz: d / w, ry: t }, 6);
    g.cyl(1.25, 1.3, 0.2, Z.foliage.num, { y: 3.85, sz: 0.66 }, 8);
    for (const z of [-1, 1]) {
      g.box(1.15, 3.2, 0.16, Z.water.num, { y: 0.75, z: z * 1.3, rx: z * -0.13 });
      for (const x of [-0.32, 0.05, 0.36])
        g.box(0.1, 2.9, 0.08, WHITE, { x, y: 0.85, z: z * 1.42, rx: z * -0.13 });
      g.cyl(1.25, 1.25, 0.06, Z.water.num, { y: 0.74, z: z * 2.1, sz: 0.75 }, 10);
      for (const x of [-0.45, 0, 0.45])
        g.ball(0.27, WHITE, { x, y: 0.82, z: z * 1.75, sy: 0.6 }, 0);
    }
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1;
      g.cyl(
        0.05,
        0.05,
        1.3 + (i % 3) * 0.5,
        i % 3 ? Z.vine.num : Z.vineLight.num,
        {
          x: (i < 4 ? -1 : 1) * (0.95 + (i % 4) * 0.28),
          z: s * 1.02,
          y: 1.5,
        },
        4,
      );
    }
    g.ball(0.7, Z.foliageDark.num, { x: -1.7, y: 3.1, sy: 0.5 }, 1);
    g.ball(0.65, Z.foliageDark.num, { x: 1.75, y: 3.55, sy: 0.5 }, 1);
  });
}

/** A low, wide fig: a braid of aerial roots round a hollow heart. */
export function stranglerFig(c: Ctx): void {
  mound(c, mix(Z.woodDark.num, Z.jungleAccent.num, 0.25), Z.grassDark.num, 0.75);
  local(c, (g) => {
    const bark = mix(Z.stone.num, Z.wood.num, 0.4);
    g.cyl(0.6, 0.7, 2.9, INK, { y: 0.6 }, 7);
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const twist = i % 2 ? 0.32 : -0.32;
      g.cyl(
        0.13,
        0.24,
        3.3,
        i % 2 ? bark : mix(bark, Z.woodDark.num, 0.4),
        {
          x: Math.cos(a) * 0.95,
          z: Math.sin(a) * 0.95,
          y: 0.5,
          ry: -a + Math.PI / 2,
          rz: twist,
          rx: -0.1,
        },
        5,
      );
    }
    const leaf = mix(Z.foliageDark.num, Z.jungleAccent.num, 0.4);
    g.cyl(1.9, 2.5, 0.75, leaf, { y: 3.55 }, 9);
    g.cyl(1.1, 1.85, 0.65, Z.foliageDark.num, { y: 4.25 }, 9);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      const r = 1.65 + (i % 2) * 0.35;
      g.cyl(0.035, 0.05, 2.9, bark, { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.7 }, 4);
    }
    for (let i = 0; i < 6; i++)
      g.ball(0.13, P.gold, { x: Math.cos(i) * 2.2, z: Math.sin(i) * 2.2, y: 3.5 }, 0);
  });
}
