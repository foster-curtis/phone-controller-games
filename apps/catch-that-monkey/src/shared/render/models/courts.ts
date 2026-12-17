// Shop courts (SPEC §6.5): kiosks on the map's own footprints, with giant goods on the roofs.
import * as THREE from 'three';
import { centroid, inset } from '../blockout/poly';
import { Kit, PALETTE as P } from '../kit';
import { INK, mix, TAU, WHITE, Z, type Ctx } from './common';
import { cactus } from './desert';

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
    // A cone.
    (k) => {
      const cone = new THREE.ConeGeometry(0.4, 0.95, 8);
      cone.rotateX(Math.PI);
      k.add(cone, Z.wood.num, { y: 0.45 });
      k.ball(0.46, mix(P.yellow, WHITE, 0.35), { y: 1.05 }, 1);
      k.ball(0.36, WHITE, { y: 1.5 }, 1);
      k.ball(0.1, Z.desertAccent.num, { y: 1.88 }, 0);
    },
    // A sundae: three scoops in a bowl, with a wafer and a spoon.
    (k) => {
      k.cyl(0.32, 0.36, 0.1, WHITE, {}, 10);
      k.cyl(0.1, 0.12, 0.2, WHITE, { y: 0.08 }, 8);
      k.cyl(0.82, 0.36, 0.45, WHITE, { y: 0.25 }, 12);
      k.cyl(0.85, 0.85, 0.07, Z.arcticAccent.num, { y: 0.68 }, 12);
      k.ball(0.38, Z.pool.num, { x: -0.36, y: 0.9, z: 0.12 }, 1);
      k.ball(0.38, mix(P.yellow, WHITE, 0.35), { x: 0.36, y: 0.9, z: 0.12 }, 1);
      k.ball(0.38, Z.woodDark.num, { y: 0.92, z: -0.3 }, 1);
      k.ball(0.26, WHITE, { y: 1.28 }, 1);
      k.ball(0.1, Z.desertAccent.num, { y: 1.55 }, 0);
      k.box(0.26, 0.7, 0.07, Z.wood.num, { x: 0.3, y: 0.95, z: -0.4, rz: -0.35 });
      k.cyl(0.035, 0.035, 0.9, Z.stone.num, { x: -0.5, y: 0.8, z: -0.3, rz: 0.6 }, 5);
    },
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
  'hut-cafe': [
    // A teapot.
    (k) => {
      k.ball(0.52, Z.hedgeLight.num, { y: 0.5, sy: 0.85 }, 1);
      k.cyl(0.3, 0.34, 0.08, WHITE, { y: 0.9 }, 9);
      k.ball(0.1, WHITE, { y: 1.03 }, 0);
      k.cyl(0.07, 0.12, 0.55, Z.hedgeLight.num, { x: 0.45, y: 0.45, rz: -0.75 }, 6);
      k.add(new THREE.TorusGeometry(0.26, 0.07, 5, 9), Z.hedgeLight.num, { x: -0.55, y: 0.52 });
    },
    // A donut on its edge, iced both sides.
    (k) => {
      k.add(new THREE.TorusGeometry(0.42, 0.2, 7, 14), Z.path.num, { y: 0.62 });
      for (const f of [-1, 1]) {
        k.add(new THREE.TorusGeometry(0.42, 0.185, 7, 14), Z.woodDark.num, {
          y: 0.63,
          z: f * 0.07,
        });
        for (let i = 0; i < 9; i++)
          k.box(0.13, 0.05, 0.05, i % 2 ? P.yellow : WHITE, {
            x: Math.cos(i * 0.7) * 0.42,
            y: 0.62 + Math.sin(i * 0.7) * 0.42,
            z: f * 0.26,
            rz: i * 1.3,
          });
      }
    },
    // A cupcake.
    (k) => {
      k.cyl(0.44, 0.3, 0.5, Z.padlock.num, {}, 10);
      k.cyl(0.3, 0.5, 0.26, WHITE, { y: 0.5 }, 9);
      k.cyl(0.14, 0.34, 0.24, WHITE, { y: 0.74 }, 9);
      k.cone(0.16, 0.22, WHITE, { y: 0.96 }, 7);
      k.ball(0.11, Z.vineLight.num, { y: 1.2 }, 0);
    },
  ],
  igloo: [
    // Cocoa with marshmallows.
    (k) => {
      k.cyl(0.42, 0.38, 0.75, Z.arcticAccent.num, {}, 10);
      k.cyl(0.36, 0.36, 0.04, Z.woodDark.num, { y: 0.74 }, 10);
      k.add(new THREE.TorusGeometry(0.22, 0.065, 5, 9), Z.arcticAccent.num, { x: 0.5, y: 0.38 });
      for (const [x, z] of [
        [-0.12, 0.1],
        [0.13, 0.05],
        [0, -0.16],
      ] as const)
        k.box(0.18, 0.15, 0.18, WHITE, { x, z, y: 0.75, ry: x * 5 });
    },
    // A fish.
    (k) => {
      k.ball(0.42, Z.waterDeep.num, { y: 0.55, sx: 1.6, sy: 0.85, sz: 0.5 }, 1);
      k.add(new THREE.ConeGeometry(0.36, 0.5, 4), Z.waterDeep.num, {
        x: -0.82,
        y: 0.55,
        rz: -Math.PI / 2,
        sz: 0.3,
      });
      for (const z of [-1, 1]) k.ball(0.08, WHITE, { x: 0.4, y: 0.64, z: z * 0.17 }, 0);
      k.cone(0.16, 0.3, Z.arcticAccent.num, { y: 0.85, sz: 0.3 }, 4);
    },
    // A pretzel.
    (k) => {
      const c = Z.wood.num;
      for (const x of [-1, 1])
        k.add(new THREE.TorusGeometry(0.28, 0.1, 6, 10), c, { x: x * 0.27, y: 0.72 });
      k.add(new THREE.TorusGeometry(0.42, 0.1, 6, 10, Math.PI), c, { y: 0.5, rz: Math.PI });
      for (let i = 0; i < 6; i++)
        k.box(0.06, 0.06, 0.06, WHITE, { x: -0.45 + i * 0.18, y: 0.9 - (i % 2) * 0.12, z: 0.1 });
    },
  ],
  'tent-bazaar': [
    // A painted vase.
    (k) => {
      k.cyl(0.42, 0.24, 0.45, Z.roof.num, {}, 9);
      k.cyl(0.2, 0.43, 0.35, WHITE, { y: 0.45 }, 9);
      k.cyl(0.28, 0.18, 0.24, Z.roof.num, { y: 0.8 }, 9);
      for (const x of [-1, 1])
        k.add(new THREE.TorusGeometry(0.16, 0.05, 4, 8), Z.roof.num, { x: x * 0.4, y: 0.72 });
    },
    // A brass lamp.
    (k) => {
      k.cyl(0.28, 0.34, 0.1, P.gold, {}, 9);
      k.cyl(0.1, 0.16, 0.2, P.gold, { y: 0.1 }, 7);
      k.ball(0.42, P.gold, { y: 0.5, sx: 1.25, sy: 0.6 }, 1);
      k.cyl(0.06, 0.17, 0.65, P.gold, { x: 0.4, y: 0.5, rz: -1.05 }, 6);
      k.add(new THREE.TorusGeometry(0.22, 0.05, 4, 9), P.gold, { x: -0.6, y: 0.58 });
      k.cone(0.2, 0.3, P.gold, { y: 0.7 }, 7);
    },
    // Rolled rugs.
    (k) => {
      for (const [x, y, c] of [
        [-0.26, 0.22, Z.roof.num],
        [0.26, 0.22, Z.hedge.num],
        [0, 0.64, P.gold],
      ] as const) {
        k.cyl(0.24, 0.24, 1.3, c, { x, y, z: -0.65, rx: Math.PI / 2 }, 9);
        k.cyl(0.13, 0.13, 1.34, WHITE, { x, y, z: -0.67, rx: Math.PI / 2 }, 8);
      }
    },
  ],
  'lookout-tower': [
    () => {},
    // A burger.
    (k) => {
      k.cyl(0.52, 0.46, 0.22, Z.wood.num, {}, 11);
      k.cyl(0.56, 0.56, 0.08, Z.hedgeLight.num, { y: 0.22 }, 9);
      k.cyl(0.53, 0.53, 0.16, Z.woodDark.num, { y: 0.3 }, 11);
      k.box(0.82, 0.05, 0.82, P.gold, { y: 0.46, ry: 0.4 });
      k.ball(0.54, Z.wood.num, { y: 0.52, sy: 0.65 }, 2);
      for (let i = 0; i < 7; i++)
        k.ball(
          0.04,
          WHITE,
          { x: Math.cos(i * 2.4) * 0.05 * i, z: Math.sin(i * 2.4) * 0.05 * i, y: 0.86 - i * 0.012 },
          0,
        );
    },
    // Binoculars.
    (k) => {
      for (const x of [-1, 1]) {
        k.cyl(0.27, 0.2, 0.75, Z.gate.num, { x: x * 0.28, y: 0.4, z: -0.3, rx: Math.PI / 2 }, 9);
        k.cyl(0.22, 0.22, 0.03, Z.sky.num, { x: x * 0.28, y: 0.4, z: 0.45, rx: Math.PI / 2 }, 9);
        k.cyl(0.15, 0.15, 0.28, INK, { x: x * 0.28, y: 0.4, z: -0.55, rx: Math.PI / 2 }, 8);
      }
      k.box(0.3, 0.16, 0.3, INK, { y: 0.32 });
    },
  ],
};

