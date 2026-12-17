// The zoo's animals (SPEC §6.5, §6.17): decoration only, never simulated. Each species is two merged
// geometries, a body and a head on a neck pivot, all drawn by one batched mesh, with small idle loops posed from the clock: sway, look around, graze, waddle.
import * as THREE from 'three';
import type { BiomeId, MapDef } from '../../../content/maps/types';
import { theme } from '../../theme';
import { Kit, PALETTE as P, type Place } from '../kit';
import { dropUndersides, mix, PEN_GROUND_M, reach, share, TONES } from './common';
import { spotIn } from './dress';

const INK = theme.color.brandInk.num;
const Z = theme.zoo;

export type SpeciesId =
  | 'gorilla'
  | 'parrot'
  | 'tiger'
  | 'orangutan'
  | 'hippo'
  | 'tapir'
  | 'penguin'
  | 'seal'
  | 'polarBear'
  | 'walrus'
  | 'arcticFox'
  | 'puffin'
  | 'tortoise'
  | 'snake'
  | 'slither'
  | 'lizard'
  | 'komodo'
  | 'gila'
  | 'camel'
  | 'giraffe'
  | 'zebra'
  | 'lion'
  | 'lioness'
  | 'elephant'
  | 'rhino'
  | 'meerkat';

interface Species {
  body: (k: Kit) => void;
  head: (k: Kit) => void;
  /** The head's pivot on the body. */
  neck: [number, number, number];
  /** Idle pose at time t: the body's roll, pitch and hop, the head's pitch and yaw. */
  idle: (t: number) => { roll?: number; pitch?: number; hop?: number; nod?: number; turn?: number };
}

const eyes = (k: Kit, x: number, y: number, z: number, r: number): void => {
  for (const s of [-1, 1]) {
    k.ball(r, INK, { x: s * x, y, z }, 0);
    k.ball(r * 0.4, P.white, { x: s * x - r * 0.3, y: y + r * 0.45, z: z + r * 0.75 }, 0);
  }
};

const FUR = mix(INK, theme.zoo.stoneDark.num, 0.22);
const TAN = mix(Z.savannahAccent.num, Z.path.num, 0.45);
const SPOT = mix(Z.woodDark.num, Z.desertAccent.num, 0.35);

/** A four-legged body: a barrel on legs. `l` half length, `r` girth, `y` its middle. */
function quad(
  k: Kit,
  o: { c: number; foot?: number; r: number; l: number; y: number; leg: number; w?: number },
): void {
  const w = o.w ?? 0.92;
  k.ball(o.r, o.c, { y: o.y, sx: w, sy: 0.95, sz: o.l / o.r });
  for (const s of [-1, 1])
    for (const z of [-0.6, 0.6]) {
      k.cyl(o.leg, o.leg * 0.88, o.y, o.c, { x: s * o.r * w * 0.58, z: z * o.l }, 6);
      k.cyl(
        o.leg * 0.98,
        o.leg * 1.08,
        o.leg * 1.1,
        o.foot ?? o.c,
        { x: s * o.r * w * 0.58, z: z * o.l },
        6,
      );
    }
}

/**
 * One smooth body lofted along z through oval sections, so shoulders, hips and humps grow out of it
 * instead of being stuck on. Each section: z, half width, bottom and top, and an optional `rise` that
 * lifts only the spine.
 */
function loft(
  k: Kit,
  color: number,
  sections: readonly (readonly [z: number, w: number, lo: number, hi: number, rise?: number])[],
  sides = 10,
): void {
  const ring = ([z, w, lo, hi, rise = 0]: (typeof sections)[number]): THREE.Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 2;
      const up = Math.max(0, Math.sin(a));
      const mid = (lo + hi) / 2;
      return new THREE.Vector3(
        Math.cos(a) * w,
        mid + (Math.sin(a) * (hi - lo)) / 2 + rise * up ** 2,
        z,
      );
    });
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const rings = sections.map(ring);
  const middle = (g: THREE.Vector3[]): THREE.Vector3 =>
    g.reduce((m, v) => m.add(v), new THREE.Vector3()).divideScalar(g.length);
  for (let j = 0; j < sides; j++) {
    const n = (j + 1) % sides;
    for (let i = 0; i + 1 < rings.length; i++) {
      const [a, b] = [rings[i]!, rings[i + 1]!];
      tri(a[j]!, a[n]!, b[j]!);
      tri(a[n]!, b[n]!, b[j]!);
    }
    const [first, last] = [rings[0]!, rings[rings.length - 1]!];
    tri(middle(first), first[n]!, first[j]!);
    tri(middle(last), last[j]!, last[n]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add(g, color);
}

/** Dark hoops round a barrel body (tigers and zebras). */
function hoops(k: Kit, r: number, l: number, y: number, zs: readonly number[]): void {
  for (const z of zs) {
    const t = r * Math.sqrt(Math.max(0, 1 - (z / l) ** 2));
    k.add(new THREE.TorusGeometry(t * 0.955, 0.035, 3, 10), INK, { y, z, sx: 0.93, sy: 0.97 });
  }
}

const ears = (k: Kit, c: number, x: number, y: number, z: number, r: number): void => {
  for (const s of [-1, 1]) k.ball(r, c, { x: s * x, y, z, sz: 0.5 }, 0);
};

/** A low reptile: long body, splayed legs, a tapering tail. */
function reptile(k: Kit, c: number, back: number): void {
  k.ball(0.2, c, { y: 0.17, sx: 0.95, sy: 0.65, sz: 2.2 }, 1);
  k.ball(0.14, back, { y: 0.24, sx: 0.9, sy: 0.5, sz: 2.6 }, 1);
  const tail = new THREE.ConeGeometry(0.13, 0.95, 6);
  tail.rotateX(-Math.PI / 2);
  k.add(tail, c, { y: 0.14, z: -0.8 });
  for (const s of [-1, 1])
    for (const z of [-0.26, 0.26]) {
      k.cyl(0.04, 0.055, 0.34, c, { x: s * 0.12, y: 0.2, z, rz: -s * 2.0 }, 5);
      k.ball(0.07, c, { x: s * 0.4, y: 0.03, z: z + 0.04, sy: 0.5, sz: 1.3 }, 0);
    }
}
function reptileHead(k: Kit, c: number): void {
  k.ball(0.14, c, { z: 0.1, sy: 0.65, sz: 1.5 }, 1);
  eyes(k, 0.1, 0.07, 0.12, 0.034);
}
const bask = (t: number) => ({
  nod: -0.1 + Math.max(0, Math.sin(t * 2.6)) * -0.22,
  turn: Math.sin(t * 0.5) * 0.5,
});
const graze = (t: number) => ({
  nod: 0.15 + Math.sin(t * 0.6) * 0.3,
  turn: Math.sin(t * 0.43) * 0.4,
});
const look = (t: number) => ({
  hop: Math.sin(t * 1.6) * 0.01,
  nod: Math.sin(t * 0.7) * 0.1,
  turn: Math.sin(t * 0.5) * 0.6,
});

const ORANGE = mix(Z.desertAccent.num, Z.padlock.num, 0.25);
const APE = mix(Z.desertAccent.num, Z.woodDark.num, 0.35);
const HIPPO = mix(Z.gateLight.num, Z.giftShop.num, 0.3);
const ICE_WHITE = mix(P.white, Z.sky.num, 0.12);
const SEAL = mix(Z.gateLight.num, Z.sky.num, 0.35);
const WALRUS = mix(Z.wood.num, Z.stoneDark.num, 0.45);
const ELEPHANT = mix(Z.gateLight.num, P.white, 0.28);
const RHINO = mix(Z.stoneDark.num, Z.gate.num, 0.35);
const CAMEL = mix(Z.path.num, Z.wood.num, 0.4);
const LION = mix(Z.path.num, Z.padlock.num, 0.4);
const MANE = mix(Z.woodDark.num, Z.desertAccent.num, 0.22);

/** A big cat's lean body: deep chest, tucked waist, muscled shoulders and haunches, square paws. */
function bigCat(k: Kit, chest: number): void {
  loft(k, LION, [
    [-0.78, 0.15, 0.64, 0.92],
    [-0.64, 0.27, 0.5, 1.02],
    [-0.4, 0.29, 0.52, 1.02],
    [-0.1, 0.26, 0.54, 1.0],
    [0.16, 0.31 * chest, 0.44, 1.06],
    [0.42, 0.37 * chest, 0.38, 1.18],
    [0.64, 0.31 * chest, 0.46, 1.2],
    [0.8, 0.16, 0.66, 1.1],
  ]);
  const paw = mix(LION, P.white, 0.25);
  for (const s of [-1, 1]) {
    // Straight, heavy forelegs under the shoulder blade.
    k.cyl(0.17, 0.125, 0.44, LION, { x: s * 0.22 * chest, y: 0.34, z: 0.46, rz: s * 0.05 }, 6);
    k.cyl(0.125, 0.105, 0.36, LION, { x: s * 0.22 * chest, z: 0.46 }, 6);
    k.box(0.24, 0.12, 0.32, paw, { x: s * 0.22 * chest, z: 0.52 });
    // Haunch, then the hock angled back.
    k.ball(0.25, LION, { x: s * 0.17, y: 0.68, z: -0.5, sx: 0.6, sy: 1.2, sz: 1.1 }, 1);
    k.cyl(0.14, 0.095, 0.36, LION, { x: s * 0.2, y: 0.24, z: -0.66, rx: 0.35 }, 6);
    k.cyl(0.095, 0.095, 0.3, LION, { x: s * 0.2, z: -0.62, rx: -0.12 }, 6);
    k.box(0.21, 0.11, 0.3, paw, { x: s * 0.2, z: -0.55 });
  }
  // The tail, carried in a curve.
  for (const [y, z, rx] of [
    [0.86, -0.76, -1.9],
    [0.75, -1.02, -1.35],
    [0.8, -1.3, -0.7],
  ] as const)
    k.cyl(0.03, 0.038, 0.32, LION, { y, z, rx }, 5);
  k.cone(0.085, 0.26, MANE, { y: 1.02, z: -1.5, rx: -0.6 }, 5);
}

/** A long square muzzle, a straight nose and a heavy brow: no round cheeks. */
function bigCatFace(k: Kit): void {
  const pale = mix(LION, P.white, 0.28);
  k.box(0.34, 0.32, 0.34, LION, { y: -0.08, z: 0.06 });
  k.box(0.17, 0.12, 0.3, LION, { y: 0.06, z: 0.3, rx: 0.22 }); // bridge of the nose
  k.box(0.25, 0.15, 0.22, pale, { y: -0.1, z: 0.32 });
  k.box(0.17, 0.11, 0.17, pale, { y: -0.19, z: 0.31 }); // chin
  k.box(0.13, 0.07, 0.05, INK, { y: 0.04, z: 0.43 });
  k.box(0.16, 0.02, 0.02, INK, { y: -0.095, z: 0.432 });
  for (const s of [-1, 1]) {
    k.box(0.15, 0.06, 0.1, mix(LION, INK, 0.22), {
      x: s * 0.105,
      y: 0.145,
      z: 0.22,
      rz: s * 0.3,
      rx: 0.1,
    });
    k.box(0.07, 0.045, 0.03, P.gold, { x: s * 0.105, y: 0.095, z: 0.235, rz: s * 0.2 });
    k.box(0.028, 0.045, 0.035, INK, { x: s * 0.1, y: 0.095, z: 0.238 });
  }
}

const MEERKAT = mix(Z.path.num, Z.woodDark.num, 0.22);
const GREEN = Z.hedgeLight.num;

export const SPECIES: Readonly<Record<SpeciesId, Species>> = {
  gorilla: {
    body: (k) => {
      k.ball(0.46, FUR, { y: 0.62, z: -0.08, sx: 1.05, sy: 0.95, sz: 1.05 });
      k.ball(0.3, mix(FUR, P.white, 0.3), { y: 0.78, z: -0.28, sx: 1.1, sy: 0.75 }); // silver back
      for (const s of [-1, 1]) {
        k.ball(0.21, FUR, { x: s * 0.32, y: 0.78, z: 0.14 });
        k.cyl(0.14, 0.13, 0.75, FUR, { x: s * 0.42, z: 0.26, rz: s * 0.1, rx: -0.12 }, 6);
        k.ball(0.15, mix(FUR, P.white, 0.14), { x: s * 0.42, y: 0.1, z: 0.28 }, 0);
        k.cyl(0.14, 0.16, 0.34, FUR, { x: s * 0.24, z: -0.32 }, 6);
      }
    },
    head: (k) => {
      k.ball(0.3, FUR, { y: 0.14, sy: 1.1 });
      k.ball(0.16, FUR, { y: 0.4, z: -0.06 }, 0);
      const face = mix(FUR, P.white, 0.34);
      k.ball(0.2, face, { y: 0.06, z: 0.2, sx: 1.1, sy: 0.8, sz: 0.7 });
      k.box(0.36, 0.07, 0.12, FUR, { y: 0.21, z: 0.24 });
      eyes(k, 0.085, 0.175, 0.29, 0.036);
    },
    neck: [0, 0.92, 0.3],
    idle: (t) => ({
      hop: Math.sin(t * 1.7) * 0.012,
      nod: 0.1 + Math.sin(t * 0.8) * 0.12,
      turn: Math.sin(t * 0.5) * 0.6,
    }),
  },
  penguin: {
    body: (k) => {
      k.ball(0.3, INK, { y: 0.38, sy: 1.25, sz: 0.95 });
      k.ball(0.25, P.white, { y: 0.35, z: 0.09, sy: 1.2, sz: 0.95 });
      for (const s of [-1, 1]) {
        k.ball(0.2, INK, { x: s * 0.3, y: 0.42, sx: 0.28, sy: 1.1, sz: 0.6, rz: s * 0.35 }, 0);
        k.ball(0.1, P.gold, { x: s * 0.12, y: 0.04, z: 0.14, sy: 0.4, sz: 1.5 }, 0);
      }
    },
    head: (k) => {
      k.ball(0.22, INK, { y: 0.1 });
      for (const s of [-1, 1]) k.ball(0.11, P.white, { x: s * 0.08, y: 0.09, z: 0.13, sz: 0.7 }, 1);
      const beak = new THREE.ConeGeometry(0.065, 0.2, 5);
      beak.rotateX(Math.PI / 2);
      k.add(beak, P.gold, { y: 0.06, z: 0.29 });
      eyes(k, 0.085, 0.12, 0.2, 0.032);
    },
    neck: [0, 0.72, 0.01],
    idle: (t) => ({
      roll: Math.sin(t * 4.2) * 0.13,
      hop: Math.abs(Math.sin(t * 4.2)) * 0.03,
      turn: Math.sin(t * 0.9) * 0.7,
    }),
  },
  tortoise: {
    body: (k) => {
      const shell = mix(Z.hedge.num, Z.wood.num, 0.4);
      const skin = mix(Z.hedgeLight.num, Z.sand.num, 0.45);
      k.add(new THREE.SphereGeometry(0.42, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), shell, {
        y: 0.17,
        sy: 0.95,
        sz: 1.15,
      });
      k.cyl(0.46, 0.44, 0.09, mix(Z.sand.num, Z.wood.num, 0.45), { y: 0.13, sz: 1.15 }, 9);
      k.cyl(0.15, 0.22, 0.07, mix(shell, P.white, 0.3), { y: 0.53 }, 6);
      for (const s of [-1, 1])
        for (const z of [-0.3, 0.32]) k.cyl(0.1, 0.11, 0.2, skin, { x: s * 0.33, z }, 6);
    },
    head: (k) => {
      const skin = mix(Z.hedgeLight.num, Z.sand.num, 0.45);
      k.ball(0.11, skin, { z: 0.06, sz: 1.5 }, 0);
      k.ball(0.15, skin, { y: 0.08, z: 0.24 });
      eyes(k, 0.09, 0.14, 0.33, 0.032);
    },
    neck: [0, 0.26, 0.42],
    idle: (t) => ({ nod: -0.15 + Math.sin(t * 0.7) * 0.22, turn: Math.sin(t * 0.45) * 0.5 }),
  },
  giraffe: {
    body: (k) => {
      k.ball(0.42, TAN, { y: 1.42, sx: 0.85, sy: 0.85, sz: 1.4 });
      for (const s of [-1, 1])
        for (const z of [-0.36, 0.38]) {
          k.cyl(0.085, 0.075, 1.25, TAN, { x: s * 0.2, z }, 6);
          k.cyl(0.09, 0.095, 0.16, SPOT, { x: s * 0.2, z }, 6);
        }
      for (const [x, y, z] of [
        [0.33, 1.5, 0.18],
        [0.34, 1.38, -0.22],
        [-0.33, 1.52, -0.1],
        [-0.33, 1.36, 0.26],
        [0.1, 1.76, -0.15],
        [-0.1, 1.75, 0.2],
      ] as const)
        k.ball(0.12, SPOT, { x, y, z, sy: 0.9 }, 0);
      k.cyl(0.02, 0.025, 0.6, SPOT, { y: 0.95, z: -0.58, rx: 0.15 }, 4);
    },
    head: (k) => {
      k.cyl(0.11, 0.19, 1.45, TAN, { rx: 0.2 }, 7);
      for (let i = 0; i < 4; i++)
        for (const s of [-1, 1])
          k.ball(0.075, SPOT, { x: s * 0.12, y: 0.3 + i * 0.3, z: 0.07 + i * 0.06 }, 0);
      k.box(0.05, 1.25, 0.08, SPOT, { y: 0.15, z: -0.13, rx: 0.2 });
      k.ball(0.19, TAN, { y: 1.5, z: 0.36, sz: 1.2 });
      k.ball(0.13, mix(TAN, P.white, 0.4), { y: 1.42, z: 0.6, sz: 1.2 });
      eyes(k, 0.15, 1.57, 0.45, 0.042);
      for (const s of [-1, 1]) {
        k.cyl(0.025, 0.025, 0.2, TAN, { x: s * 0.07, y: 1.64, z: 0.3 }, 5);
        k.ball(0.045, SPOT, { x: s * 0.07, y: 1.86, z: 0.3 }, 0);
        k.ball(0.09, TAN, { x: s * 0.22, y: 1.58, z: 0.26, sy: 0.5, rz: s * 0.4 }, 0);
      }
    },
    neck: [0, 1.6, 0.42],
    idle: (t) => ({ nod: 0.08 + Math.sin(t * 0.6) * 0.16, turn: Math.sin(t * 0.4) * 0.45 }),
  },
  parrot: {
    body: (k) => {
      k.ball(0.17, Z.foliage.num, { y: 0.24, sy: 1.45, sz: 0.95 });
      k.ball(0.12, P.yellow, { y: 0.26, z: 0.08, sy: 1.4 }, 1);
      for (const s of [-1, 1])
        k.ball(0.13, Z.foliageDark.num, { x: s * 0.15, y: 0.24, z: -0.03, sx: 0.4, sy: 1.5 }, 0);
      k.box(0.12, 0.45, 0.05, Z.foliageDark.num, { y: -0.24, z: -0.14, rx: 0.2 });
    },
    head: (k) => {
      k.ball(0.15, Z.foliage.num, { y: 0.06 });
      k.ball(0.085, P.white, { y: 0.05, z: 0.09, sx: 1.4 }, 0);
      k.cone(0.06, 0.16, INK, { y: 0.05, z: 0.15, rx: 2.5 }, 5);
      k.cone(0.06, 0.17, P.yellow, { y: 0.16, z: -0.04, rx: -0.5 }, 4);
      eyes(k, 0.1, 0.09, 0.1, 0.028);
    },
    neck: [0, 0.46, 0.02],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 3)) ** 6 * 0.06,
      nod: Math.sin(t * 3) * 0.18,
      turn: Math.sin(t * 0.9) * 0.8,
    }),
  },
  tiger: {
    body: (k) => {
      quad(k, { c: ORANGE, r: 0.31, l: 0.66, y: 0.6, leg: 0.1, foot: P.white });
      k.ball(0.22, P.white, { y: 0.49, sz: 2.2, sx: 0.9 }, 1);
      hoops(k, 0.31, 0.66, 0.6, [-0.42, -0.2, 0.02, 0.24, 0.44]);
      for (let i = 0; i < 4; i++)
        k.cyl(
          0.045,
          0.045,
          0.24,
          i % 2 ? INK : ORANGE,
          { y: 0.68 + i * 0.13, z: -0.64 - i * 0.13, rx: -0.8 },
          5,
        );
    },
    head: (k) => {
      k.ball(0.25, ORANGE, { y: 0.05 });
      k.ball(0.14, P.white, { y: -0.04, z: 0.17, sx: 1.25, sy: 0.8 }, 1);
      k.ball(0.04, INK, { y: 0.0, z: 0.3 }, 0);
      ears(k, ORANGE, 0.17, 0.26, 0, 0.09);
      for (const x of [-0.1, 0, 0.1])
        k.box(0.03, 0.11, 0.04, INK, { x, y: 0.16, z: 0.19, rx: -0.5 });
      eyes(k, 0.1, 0.09, 0.2, 0.034);
    },
    neck: [0, 0.82, 0.62],
    idle: look,
  },
  orangutan: {
    body: (k) => {
      k.ball(0.36, APE, { y: 0.5, sy: 1.1, sz: 0.9 });
      for (const s of [-1, 1]) {
        k.cyl(0.1, 0.09, 0.8, APE, { x: s * 0.42, z: 0.12, rz: s * 0.16 }, 6);
        k.ball(0.1, mix(APE, INK, 0.4), { x: s * 0.42, y: 0.06, z: 0.14 }, 0);
        k.ball(0.15, APE, { x: s * 0.22, y: 0.12, z: 0.2, sz: 1.4 }, 0);
      }
    },
    head: (k) => {
      const face = mix(APE, INK, 0.45);
      k.ball(0.25, APE, { y: 0.14, sy: 1.1 });
      for (const s of [-1, 1])
        k.ball(0.14, face, { x: s * 0.16, y: 0.12, z: 0.13, sz: 0.5, sy: 1.2 }, 1);
      k.ball(0.15, mix(face, P.white, 0.25), { y: 0.03, z: 0.2, sy: 0.75 }, 1);
      k.cone(0.1, 0.22, APE, { y: -0.02, z: 0.22, rx: Math.PI - 0.3 }, 5);
      eyes(k, 0.065, 0.19, 0.22, 0.03);
    },
    neck: [0, 0.86, 0.08],
    idle: (t) => ({
      roll: Math.sin(t * 1.3) * 0.09,
      nod: Math.sin(t * 0.9) * 0.12,
      turn: Math.sin(t * 0.55) * 0.6,
    }),
  },
  hippo: {
    body: (k) => {
      quad(k, { c: HIPPO, r: 0.52, l: 0.85, y: 0.58, leg: 0.17 });
      k.cyl(0.03, 0.05, 0.28, HIPPO, { y: 0.5, z: -0.86 }, 4);
    },
    head: (k) => {
      const pale = mix(HIPPO, P.white, 0.25);
      k.ball(0.32, HIPPO, { z: 0.06 });
      k.ball(0.3, pale, { y: -0.1, z: 0.36, sx: 1.2, sy: 0.75, sz: 0.95 });
      for (const s of [-1, 1]) {
        k.ball(0.05, INK, { x: s * 0.13, y: 0.06, z: 0.56 }, 0);
        k.ball(0.09, HIPPO, { x: s * 0.17, y: 0.26, z: 0.14 }, 0);
        k.box(0.06, 0.09, 0.05, P.white, { x: s * 0.2, y: -0.3, z: 0.5 });
      }
      ears(k, HIPPO, 0.24, 0.29, -0.06, 0.075);
      eyes(k, 0.18, 0.28, 0.21, 0.04);
    },
    neck: [0, 0.72, 0.78],
    idle: (t) => ({
      hop: Math.sin(t * 1.1) * 0.012,
      nod: -0.5 * Math.max(0, Math.sin(t * 0.6)) ** 4,
      turn: Math.sin(t * 0.4) * 0.35,
    }),
  },
  tapir: {
    body: (k) => {
      quad(k, { c: INK, r: 0.36, l: 0.66, y: 0.56, leg: 0.1 });
      k.ball(0.37, P.white, { y: 0.585, z: -0.17, sx: 0.95, sy: 0.96, sz: 1.2 });
    },
    head: (k) => {
      k.ball(0.22, INK, { z: 0.08, sz: 1.3 });
      k.cyl(0.07, 0.11, 0.3, INK, { y: -0.02, z: 0.3, rx: 1.95 }, 6);
      ears(k, INK, 0.14, 0.2, -0.02, 0.08);
      for (const s of [-1, 1]) {
        k.ball(0.035, P.white, { x: s * 0.14, y: 0.27, z: 0 }, 0);
        k.ball(0.04, P.white, { x: s * 0.15, y: 0.08, z: 0.24 }, 0);
        k.ball(0.022, INK, { x: s * 0.165, y: 0.08, z: 0.265 }, 0);
      }
    },
    neck: [0, 0.68, 0.6],
    idle: graze,
  },
  seal: {
    body: (k) => {
      k.ball(0.29, SEAL, { y: 0.25, z: 0.05, sy: 0.85, sz: 1.5 });
      k.ball(0.17, SEAL, { y: 0.15, z: -0.45, sy: 0.75, sz: 1.5 }, 1);
      k.ball(0.22, SEAL, { y: 0.42, z: 0.3, sy: 1.2 }, 1);
      for (const s of [-1, 1]) {
        k.ball(0.15, mix(SEAL, INK, 0.25), { x: s * 0.32, y: 0.07, z: 0.2, sy: 0.3, sx: 1.4 }, 0);
        k.ball(0.12, mix(SEAL, INK, 0.25), { x: s * 0.12, y: 0.1, z: -0.75, sy: 0.35, sz: 1.5 }, 0);
      }
    },
    head: (k) => {
      k.ball(0.19, SEAL, { y: 0.1, z: 0.04 });
      k.ball(0.1, mix(SEAL, P.white, 0.45), { y: 0.05, z: 0.2, sx: 1.3 }, 1);
      k.ball(0.035, INK, { y: 0.1, z: 0.3 }, 0);
      eyes(k, 0.085, 0.15, 0.17, 0.034);
    },
    neck: [0, 0.6, 0.36],
    idle: (t) => ({
      roll: Math.sin(t * 1.5) * 0.06,
      nod: -0.15 + Math.sin(t * 2.2) * 0.15,
      turn: Math.sin(t * 0.7) * 0.6,
    }),
  },
  polarBear: {
    body: (k) =>
      quad(k, {
        c: ICE_WHITE,
        r: 0.44,
        l: 0.78,
        y: 0.68,
        leg: 0.15,
        foot: mix(ICE_WHITE, Z.gate.num, 0.2),
      }),
    head: (k) => {
      k.ball(0.25, ICE_WHITE, { y: 0.02, z: 0.06 });
      k.ball(0.14, ICE_WHITE, { y: -0.05, z: 0.28, sy: 0.85, sz: 1.2 }, 1);
      k.ball(0.055, INK, { y: -0.01, z: 0.45 }, 0);
      ears(k, ICE_WHITE, 0.17, 0.22, 0, 0.08);
      eyes(k, 0.1, 0.08, 0.26, 0.032);
    },
    neck: [0, 0.9, 0.78],
    idle: look,
  },
  walrus: {
    body: (k) => {
      k.ball(0.5, WALRUS, { y: 0.42, sy: 0.85, sz: 1.35 });
      k.ball(0.28, WALRUS, { y: 0.2, z: -0.65, sy: 0.75, sz: 1.5 }, 1);
      k.ball(0.38, WALRUS, { y: 0.66, z: 0.38, sy: 1.1 });
      for (const s of [-1, 1])
        k.ball(0.22, mix(WALRUS, INK, 0.25), { x: s * 0.5, y: 0.1, z: 0.35, sy: 0.35, sx: 1.4 }, 0);
    },
    head: (k) => {
      k.ball(0.27, WALRUS, { y: 0.05, z: 0.05 });
      for (const s of [-1, 1]) {
        k.ball(0.14, mix(WALRUS, P.white, 0.4), { x: s * 0.1, y: -0.03, z: 0.26 }, 1);
        k.cone(0.045, 0.42, P.white, { x: s * 0.11, y: -0.08, z: 0.32, rx: Math.PI }, 5);
      }
      k.ball(0.06, INK, { y: 0.07, z: 0.34 }, 0);
      eyes(k, 0.13, 0.17, 0.24, 0.034);
    },
    neck: [0, 0.95, 0.5],
    idle: (t) => ({
      hop: Math.sin(t * 1.2) * 0.015,
      nod: Math.sin(t * 0.6) * 0.14,
      turn: Math.sin(t * 0.4) * 0.45,
    }),
  },
  arcticFox: {
    body: (k) => {
      const shade = mix(ICE_WHITE, Z.gateLight.num, 0.2);
      quad(k, { c: ICE_WHITE, r: 0.2, l: 0.38, y: 0.36, leg: 0.06, foot: shade });
      k.ball(0.14, ICE_WHITE, { y: 0.45, z: -0.5, sz: 2, rx: 0.4 }, 1);
      k.ball(0.09, shade, { y: 0.56, z: -0.74 }, 0);
    },
    head: (k) => {
      k.ball(0.17, ICE_WHITE, { y: 0.03 });
      const nose = new THREE.ConeGeometry(0.1, 0.22, 6);
      nose.rotateX(Math.PI / 2);
      k.add(nose, ICE_WHITE, { z: 0.22 });
      k.ball(0.035, INK, { z: 0.33 }, 0);
      for (const s of [-1, 1]) {
        k.cone(0.08, 0.2, ICE_WHITE, { x: s * 0.11, y: 0.14, rz: -s * 0.2 }, 4);
        k.cone(0.045, 0.12, INK, { x: s * 0.11, y: 0.15, z: 0.04, rz: -s * 0.2 }, 4);
      }
      eyes(k, 0.075, 0.07, 0.14, 0.028);
    },
    neck: [0, 0.54, 0.36],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 1.4)) ** 10 * 0.22,
      nod: Math.sin(t * 1.4) * 0.15,
      turn: Math.sin(t * 0.8) * 0.7,
    }),
  },
  puffin: {
    body: (k) => {
      k.ball(0.2, INK, { y: 0.28, sy: 1.2 });
      k.ball(0.17, P.white, { y: 0.27, z: 0.06, sy: 1.15 });
      for (const s of [-1, 1]) {
        k.ball(0.13, INK, { x: s * 0.19, y: 0.3, sx: 0.3, sy: 1.1 }, 0);
        k.ball(0.06, ORANGE, { x: s * 0.08, y: 0.03, z: 0.1, sy: 0.4, sz: 1.5 }, 0);
      }
    },
    head: (k) => {
      k.ball(0.16, INK, { y: 0.07 });
      for (const s of [-1, 1]) k.ball(0.1, P.white, { x: s * 0.07, y: 0.06, z: 0.07 }, 1);
      k.ball(0.09, ORANGE, { y: 0.03, z: 0.2, sx: 0.5, sy: 1.15, sz: 1.2 }, 0);
      k.ball(0.06, P.yellow, { y: 0.04, z: 0.15, sx: 0.8, sy: 1.5, sz: 0.5 }, 0);
      eyes(k, 0.085, 0.1, 0.14, 0.025);
    },
    neck: [0, 0.5, 0.02],
    idle: (t) => ({
      roll: Math.sin(t * 3.4) * 0.12,
      hop: Math.abs(Math.sin(t * 3.4)) * 0.03,
      turn: Math.sin(t * 0.8) * 0.8,
    }),
  },
  snake: {
    body: (k) => {
      const c = GREEN;
      const d = mix(c, Z.jungleAccent.num, 0.5);
      k.add(new THREE.TorusGeometry(0.3, 0.1, 5, 12), c, { y: 0.1, rx: Math.PI / 2 });
      k.add(new THREE.TorusGeometry(0.19, 0.09, 5, 10), d, { y: 0.24, rx: Math.PI / 2 });
      k.cyl(0.075, 0.09, 0.42, c, { y: 0.26, z: 0.1, rx: 0.15 }, 6);
    },
    head: (k) => {
      k.ball(0.12, GREEN, { z: 0.06, sy: 0.75, sz: 1.35 }, 1);
      k.box(0.025, 0.015, 0.18, Z.desertAccent.num, { y: -0.02, z: 0.28 });
      eyes(k, 0.075, 0.06, 0.12, 0.028);
    },
    neck: [0, 0.68, 0.16],
    idle: (t) => ({
      roll: Math.sin(t * 1.8) * 0.14,
      nod: Math.sin(t * 1.1) * 0.12,
      turn: Math.sin(t * 0.9) * 0.7,
    }),
  },
  slither: {
    // One link of the body; `buildAnimals` strings them along the snake's own track.
    body: (k) => {
      k.ball(0.1, GREEN, { y: 0.09, sy: 0.85, sz: 1.35 }, 1);
      k.ball(0.06, mix(GREEN, Z.jungleAccent.num, 0.5), { y: 0.15, sz: 1.5, sy: 0.6 }, 0);
    },
    head: (k) => {
      k.ball(0.13, GREEN, { y: 0.12, z: 0.06, sy: 0.7, sz: 1.5 }, 1);
      k.box(0.025, 0.015, 0.2, Z.desertAccent.num, { y: 0.1, z: 0.32 });
      eyes(k, 0.08, 0.17, 0.14, 0.03);
    },
    neck: [0, 0, 0],
    idle: () => ({}),
  },
  lizard: {
    body: (k) => reptile(k, GREEN, P.yellow),
    head: (k) => reptileHead(k, GREEN),
    neck: [0, 0.22, 0.42],
    idle: bask,
  },
  komodo: {
    body: (k) =>
      reptile(k, mix(Z.gate.num, Z.hedge.num, 0.3), mix(Z.gateLight.num, Z.hedgeLight.num, 0.3)),
    head: (k) => {
      reptileHead(k, mix(Z.gate.num, Z.hedge.num, 0.3));
      k.box(0.03, 0.015, 0.16, P.yellow, { y: -0.03, z: 0.34 });
    },
    neck: [0, 0.22, 0.42],
    idle: (t) => ({ nod: Math.sin(t * 0.8) * 0.12, turn: Math.sin(t * 0.6) * 0.7 }),
  },
  gila: {
    body: (k) => {
      reptile(k, ORANGE, mix(ORANGE, P.yellow, 0.45));
      for (const z of [-0.26, -0.02, 0.22])
        k.add(new THREE.TorusGeometry(0.17, 0.045, 4, 9), INK, { y: 0.17, z, sy: 0.75 });
      for (const z of [-1.0, -0.72]) k.ball(0.095, INK, { y: 0.15, z, sz: 0.7 }, 0);
    },
    head: (k) => {
      reptileHead(k, INK);
      k.ball(0.12, ORANGE, { y: 0.03, z: 0.02, sx: 1.1, sy: 0.7 }, 0);
    },
    neck: [0, 0.22, 0.42],
    idle: bask,
  },
  camel: {
    body: (k) => {
      // One back: both humps rise out of it and fall away into shoulder and rump.
      const hump = (z: number): number =>
        0.4 * Math.exp(-(Math.abs((z + 0.3) / 0.2) ** 2.6)) +
        0.38 * Math.exp(-(Math.abs((z - 0.24) / 0.2) ** 2.6));
      const line: readonly (readonly [number, number, number, number])[] = [
        [-0.74, 0.1, 1.02, 1.24],
        [-0.64, 0.25, 0.86, 1.36],
        [-0.5, 0.31, 0.78, 1.4],
        [-0.4, 0.33, 0.75, 1.4],
        [-0.3, 0.34, 0.73, 1.4],
        [-0.2, 0.35, 0.72, 1.39],
        [-0.1, 0.35, 0.71, 1.38],
        [0.0, 0.36, 0.7, 1.38],
        [0.12, 0.36, 0.7, 1.39],
        [0.24, 0.36, 0.7, 1.4],
        [0.36, 0.35, 0.71, 1.4],
        [0.48, 0.31, 0.75, 1.39],
        [0.62, 0.24, 0.84, 1.34],
        [0.76, 0.13, 0.98, 1.24],
      ];
      loft(
        k,
        CAMEL,
        line.map(([z, w, lo, hi]) => [z, w, lo, hi, hump(z)] as const),
        12,
      );
      const foot = mix(CAMEL, Z.woodDark.num, 0.4);
      for (const s of [-1, 1])
        for (const z of [-0.48, 0.46]) {
          k.cyl(0.12, 0.07, 0.5, CAMEL, { x: s * 0.2, y: 0.5, z }, 6);
          k.ball(0.075, CAMEL, { x: s * 0.2, y: 0.5, z }, 0);
          k.cyl(0.065, 0.06, 0.48, CAMEL, { x: s * 0.2, z }, 6);
          k.cyl(0.085, 0.1, 0.08, foot, { x: s * 0.2, z: z + 0.02 }, 6);
        }
      k.cyl(0.02, 0.03, 0.45, foot, { y: 0.72, z: -0.76 }, 4);
    },
    head: (k) => {
      // The neck dips forward, then climbs: a soft S.
      for (const [y, z, r0, r1, rx] of [
        [-0.12, -0.1, 0.17, 0.13, 1.05],
        [0.08, 0.2, 0.135, 0.115, 0.6],
        [0.34, 0.37, 0.12, 0.1, 0.2],
      ] as const)
        k.cyl(r1, r0, 0.4, CAMEL, { y, z, rx }, 8);
      k.ball(0.15, CAMEL, { y: 0.74, z: 0.5, sz: 1.25 }, 1);
      k.box(0.17, 0.15, 0.24, CAMEL, { y: 0.6, z: 0.66, rx: 0.15 });
      k.box(0.15, 0.1, 0.1, mix(CAMEL, P.white, 0.35), { y: 0.59, z: 0.79 });
      ears(k, CAMEL, 0.11, 0.88, 0.4, 0.055);
      eyes(k, 0.115, 0.79, 0.58, 0.03);
    },
    neck: [0, 1.15, 0.62],
    idle: (t) => ({ nod: Math.sin(t * 0.7) * 0.08, turn: Math.sin(t * 0.45) * 0.35 }),
  },
  zebra: {
    body: (k) => {
      quad(k, { c: P.white, r: 0.31, l: 0.6, y: 0.82, leg: 0.075, foot: INK });
      hoops(k, 0.31, 0.6, 0.82, [-0.42, -0.25, -0.08, 0.09, 0.26, 0.42]);
      k.cyl(0.02, 0.03, 0.4, INK, { y: 0.55, z: -0.62, rx: 0.15 }, 4);
    },
    head: (k) => {
      k.cyl(0.12, 0.17, 0.55, P.white, { rx: 0.5 }, 7);
      for (const i of [0, 1, 2])
        k.add(new THREE.TorusGeometry(0.145 - i * 0.012, 0.025, 3, 8), INK, {
          y: 0.12 + i * 0.15,
          z: 0.07 + i * 0.08,
          rx: Math.PI / 2 + 0.5,
        });
      k.box(0.05, 0.6, 0.1, INK, { y: 0.02, z: -0.1, rx: 0.5 });
      k.ball(0.16, P.white, { y: 0.55, z: 0.36, sz: 1.4 });
      k.ball(0.11, INK, { y: 0.48, z: 0.56 }, 1);
      ears(k, P.white, 0.1, 0.72, 0.24, 0.07);
      eyes(k, 0.115, 0.6, 0.42, 0.034);
    },
    neck: [0, 0.95, 0.5],
    idle: graze,
  },
  lion: {
    body: (k) => {
      bigCat(k, 1.15);
      // The mane runs down over the chest.
      for (let i = 0; i < 9; i++) {
        const x = ((i % 3) - 1) * 0.15;
        const row = Math.floor(i / 3);
        k.cone(
          0.13,
          0.42,
          row % 2 ? mix(MANE, INK, 0.25) : MANE,
          {
            x,
            y: 1.0 - row * 0.17,
            z: 0.8 - row * 0.07,
            rx: 2.75,
            rz: -x * 0.9,
          },
          4,
        );
      }
    },
    head: (k) => {
      bigCatFace(k);
      // Layered locks swept back from the face, darker and longer behind.
      const layer = (
        n: number,
        r: number,
        z: number,
        len: number,
        w: number,
        back: number,
        color: number,
      ) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const lock = new THREE.ConeGeometry(w, len, 4);
          lock.translate(0, len / 2, 0);
          lock.rotateX(-back);
          lock.rotateZ(-a);
          const long = 1 + 0.35 * Math.max(0, -Math.cos(a)); // heavier under the jaw
          k.add(lock, color, { x: Math.sin(a) * r, y: 0.05 + Math.cos(a) * r, z, s: long });
        }
      };
      k.ball(0.4, mix(MANE, INK, 0.28), { y: 0.04, z: -0.2, sz: 0.85 }, 1);
      layer(10, 0.2, 0.06, 0.26, 0.15, 0.95, mix(MANE, LION, 0.35));
      layer(11, 0.27, -0.07, 0.4, 0.2, 1.1, MANE);
      layer(10, 0.27, -0.2, 0.52, 0.24, 1.3, mix(MANE, INK, 0.28));
      for (const s of [-1, 1])
        k.cone(0.065, 0.12, LION, { x: s * 0.2, y: 0.25, z: 0.08, rz: -s * 0.4 }, 4);
    },
    neck: [0, 1.2, 0.76],
    // Slow and unhurried: chin up, surveying.
    idle: (t) => ({ nod: -0.06 + Math.sin(t * 0.35) * 0.05, turn: Math.sin(t * 0.28) * 0.5 }),
  },
  lioness: {
    body: (k) => {
      bigCat(k, 1);
      k.cyl(0.15, 0.22, 0.34, LION, { y: 0.94, z: 0.66, rx: 0.6 }, 7);
    },
    head: (k) => {
      bigCatFace(k);
      k.ball(0.22, LION, { y: 0.06, z: -0.04, sz: 0.95 }, 1);
      for (const s of [-1, 1]) {
        k.ball(0.075, LION, { x: s * 0.17, y: 0.25, z: -0.02, sz: 0.5 }, 0);
        k.ball(0.045, MANE, { x: s * 0.17, y: 0.25, z: 0.02, sz: 0.4 }, 0);
      }
    },
    neck: [0, 1.14, 0.8],
    idle: (t) => ({ nod: 0.04 + Math.sin(t * 0.5) * 0.08, turn: Math.sin(t * 0.4) * 0.55 }),
  },
  elephant: {
    body: (k) => {
      quad(k, { c: ELEPHANT, r: 0.62, l: 0.92, y: 1.05, leg: 0.2, foot: mix(ELEPHANT, INK, 0.2) });
      k.cyl(0.02, 0.04, 0.55, ELEPHANT, { y: 0.65, z: -0.92, rx: 0.1 }, 4);
    },
    head: (k) => {
      k.ball(0.42, ELEPHANT, { y: 0.12, z: 0.12 });
      for (const s of [-1, 1]) {
        k.ball(
          0.42,
          mix(ELEPHANT, INK, 0.1),
          { x: s * 0.55, y: 0.14, z: -0.04, sx: 0.85, sy: 1.1, sz: 0.2, ry: s * 0.35 },
          1,
        );
        k.cone(0.06, 0.45, P.white, { x: s * 0.2, y: -0.18, z: 0.42, rx: 2.0 }, 6);
      }
      const trunk = [
        [0.0, 0.5, 0.15],
        [-0.28, 0.58, 0.13],
        [-0.55, 0.58, 0.11],
        [-0.78, 0.66, 0.09],
      ] as const;
      for (const [y, z, r] of trunk) k.ball(r, ELEPHANT, { y, z, sy: 1.5 }, 1);
      eyes(k, 0.27, 0.2, 0.44, 0.042);
    },
    neck: [0, 1.3, 0.85],
    idle: (t) => ({
      nod: Math.sin(t * 0.8) * 0.14,
      turn: Math.sin(t * 0.5) * 0.3,
      roll: Math.sin(t * 0.8) * 0.015,
    }),
  },
  rhino: {
    body: (k) => {
      quad(k, { c: RHINO, r: 0.48, l: 0.85, y: 0.74, leg: 0.15, foot: mix(RHINO, INK, 0.25) });
      k.ball(0.3, mix(RHINO, P.white, 0.1), { y: 1.0, z: 0.4, sz: 0.9 }, 1);
    },
    head: (k) => {
      k.ball(0.26, RHINO, { z: 0.14, sz: 1.5 });
      k.ball(0.2, RHINO, { y: -0.06, z: 0.46 }, 1);
      k.cone(0.1, 0.48, mix(P.white, Z.path.num, 0.4), { y: 0.06, z: 0.55, rx: 0.15 }, 6);
      k.cone(0.07, 0.22, mix(P.white, Z.path.num, 0.4), { y: 0.14, z: 0.32, rx: 0.05 }, 6);
      ears(k, RHINO, 0.17, 0.27, -0.04, 0.085);
      eyes(k, 0.21, 0.08, 0.3, 0.036);
    },
    neck: [0, 0.78, 0.78],
    idle: graze,
  },
  meerkat: {
    body: (k) => {
      k.ball(0.14, MEERKAT, { y: 0.22, sy: 1.5 });
      k.ball(0.11, MEERKAT, { y: 0.42, sy: 1.4 }, 1);
      k.ball(0.09, mix(MEERKAT, P.white, 0.5), { y: 0.33, z: 0.07, sy: 1.9 }, 1);
      for (const s of [-1, 1]) {
        k.ball(0.055, MEERKAT, { x: s * 0.08, y: 0.03, z: 0.07, sz: 1.6, sy: 0.6 }, 0);
        k.cyl(0.025, 0.03, 0.17, MEERKAT, { x: s * 0.08, y: 0.32, z: 0.1, rx: 0.4 }, 4);
      }
      k.cyl(0.02, 0.035, 0.4, MEERKAT, { y: 0.08, z: -0.1, rx: -1.25 }, 4);
    },
    head: (k) => {
      k.ball(0.115, MEERKAT, { y: 0.06 });
      k.ball(0.06, mix(MEERKAT, P.white, 0.5), { y: 0.03, z: 0.1, sz: 1.3 }, 1);
      k.ball(0.022, INK, { y: 0.05, z: 0.18 }, 0);
      for (const s of [-1, 1]) {
        k.ball(0.042, INK, { x: s * 0.055, y: 0.08, z: 0.075 }, 0);
        k.ball(0.016, P.white, { x: s * 0.055, y: 0.09, z: 0.113 }, 0);
        k.ball(0.035, INK, { x: s * 0.11, y: 0.1, z: -0.02 }, 0);
      }
    },
    neck: [0, 0.57, 0.01],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.05,
      nod: Math.sin(t * 1.1) * 0.1,
      turn: Math.round(Math.sin(t * 0.9) * 1.6) * 0.5,
    }),
  },
};