/** The roof over a kiosk, by court. */
const ROOFS: Readonly<Record<string, 'thatch' | 'igloo' | 'tent'>> = {
  'hut-cafe': 'thatch',
  igloo: 'igloo',
  'tent-bazaar': 'tent',
};

/** Kiosk heights over the court floor (m): the awning clears a keeper's hat. */
const KIOSK = { counter: 0.95, eave: 1.75, ridge: 2.2 } as const;

/** The counter and its four posts. */
function counterTop(k: Kit, w: number, dep: number, accent: number): void {
  k.box(w, KIOSK.counter - 0.1, dep, Z.wood.num);
  for (const s of [-1, 1]) {
    k.box(w * 0.86, 0.5, 0.05, accent, { y: 0.18, z: s * (dep / 2 - 0.01) });
    k.box(0.05, 0.5, dep * 0.86, accent, { y: 0.18, x: s * (w / 2 - 0.01) });
  }
  k.box(w + 0.04, 0.12, dep + 0.04, WHITE, { y: KIOSK.counter - 0.1 });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      k.box(0.1, KIOSK.eave - 0.9, 0.1, Z.woodDark.num, {
        x: sx * (w / 2 - 0.1),
        z: sz * (dep / 2 - 0.1),
        y: 0.9,
      });
}