type Home = readonly [
  x: number,
  z: number,
  face: number,
  scale: number,
  y?: number,
  /** Another look for this one (a lioness in the pride). */
  species?: SpeciesId,
];
const OUT = 0;
const IN = Math.PI;
const R = Math.PI / 2;
const L = -Math.PI / 2;

/**
 * Who lives where, by silhouette kind: meters from the block's middle (+z outward, +x along the
 * ring), which way each one faces, its scale, and its height over the pen's ground if it's up on
 * something. They stand clear of the centerpiece and inside the wall (animals.test.ts).
 */
export const PENS: Readonly<Record<string, { species: SpeciesId; homes: readonly Home[] }>> = {
  'gorilla-rock': {
    species: 'gorilla',
    homes: [
      [0.35, -2.4, IN, 0.95],
      [1.55, 0.55, R, 0.85],
      [-1.9, 1.9, L, 0.75],
    ],
  },
  'aviary-dome': {
    species: 'parrot',
    homes: [
      [1.2, 1.65, OUT, 1.05, 1.17],
      [1.5, 1.65, R, 0.95, 1.17],
      [-1.65, -1.2, IN, 1.05, 1.17],
      [0.35, -2.35, IN, 1.05, 1.17],
      [0, 0.1, R, 0.9, 2.86],
      [0.3, -0.5, IN, 0.9, 2.5],
    ],
  },
  'temple-ruin': {
    species: 'tiger',
    homes: [
      [-3.1, -0.4, IN, 1.15],
      [3.3, -0.2, OUT, 1.1],
      [0.2, -2.35, L, 0.9],
    ],
  },
  'rope-towers': {
    species: 'orangutan',
    homes: [
      [-2.1, 0.2, IN, 0.95, 2.24],
      [2.1, -0.1, OUT, 0.9, 1.64],
      [-0.4, -2.0, IN, 1.05],
      [4.2, 0.0, R, 0.9],
      [0.7, 2.0, OUT, 0.85],
    ],
  },
  'mud-pool': {
    species: 'hippo',
    homes: [
      [-0.6, -1.0, IN + 0.4, 1.0, -0.22],
      [1.15, -0.4, 2.2, 0.75, -0.16],
      [-1.35, 1.5, L, 0.6],
    ],
  },
  'log-shelter': {
    species: 'tapir',
    homes: [
      [1.6, -0.2, R, 1.1],
      [-3.6, -0.9, IN, 1.0],
      [3.4, 0.6, IN, 0.7],
    ],
  },
  'ice-floe': {
    species: 'penguin',
    homes: [
      [1.75, 0.2, R, 1],
      [1.5, 0.95, 1.2, 0.8],
      [-1.75, 0.3, L, 1],
      [-0.3, 1.8, OUT, 0.95],
      [0, 1.2, OUT, 0.75, 0.76],
      [-0.85, -0.9, IN, 0.7, 0.76],
    ],
  },
  'seal-rock': {
    species: 'seal',
    homes: [
      [0.5, -1.35, IN, 0.95],
      [-1.6, 0.6, L, 1],
      [1.35, -0.9, 2.3, 0.85],
      [-0.6, 2.1, OUT, 0.8],
    ],
  },
  'ice-cliff': {
    species: 'polarBear',
    homes: [
      [-2.6, -0.7, IN - 0.4, 1.1],
      [2.3, 0.9, OUT, 1],
      [1.9, -1.3, IN, 0.65],
    ],
  },
  'pebble-beach': {
    species: 'walrus',
    homes: [
      [-1.4, 0.6, IN, 1.15],
      [-3.9, -0.3, L, 1],
      [3.5, -0.6, IN, 1.05],
      [0.5, -1.7, IN, 0.75],
    ],
  },
  'den-mound': {
    species: 'arcticFox',
    homes: [
      [-1.7, -1.5, IN, 1.2],
      [1.8, -0.9, R, 1.1],
      [0.9, 2.4, OUT, 1.15],
    ],
  },
  'sea-stack': {
    species: 'puffin',
    homes: [
      [-2.2, 0.1, IN, 1.25, 2.72],
      [-0.2, 0.3, OUT, 1.25, 4.02],
      [1.75, -0.1, IN, 1.25, 1.82],
      [0.6, -1.5, IN, 1.2],
      [3.3, 1.0, OUT, 1.15],
      [-4.2, -0.2, IN, 1.2],
      [-3.7, 0.4, OUT, 1.1],
    ],
  },
  'shell-dome': {
    species: 'tortoise',
    homes: [
      [0.95, -2.0, IN, 0.9],
      [1.6, 0.5, R, 0.85],
      [-1.6, 1.4, L, 0.9],
      [0.2, 1.8, OUT, 0.6],
    ],
  },
  'coil-tower': {
    species: 'snake',
    homes: [
      [2.1, 2.1, 0.8, 1.05],
      [-0.35, -2.65, IN, 0.85],
    ],
  },
  'basking-rocks': {
    species: 'lizard',
    homes: [
      [-0.5, -0.4, IN, 0.9, 0.46],
      [-2.2, 0.5, L, 1.1, 0.9],
      [1.75, 1.3, OUT, 1, 0.6],
      [1.9, -0.5, IN, 1.05, 0.4],
      [-0.9, -2.0, L, 1],
    ],
  },
  'stone-keep': {
    species: 'komodo',
    homes: [
      [-3.1, -0.6, IN, 1.7],
      [3.1, 0.2, OUT, 1.55],
      [0.2, -2.2, R, 1.25],
    ],
  },
  'canyon-pen': {
    species: 'gila',
    homes: [
      [0.03, -1.5, IN, 1.25],
      [-2.0, -1.7, L, 1.05],
      [0.1, 2.1, OUT, 1.15],
      [2.1, -0.8, R, 0.9],
    ],
  },
  'corral-dunes': {
    species: 'camel',
    homes: [
      [-3.0, -0.5, L, 1.1],
      [3.1, 0.6, R, 1.0],
      [0.6, -1.75, IN + 0.9, 0.72],
    ],
  },
  'tall-trees': {
    species: 'giraffe',
    homes: [
      [-1.1, -1.4, IN, 0.95],
      [1.55, 0.5, R, 0.8],
      [-1.7, 1.6, L, 0.9],
    ],
  },
  'grass-plain': {
    species: 'zebra',
    homes: [
      [-1.75, 0.5, IN, 1],
      [0.6, -1.65, 2.2, 0.95],
      [1.3, 2.2, OUT, 0.8],
    ],
  },
  'pride-rock': {
    species: 'lion',
    homes: [
      [-1.2, 0.1, L, 1.0, 2.38],
      [-1.75, -1.7, IN + 0.5, 1.1],
      [3.0, 0.3, IN - 0.4, 1.0, 0, 'lioness'],
      [0.5, -2.0, R, 0.85, 0, 'lioness'],
    ],
  },
  waterhole: {
    species: 'elephant',
    homes: [
      [-3.4, -0.3, R - 0.2, 1.1],
      [2.9, 0.1, L, 1.0],
      [1.3, -1.9, L - 0.3, 0.55],
    ],
  },
  'mud-wallow': {
    species: 'rhino',
    homes: [
      [-0.7, -1.4, IN, 0.95, -0.12],
      [1.75, -0.3, 2.4, 0.85],
      [-1.4, 1.5, L, 0.6],
    ],
  },
  'burrow-mound': {
    species: 'meerkat',
    homes: [
      [-3.3, 0.5, IN, 1.5, 0.54],
      [3.4, 0.2, OUT, 1.5, 0.5],
      [1.8, -0.9, IN, 1.5],
      [-1.9, -0.8, 2.6, 1.4],
      [2.1, 1.3, OUT, 1.4],
      [-4.9, 0.8, OUT, 1.3],
      [4.7, -0.7, IN, 1.3],
    ],
  },
};

interface Animal {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  phase: number;
}

const HOME_BIOME = {
  gorilla: 'jungle',
  parrot: 'jungle',
  tiger: 'jungle',
  orangutan: 'jungle',
  hippo: 'jungle',
  tapir: 'jungle',
  penguin: 'arctic',
  seal: 'arctic',
  polarBear: 'arctic',
  walrus: 'arctic',
  arcticFox: 'arctic',
  puffin: 'arctic',
  tortoise: 'desert',
  snake: 'desert',
  slither: 'desert',
  lizard: 'desert',
  komodo: 'desert',
  gila: 'desert',
  camel: 'desert',
  giraffe: 'savannah',
  zebra: 'savannah',
  lion: 'savannah',
  lioness: 'savannah',
  elephant: 'savannah',
  rhino: 'savannah',
  meerkat: 'savannah',
} as const satisfies Record<SpeciesId, BiomeId>;

/** Animals are a few centimeters a facet on the TV: only the big shapes get the rounder ball. */
class SmallKit extends Kit {
  override ball(r: number, color: number, at: Place = {}, detail = 1): this {
    return super.ball(r, color, at, r >= 0.2 ? detail : 0);
  }
}

export function speciesGeometry(id: SpeciesId): {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
} {
  const body = new SmallKit();
  const head = new SmallKit();
  SPECIES[id].body(body);
  SPECIES[id].head(head);
  const solid = dropUndersides(body.build());
  // Its own patch of shade, in the pen's ground color: far cheaper than a real shadow.
  solid.computeBoundingBox();
  const box = solid.boundingBox!;
  const shade = new THREE.CircleGeometry(1, 8);
  shade.rotateX(-Math.PI / 2);
  const under = new Kit();
  under.add(shade, mix(TONES[HOME_BIOME[id]].ground, INK, 0.3), {
    y: 0.035,
    z: (box.min.z + box.max.z) / 2,
    sx: (box.max.x - box.min.x) * 0.52,
    sz: (box.max.z - box.min.z) * 0.52,
  });
  return {
    body: share(new Kit().raw(solid).raw(under.build()).build()),
    head: share(dropUndersides(head.build())),
  };
}