/** The striped, two-sided awning with a scalloped hem. */
function stripes(k: Kit, w: number, dep: number, accent: number): void {
  const n = 6;
  const ow = w + 0.5;
  const od = dep / 2 + 0.25;
  const rise = KIOSK.ridge - KIOSK.eave;
  const slope = Math.atan2(rise, od);
  for (let j = 0; j < n; j++) {
    const color = j % 2 ? WHITE : accent;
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
}

/** A round thatched roof. Returns its top. */
function thatch(k: Kit, w: number): number {
  const straw = mix(Z.path.num, Z.padlock.num, 0.25);
  k.cyl(w * 0.42, w * 0.86, 0.5, straw, { y: 1.62 }, 9);
  k.cyl(w * 0.2, w * 0.56, 0.45, mix(straw, Z.wood.num, 0.25), { y: 2.05 }, 9);
  return 2.55;
}

/** A striped tent top with a dagged hem. Returns its top. */
function tent(k: Kit, w: number, accent: number): number {
  for (let j = 0; j < 8; j++) {
    const g = new THREE.CylinderGeometry(0.1, w * 0.82, 0.95, 1, 1, true, (j / 8) * TAU, TAU / 8);
    k.add(g, j % 2 ? WHITE : accent, { y: 2.1 });
    const a = ((j + 0.5) / 8) * TAU;
    const hem = { x: Math.sin(a) * w * 0.74, z: Math.cos(a) * w * 0.74, y: 1.66, rx: Math.PI };
    k.cone(0.14, 0.26, j % 2 ? accent : WHITE, hem, 4);
  }
  return 2.5;
}

/** An igloo on a snow-block base that fills the kiosk's footprint, an archway each side. */
function iglooKiosk(k: Kit, w: number, dep: number, line: number): number {
  const r = Math.min(w, dep) * 0.52;
  const up = 1.65;
  const base = 0.3;
  k.box(w, base, dep, mix(line, WHITE, 0.45));
  k.add(new THREE.SphereGeometry(r, 10, 6, 0, TAU, 0, Math.PI / 2), WHITE, { y: base, sy: up });
  for (const v of [0.3, 0.58, 0.82])
    k.add(new THREE.TorusGeometry(r * Math.sqrt(1 - v * v) + 0.005, 0.022, 3, 12), line, {
      y: base + r * up * v,
      rx: Math.PI / 2,
    });
  for (const s of [-1, 1]) {
    const z = s * r * 0.82;
    k.box(0.74, 0.42, 0.34, line, { y: base, z });
    k.cyl(0.37, 0.37, 0.34, line, { y: base + 0.42, z: z - 0.17, rx: Math.PI / 2 }, 10);
    k.box(0.48, 0.42, 0.38, INK, { y: base, z });
    k.cyl(0.24, 0.24, 0.38, INK, { y: base + 0.42, z: z - 0.19, rx: Math.PI / 2 }, 10);
  }
  return base + r * up + 0.06;
}

/** The lookout: a deck on tall legs under the biome's color. Returns its top. */
function lookout(k: Kit, w: number, dep: number, accent: number): number {
  const h = 3.1;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      k.box(0.15, h + 1.3, 0.15, Z.woodDark.num, {
        x: sx * (w / 2 - 0.1),
        z: sz * (dep / 2 - 0.1),
      });
  for (const sz of [-1, 1])
    for (const sx of [-1, 1])
      k.box(0.1, 2.3, 0.08, Z.wood.num, {
        x: sx * w * 0.4,
        z: sz * (dep / 2 - 0.08),
        y: 0.9,
        rz: sx * 0.6,
      });
  k.box(w * 0.94, 0.85, dep * 0.94, Z.wood.num);
  k.box(w + 0.3, 0.16, dep + 0.3, Z.wood.num, { y: h });
  for (const s of [-1, 1]) {
    k.box(w + 0.3, 0.5, 0.07, accent, { y: h + 0.2, z: s * (dep / 2 + 0.1) });
    k.box(0.07, 0.5, dep + 0.3, accent, { y: h + 0.2, x: s * (w / 2 + 0.1) });
  }
  k.add(new THREE.ConeGeometry(w * 0.95, 0.9, 4), WHITE, { y: h + 1.7, ry: Math.PI / 4 });
  k.add(new THREE.ConeGeometry(w * 0.6, 0.57, 4), accent, { y: h + 1.9, ry: Math.PI / 4 });
  return h + 2.1;
}

export function court(c: Ctx): void {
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
    const roof = ROOFS[c.block.silhouette ?? ''];
    const tower = c.block.silhouette === 'lookout-tower' && i === 0;
    let ridge: number = KIOSK.ridge;
    if (roof === 'igloo') ridge = iglooKiosk(k, w, dep, t.rock);
    else if (tower) ridge = lookout(k, w, dep, t.accent);
    else {
      counterTop(k, w, dep, t.accent);
      if (roof === 'thatch') ridge = thatch(k, w);
      else if (roof === 'tent') ridge = tent(k, w, t.accent);
      else stripes(k, w, dep, t.accent);
    }
    const top = new Kit();
    toppers[i % Math.max(1, toppers.length)]?.(top);
    if (!top.empty) k.raw(top.build(), { y: ridge - 0.08, s: 0.95, ry: roof ? c.yaw - ry : 0 });
    c.k.raw(k.build(), { x: m.x, z: m.z, ry });
  });
}