export interface AnimalsModel {
  readonly root: THREE.Group;
  readonly count: number;
  update(t: number): void;
  dispose(): void;
}

/** A slithering snake: this many links, this far apart (m). */
const LINKS = 19;
const LINK_M = 0.135;

interface Track {
  x: number;
  z: number;
  y: number;
  /** Where on the track this snake starts (m). */
  start: number;
  /** The point `s` meters along. */
  at: (s: number) => { x: number; z: number };
}

/**
 * Two snakes on one winding loop round the stone cobra, half a lap apart so they never meet. The loop
 * stays between the cobra's coils and the pen's wall.
 */
function slitherTracks(map: MapDef, block: MapDef['blocks'][number]): Track[] {
  const mid = spotIn(map, block, 0, 0);
  const local = block.outline.map((p) => ({ x: p.x - mid.x, z: p.z - mid.z }));
  const N = 48;
  const free = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    return Math.min(1.95, reach(local, Math.sin(a), Math.cos(a)) * 0.88 - 0.28);
  });
  // Smoothed, but never past the free room on either side.
  const room = free.map((_, i) => {
    let sum = 0;
    for (let d = -3; d <= 3; d++) sum += Math.min(free[(i + d + N) % N]!, free[i]!);
    return sum / 7;
  });
  const MEAN = 1.75;
  const at = (s: number): { x: number; z: number } => {
    const a = s / MEAN;
    const f = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * N;
    const i = Math.floor(f);
    const r = lerp(room[i % N]!, room[(i + 1) % N]!, f - i) + 0.13 * Math.sin(a * 11);
    return { x: mid.x + Math.sin(a) * r, z: mid.z + Math.cos(a) * r };
  };
  const y = block.floorHeight + PEN_GROUND_M;
  return [0, Math.PI * MEAN].map((start) => ({ x: mid.x, z: mid.z, y, start, at }));
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const size = new THREE.Vector3();

/** Poses one animal's two matrices at time `t`. */
function poseAnimal(
  sp: Species,
  a: Animal,
  t: number,
  body: THREE.Matrix4,
  head: THREE.Matrix4,
): void {
  const p = sp.idle(t + a.phase);
  q.setFromEuler(e.set(p.pitch ?? 0, a.yaw, p.roll ?? 0, 'YXZ'));
  body.compose(v.set(a.x, a.y + (p.hop ?? 0), a.z), q, size.setScalar(a.s));
  q.setFromEuler(e.set(p.nod ?? 0, p.turn ?? 0, 0, 'YXZ'));
  head.compose(v.set(...sp.neck), q, size.setScalar(1)).premultiply(body);
}

/** A 1 m animal shows from this far (m); it grows with the square root of its size. */
const SHOW_M = 24;

/**
 * Every animal on the map in one batched mesh: one draw call a view whatever the species, and three.js
 * skips the ones outside each camera.
 */
export function buildAnimals(map: MapDef, material: THREE.Material): AnimalsModel {
  const root = new THREE.Group();
  root.name = 'zoo-animals';
  const herd: { id: SpeciesId; a: Animal }[] = [];
  for (const block of map.blocks) {
    const pen = PENS[block.silhouette ?? ''];
    pen?.homes.forEach(([x, z, face, s, up = 0, id], i) => {
      const at = spotIn(map, block, x, z);
      const y = block.floorHeight + PEN_GROUND_M + up;
      herd.push({
        id: id ?? pen.species,
        a: { x: at.x, y, z: at.z, yaw: at.yaw + face, s, phase: i * 2.3 },
      });
    });
  }
  const trails = map.blocks.flatMap((b) =>
    b.silhouette === 'coil-tower' ? slitherTracks(map, b) : [],
  );
  if (!herd.length) return { root, count: 0, update() {}, dispose() {} };

  const geos = new Map<SpeciesId, ReturnType<typeof speciesGeometry>>();
  for (const { id } of herd) if (!geos.has(id)) geos.set(id, speciesGeometry(id));
  if (trails.length) geos.set('slither', speciesGeometry('slither'));
  let verts = 0;
  let faces = 0;
  for (const g of geos.values())
    for (const part of [g.body, g.head]) {
      verts += part.getAttribute('position').count;
      faces += part.index!.count;
    }
  const mesh = new THREE.BatchedMesh(
    herd.length * 2 + trails.length * (LINKS + 1),
    verts,
    faces,
    material,
  );
  mesh.name = 'animals';
  mesh.sortObjects = false;
  mesh.frustumCulled = false; // each animal is culled on its own
  const ids = new Map<SpeciesId, [number, number]>();
  const tall = new Map<SpeciesId, number>();
  for (const [id, g] of geos) {
    g.body.computeBoundingBox();
    tall.set(id, g.body.boundingBox!.getSize(new THREE.Vector3()).length());
    ids.set(id, [mesh.addGeometry(g.body), mesh.addGeometry(g.head)]);
    g.body.dispose();
    g.head.dispose();
  }
  const list = herd.map(({ id, a }) => {
    const [body, head] = ids.get(id)!;
    const far = SHOW_M * Math.sqrt(tall.get(id)! * a.s);
    return { sp: SPECIES[id], a, body: mesh.addInstance(body), head: mesh.addInstance(head), far };
  });
  const snakes = trails.map((track) => {
    const [link, head] = ids.get('slither')!;
    return {
      track,
      links: Array.from({ length: LINKS }, () => mesh.addInstance(link)),
      head: mesh.addInstance(head),
    };
  });
  // Each camera draws only the animals near it; the bigger the animal, the farther it shows.
  const eye = new THREE.Vector3();
  mesh.onBeforeRender = function (this: THREE.BatchedMesh, ...args) {
    eye.setFromMatrixPosition(args[2].matrixWorld);
    for (const h of list) {
      const near = Math.hypot(h.a.x - eye.x, h.a.z - eye.z) < h.far;
      this.setVisibleAt(h.body, near);
      this.setVisibleAt(h.head, near);
    }
    for (const k of snakes) {
      const near = Math.hypot(k.track.x - eye.x, k.track.z - eye.z) < SHOW_M * 1.3;
      for (const l of k.links) this.setVisibleAt(l, near);
      this.setVisibleAt(k.head, near);
    }
    THREE.BatchedMesh.prototype.onBeforeRender.apply(this, args);
  };
  root.add(mesh);

  const mb = new THREE.Matrix4();
  const mh = new THREE.Matrix4();
  const model: AnimalsModel = {
    root,
    count: herd.length,
    update(t) {
      for (const h of list) {
        poseAnimal(h.sp, h.a, t, mb, mh);
        mesh.setMatrixAt(h.body, mb);
        mesh.setMatrixAt(h.head, mh);
      }
      for (const k of snakes) {
        // Every link follows the one ahead along the same winding track, as a real snake does.
        const s = k.track.start + 0.5 * (t + Math.sin(t * 0.6));
        const place = (back: number, size1: number, out: THREE.Matrix4): void => {
          const a = k.track.at(s - back);
          const b = k.track.at(s - back - 0.08);
          q.setFromEuler(e.set(0, Math.atan2(a.x - b.x, a.z - b.z), 0, 'YXZ'));
          out.compose(v.set(a.x, k.track.y, a.z), q, size.setScalar(size1));
        };
        place(0, 1.15, mb);
        mesh.setMatrixAt(k.head, mb);
        let back = 0.08;
        k.links.forEach((l, i) => {
          const f = i / (LINKS - 1);
          const w = 1.2 * Math.min(0.85 + f, 1.15 - 0.8 * f ** 2);
          place(back, w, mb);
          back += LINK_M * w * 0.8;
          mesh.setMatrixAt(l, mb);
        });
      }
    },
    dispose: () => mesh.dispose(),
  };
  model.update(0);
  return model;
}
