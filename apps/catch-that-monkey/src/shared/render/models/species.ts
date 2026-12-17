// What every animal looks like (SPEC §6.5, §6.17): two pieces each, a body and a head on a neck pivot,
// facing +z with feet at y = 0. Shapes are lofted (`tube`, `loft`): one continuous skin through a few
// sections, so necks, shoulders and rumps grow out of each other, legs have joints, and markings are
// painted into the facets. Balls are for nothing but the odd joint.
import * as THREE from 'three';
import { theme } from '../../theme';
import { Kit, PALETTE as P, type Place } from '../kit';
import { mix } from './common';

const INK = theme.color.brandInk.num;
const Z = theme.zoo;
const WHITE = P.white;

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

export interface Species {
  body: (k: Kit) => void;
  head: (k: Kit) => void;
  /** The head's pivot on the body. */
  neck: [number, number, number];
  /** Idle pose at time t: the body's roll, pitch and hop, the head's pitch and yaw. */
  idle: (t: number) => { roll?: number; pitch?: number; hop?: number; nod?: number; turn?: number };
}

// ─── Building blocks ───────────────────────────────────────────────────────────────────────

/** A section of a tube: its middle, half width and (if it isn't round) half height. */
export type Section = readonly [x: number, y: number, z: number, w: number, h?: number];
/** A flat color, or one per facet: which span along the tube, and which way the facet faces. */
type Skin = number | ((span: number, out: THREE.Vector3, side: number) => number);

/** One skin through a run of oval sections, along any path; both ends are closed. */
export function tube(k: Kit, skin: Skin, path: readonly Section[], sides = 8): void {
  const at = path.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const dirs: THREE.Vector3[][] = [];
  const rings = path.map(([, , , w, h = w], i) => {
    const t = at[Math.min(i + 1, at.length - 1)]!.clone()
      .sub(at[Math.max(i - 1, 0)]!)
      .normalize();
    const ref = Math.abs(t.x) > 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const side = ref.addScaledVector(t, -ref.dot(t)).normalize();
    const up = new THREE.Vector3().crossVectors(t, side);
    const ring: THREE.Vector3[] = [];
    const out: THREE.Vector3[] = [];
    for (let j = 0; j < sides; j++) {
      const a = ((j + 0.5) / sides) * Math.PI * 2;
      const d = side
        .clone()
        .multiplyScalar(Math.cos(a) * w)
        .addScaledVector(up, Math.sin(a) * h);
      out.push(d.clone().normalize());
      ring.push(d.add(at[i]!));
    }
    dirs.push(out);
    return ring;
  });
  const byColor = new Map<number, number[]>();
  const tri = (c: number, ...v: THREE.Vector3[]): void => {
    const list = byColor.get(c) ?? [];
    byColor.set(c, list);
    for (const p of v) list.push(p.x, p.y, p.z);
  };
  const color = (span: number, j: number): number => {
    if (typeof skin === 'number') return skin;
    const n = (j + 1) % sides;
    return skin(span, dirs[span]![j]!.clone().add(dirs[span]![n]!).normalize(), j);
  };
  // `side`, `up` and the path are right-handed the same way everywhere, so one winding fits all.
  for (let j = 0; j < sides; j++) {
    const n = (j + 1) % sides;
    for (let i = 0; i + 1 < rings.length; i++) {
      const [a, b] = [rings[i]!, rings[i + 1]!];
      const c = color(i, j);
      tri(c, a[j]!, a[n]!, b[j]!);
      tri(c, a[n]!, b[n]!, b[j]!);
    }
    const last = rings.length - 1;
    tri(color(0, j), at[0]!, rings[0]![n]!, rings[0]![j]!);
    tri(color(last - 1, j), at[last]!, rings[last]![j]!, rings[last]![n]!);
  }
  for (const [c, pos] of byColor) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    k.add(g, c);
  }
}

/** The same tube on both sides of the body. */
export function pair(k: Kit, skin: Skin, path: readonly Section[], sides = 6): void {
  for (const s of [-1, 1])
    tube(
      k,
      skin,
      path.map(([x, y, z, w, h]) => [x * s, y, z, w, h ?? w] as const),
      sides,
    );
}

/** More sections along a path, `n` a span: room for stripes and patches. */
export function finer(path: readonly Section[], n: number): Section[] {
  const out: Section[] = [];
  for (let i = 0; i + 1 < path.length; i++)
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const [a, b] = [path[i]!, path[i + 1]!];
      const m = (u: number, v: number) => u + (v - u) * t;
      out.push([
        m(a[0], b[0]),
        m(a[1], b[1]),
        m(a[2], b[2]),
        m(a[3], b[3]),
        m(a[4] ?? a[3], b[4] ?? b[3]),
      ]);
    }
  out.push(path[path.length - 1]!);
  return out;
}

/** Small set-in eyes: a dark almond under a brow, with a glint. */
const eyes = (k: Kit, x: number, y: number, z: number, r: number, iris: number = INK): void => {
  for (const s of [-1, 1]) {
    const at = { x: s * x * 0.94, z, ry: s * 0.55 };
    k.box(r * 0.9, r * 1.3, r * 1.5, iris, { ...at, y: y - r * 0.65 });
    if (iris !== INK) k.box(r, r * 1.3, r * 0.65, INK, { ...at, y: y - r * 0.65, z: z + r * 0.1 });
    k.box(r * 0.95, r * 0.4, r * 0.4, WHITE, { ...at, y: y + r * 0.15, z: z + r * 0.35 });
  }
};

/** Leaf-shaped ears, cupped forward. */
const leafEars = (
  k: Kit,
  c: number,
  inner: number,
  x: number,
  y: number,
  z: number,
  h: number,
  splay = 0.5,
): void => {
  for (const s of [-1, 1]) {
    k.cone(h * 0.36, h, c, { x: s * x, y, z, rz: -s * splay, sz: 0.5 }, 5);
    k.cone(
      h * 0.22,
      h * 0.72,
      inner,
      { x: s * x, y: y + h * 0.06, z: z + h * 0.12, rz: -s * splay, sz: 0.35 },
      4,
    );
  }
};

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

const bask = (t: number) => ({
  nod: -0.1 - Math.max(0, Math.sin(t * 2.6)) * 0.22,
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

const FUR = mix(INK, Z.stoneDark.num, 0.22);
const TAN = mix(Z.savannahAccent.num, Z.path.num, 0.6);
const SPOT = mix(Z.woodDark.num, Z.desertAccent.num, 0.3);
const ORANGE = mix(Z.desertAccent.num, Z.padlock.num, 0.25);
const APE = mix(Z.desertAccent.num, Z.woodDark.num, 0.45);
const HIPPO = mix(mix(Z.gateLight.num, Z.giftShop.num, 0.2), Z.woodDark.num, 0.15);
const ICE_WHITE = mix(WHITE, Z.sand.num, 0.22);
const SEAL = mix(Z.gateLight.num, Z.sky.num, 0.35);
const WALRUS = mix(Z.wood.num, Z.stoneDark.num, 0.45);
const ELEPHANT = mix(Z.gateLight.num, WHITE, 0.24);
const RHINO = mix(Z.stoneDark.num, Z.gate.num, 0.35);
const CAMEL = mix(Z.path.num, Z.wood.num, 0.4);
const LION = mix(Z.path.num, Z.padlock.num, 0.4);
const IVORY = mix(WHITE, Z.sand.num, 0.45);
const MANE = mix(Z.woodDark.num, Z.desertAccent.num, 0.22);

/** A big cat's lean body: deep chest, tucked waist, muscled shoulders and haunches, square paws. */
function bigCat(k: Kit, chest: number, c = LION, tip = MANE, paw = mix(c, P.white, 0.25)): void {
  loft(k, c, [
    [-0.78, 0.15, 0.64, 0.92],
    [-0.64, 0.27, 0.5, 1.02],
    [-0.4, 0.29, 0.52, 1.02],
    [-0.1, 0.26, 0.54, 1.0],
    [0.16, 0.31 * chest, 0.44, 1.06],
    [0.42, 0.37 * chest, 0.38, 1.18],
    [0.64, 0.31 * chest, 0.46, 1.2],
    [0.8, 0.16, 0.66, 1.1],
  ]);
  for (const s of [-1, 1]) {
    // Straight, heavy forelegs under the shoulder blade.
    k.cyl(0.17, 0.125, 0.44, c, { x: s * 0.22 * chest, y: 0.34, z: 0.46, rz: s * 0.05 }, 6);
    k.cyl(0.125, 0.105, 0.36, c, { x: s * 0.22 * chest, z: 0.46 }, 6);
    k.box(0.24, 0.12, 0.32, paw, { x: s * 0.22 * chest, z: 0.52 });
    // Haunch, then the hock angled back.
    k.ball(0.25, c, { x: s * 0.17, y: 0.68, z: -0.5, sx: 0.6, sy: 1.2, sz: 1.1 }, 1);
    k.cyl(0.14, 0.095, 0.36, c, { x: s * 0.2, y: 0.24, z: -0.66, rx: 0.35 }, 6);
    k.cyl(0.095, 0.095, 0.3, c, { x: s * 0.2, z: -0.62, rx: -0.12 }, 6);
    k.box(0.21, 0.11, 0.3, paw, { x: s * 0.2, z: -0.55 });
  }
  // The tail, carried in a curve.
  for (const [y, z, rx] of [
    [0.86, -0.76, -1.9],
    [0.75, -1.02, -1.35],
    [0.8, -1.3, -0.7],
  ] as const)
    k.cyl(0.03, 0.038, 0.32, c, { y, z, rx }, 5);
  if (tip === MANE) k.cone(0.085, 0.26, tip, { y: 1.02, z: -1.5, rx: -0.6 }, 5);
  else
    for (const [y, z, rx] of [
      [0.8, -0.96, -1.6],
      [0.79, -1.16, -1.2],
      [0.9, -1.36, -0.7],
      [1.02, -1.48, -0.6],
    ] as const)
      k.cyl(0.042, 0.042, 0.07, tip, { y, z, rx }, 6);
}

/** A long square muzzle, a straight nose and a heavy brow: no round cheeks. */
function bigCatFace(k: Kit, c = LION, pale = mix(c, P.white, 0.28)): void {
  // Skull and muzzle in one piece: flat brow, straight nose, deep square jaw.
  tube(
    k,
    (n, d) => (n > 1 && d.y < 0.3 ? pale : c),
    [
      [0, -0.04, -0.12, 0.17, 0.18],
      [0, -0.01, 0.06, 0.195, 0.18],
      [0, -0.02, 0.19, 0.165, 0.16],
      [0, -0.055, 0.29, 0.125, 0.13],
      [0, -0.07, 0.4, 0.112, 0.115],
      [0, -0.085, 0.45, 0.085, 0.08],
    ],
    8,
  );
  k.box(0.13, 0.065, 0.05, INK, { y: 0.0, z: 0.415, rx: -0.25 });
  k.box(0.018, 0.07, 0.02, INK, { y: -0.075, z: 0.452 });
  for (const s of [-1, 1]) {
    k.box(0.085, 0.016, 0.1, INK, { x: s * 0.06, y: -0.1, z: 0.41, ry: s * 0.55, rz: -s * 0.1 });
    k.box(0.14, 0.05, 0.1, mix(c, INK, 0.2), {
      x: s * 0.1,
      y: 0.115,
      z: 0.19,
      rz: s * 0.28,
      rx: 0.2,
    });
    k.box(0.06, 0.04, 0.03, P.gold, { x: s * 0.112, y: 0.075, z: 0.23, ry: s * 0.5, rz: s * 0.2 });
    k.box(0.024, 0.04, 0.034, INK, { x: s * 0.108, y: 0.075, z: 0.234, ry: s * 0.5 });
  }
}

const MEERKAT = mix(Z.path.num, Z.woodDark.num, 0.22);
const GREEN = Z.hedgeLight.num;

/** A big lizard: one S-bend from neck to tail tip, elbows out. `fat` sets its build. */
function reptile(k: Kit, skin: Skin, limb: number, fat: number, tail: number): void {
  tube(
    k,
    skin,
    finer(
      [
        [0.02, 0.2, 0.5, 0.085 * fat, 0.075 * fat],
        [0.03, 0.2, 0.34, 0.13 * fat, 0.1 * fat],
        [0.0, 0.2, 0.12, 0.17 * fat, 0.125 * fat],
        [-0.04, 0.2, -0.14, 0.18 * fat, 0.125 * fat],
        [-0.03, 0.18, -0.36, 0.13 * fat, 0.1 * fat],
        [0.05, 0.14, -0.62, 0.085 * tail, 0.085 * tail],
        [0.16, 0.09, -0.9, 0.055 * tail, 0.06 * tail],
        [0.2, 0.05, -1.16, 0.028 * tail, 0.035 * tail],
        [0.14, 0.03, -1.4, 0.008],
      ],
      2,
    ),
  );
  const step = (z: number, knee: number, foot: number): void => {
    for (const s of [-1, 1]) {
      const swing = s * 0.05;
      tube(
        k,
        limb,
        [
          [s * 0.1, 0.2, z, 0.06 * fat],
          [s * 0.32, 0.24, z + knee + swing, 0.05 * fat],
          [s * 0.4, 0.05, z + foot + swing, 0.035 * fat],
        ],
        5,
      );
      for (const a of [-0.5, 0, 0.5])
        k.box(0.025, 0.03, 0.13, limb, {
          x: s * 0.41 + Math.sin(a) * 0.05,
          z: z + foot + swing + 0.05,
          ry: a + s * 0.3,
        });
    }
  };
  step(0.3, -0.08, 0.06);
  step(-0.3, 0.1, -0.02);
}
/** A flat wedge of a head with a jaw line. */
function reptileHead(k: Kit, c: number, jaw: number, s: number): void {
  tube(
    k,
    c,
    [
      [0, 0.0, -0.06, 0.08 * s, 0.07 * s],
      [0, 0.02, 0.06, 0.125 * s, 0.075 * s],
      [0, 0.005, 0.2, 0.085 * s, 0.055 * s],
      [0, -0.01, 0.33, 0.045 * s, 0.035 * s],
    ],
    6,
  );
  k.box(0.13 * s, 0.03, 0.26, jaw, { y: -0.065 * s, z: 0.14 });
  eyes(k, 0.095 * s, 0.065, 0.08, 0.034, P.gold);
}

/** A skull on a long neck: built around `from` (y, z), then sized and set on the neck's end at `to`. */
function skull(
  k: Kit,
  at: {
    from: readonly [number, number];
    to: readonly [number, number];
    size: number;
    snout: number;
  },
  part: (k: Kit) => void,
): void {
  const own = new Kit();
  part(own);
  const geo = own.build();
  geo.translate(0, -at.from[0], -at.from[1]);
  k.raw(geo, { y: at.to[0], z: at.to[1], s: at.size, sz: at.snout });
}

// ─── The animals ───────────────────────────────────────────────────────────────────────────

const SHAPES: Readonly<Record<SpeciesId, Species>> = {
  gorilla: {
    body: (k) => {
      // A silverback on his knuckles: shoulders high, back sloping down to short legs.
      const silver = mix(FUR, WHITE, 0.34);
      tube(
        k,
        (i, n) => (i < 4 && n.y > 0.3 ? silver : FUR),
        [
          [0, 0.5, -0.56, 0.12, 0.12],
          [0, 0.54, -0.44, 0.27, 0.25],
          [0, 0.6, -0.24, 0.32, 0.31],
          [0, 0.72, 0.0, 0.36, 0.35],
          [0, 0.86, 0.22, 0.44, 0.36],
          [0, 0.96, 0.4, 0.36, 0.28],
          [0, 1.02, 0.52, 0.2, 0.19],
        ],
        9,
      );
      pair(
        k,
        FUR,
        [
          [0.36, 0.98, 0.26, 0.17, 0.2],
          [0.5, 0.74, 0.3, 0.155],
          [0.53, 0.5, 0.28, 0.12],
          [0.49, 0.3, 0.38, 0.13],
          [0.45, 0.1, 0.46, 0.095],
        ],
        7,
      );
      pair(
        k,
        FUR,
        [
          [0.2, 0.52, -0.34, 0.19, 0.2],
          [0.3, 0.3, -0.2, 0.15],
          [0.27, 0.08, -0.32, 0.1],
        ],
        7,
      );
      const skin = mix(FUR, WHITE, 0.16);
      for (const s of [-1, 1]) {
        k.box(0.2, 0.13, 0.17, skin, { x: s * 0.45, z: 0.49 });
        k.box(0.17, 0.09, 0.3, skin, { x: s * 0.27, z: -0.26 });
      }
    },
    head: (k) => {
      const face = mix(FUR, WHITE, 0.24);
      // The skull rises to a crest at the back.
      tube(
        k,
        FUR,
        [
          [0, -0.16, 0.0, 0.2, 0.18],
          [0, 0.04, 0.06, 0.22, 0.21],
          [0, 0.22, 0.02, 0.19, 0.2],
          [0, 0.38, -0.06, 0.1, 0.14],
          [0, 0.45, -0.1, 0.03, 0.06],
        ],
        8,
      );
      k.box(0.36, 0.085, 0.13, FUR, { y: 0.155, z: 0.23, rx: 0.15 }); // brow
      k.box(0.27, 0.16, 0.1, face, { y: 0.02, z: 0.24 });
      tube(
        k,
        face,
        [
          [0, -0.08, 0.18, 0.16, 0.12],
          [0, -0.09, 0.33, 0.135, 0.095],
          [0, -0.1, 0.39, 0.09, 0.06],
        ],
        7,
      );
      for (const s of [-1, 1]) k.box(0.045, 0.035, 0.03, INK, { x: s * 0.05, y: -0.045, z: 0.385 });
      k.box(0.19, 0.016, 0.03, INK, { y: -0.125, z: 0.37 });
      eyes(k, 0.085, 0.125, 0.285, 0.026, mix(Z.wood.num, INK, 0.3));
    },
    neck: [0, 1.06, 0.52],
    idle: (t) => ({
      hop: Math.sin(t * 1.7) * 0.008,
      nod: 0.08 + Math.sin(t * 0.8) * 0.1,
      turn: Math.sin(t * 0.5) * 0.55,
    }),
  },
  parrot: {
    body: (k) => {
      const g = Z.foliage.num;
      const d = Z.foliageDark.num;
      tube(
        k,
        (i, n) => (n.z > 0.55 && i > 0 ? P.yellow : g),
        [
          [0, 0.02, -0.07, 0.06, 0.06],
          [0, 0.13, -0.02, 0.12, 0.12],
          [0, 0.28, 0.02, 0.145, 0.14],
          [0, 0.42, 0.03, 0.115, 0.115],
          [0, 0.5, 0.03, 0.08, 0.085],
        ],
        8,
      );
      // Folded wings: long flat blades that cross over the tail.
      for (const s of [-1, 1]) {
        tube(
          k,
          d,
          [
            [s * 0.12, 0.42, 0.0, 0.035, 0.07],
            [s * 0.155, 0.28, -0.04, 0.035, 0.11],
            [s * 0.12, 0.1, -0.12, 0.028, 0.08],
            [s * 0.05, -0.1, -0.2, 0.01, 0.02],
          ],
          6,
        );
        k.box(0.035, 0.05, 0.1, mix(INK, Z.gate.num, 0.5), { x: s * 0.06, y: -0.02, z: 0.03 });
      }
      for (const [x, l, c] of [
        [-0.035, 0.46, d],
        [0.035, 0.46, d],
        [0, 0.56, g],
      ] as const)
        tube(
          k,
          c,
          [
            [x, 0.08, -0.1, 0.035, 0.015],
            [x * 1.4, 0.08 - l * 0.6, -0.1 - l * 0.35, 0.034, 0.012],
            [x * 1.6, 0.08 - l, -0.1 - l * 0.55, 0.012, 0.006],
          ],
          4,
        );
    },
    head: (k) => {
      tube(
        k,
        Z.foliage.num,
        [
          [0, -0.06, -0.01, 0.085, 0.085],
          [0, 0.04, 0.0, 0.11, 0.115],
          [0, 0.12, 0.0, 0.09, 0.1],
          [0, 0.17, -0.02, 0.04, 0.05],
        ],
        8,
      );
      for (const s of [-1, 1])
        k.box(0.02, 0.085, 0.09, WHITE, { x: s * 0.098, y: 0.0, z: 0.055, ry: s * 0.25 });
      // The hooked bill.
      tube(
        k,
        INK,
        [
          [0, 0.06, 0.08, 0.05, 0.055],
          [0, 0.045, 0.16, 0.04, 0.05],
          [0, 0.0, 0.205, 0.028, 0.035],
          [0, -0.065, 0.2, 0.006],
        ],
        6,
      );
      k.box(0.05, 0.03, 0.07, INK, { y: -0.035, z: 0.1 });
      for (const [i, l] of [
        [0, 0.13],
        [1, 0.15],
        [2, 0.12],
      ] as const)
        tube(
          k,
          P.yellow,
          [
            [0, 0.14, 0.03 - i * 0.04, 0.02, 0.02],
            [0, 0.14 + l * 0.8, -0.02 - i * 0.06, 0.014, 0.018],
            [0, 0.14 + l, -0.06 - i * 0.07, 0.003],
          ],
          4,
        );
      eyes(k, 0.1, 0.062, 0.05, 0.022);
    },
    neck: [0, 0.52, 0.03],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 3)) ** 6 * 0.05,
      nod: Math.sin(t * 3) * 0.16,
      turn: Math.sin(t * 0.9) * 0.8,
    }),
  },
  tiger: {
    body: (k) => {
      bigCat(k, 1.02, ORANGE, INK, IVORY);
      // Stripes wrap down from the spine, thin, uneven and broken.
      const line: readonly (readonly [number, number, number, number])[] = [
        [-0.64, 0.27, 0.5, 1.02],
        [-0.4, 0.29, 0.52, 1.02],
        [-0.1, 0.26, 0.54, 1.0],
        [0.16, 0.316, 0.44, 1.06],
        [0.42, 0.377, 0.38, 1.18],
        [0.64, 0.316, 0.46, 1.2],
      ];
      const at = (z: number): [number, number, number] => {
        const i = Math.max(0, line.findIndex((l) => l[0] >= z) - 1);
        const [a, b] = [line[i]!, line[i + 1]!];
        const t = (z - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
      };
      [-0.56, -0.43, -0.3, -0.16, -0.02, 0.13, 0.28, 0.42, 0.56].forEach((z, i) => {
        for (const s of [-1, 1]) {
          const reach = 1.5 + ((i * 7 + (s > 0 ? 2 : 0)) % 4) * 0.22;
          const path: Section[] = [];
          for (let j = 0; j <= 3; j++) {
            const a = 0.12 + (reach * j) / 3;
            const zz = z + (j / 3) * 0.05 * (i % 2 ? 1 : -1);
            const [w, lo, hi] = at(Math.min(0.62, Math.max(-0.62, zz)));
            path.push([
              s * Math.sin(a) * w * 0.985,
              (lo + hi) / 2 + (Math.cos(a) * (hi - lo) * 0.985) / 2,
              zz,
              0.014,
              0.034 * (1 - j / 3.5),
            ]);
          }
          tube(k, INK, path, 3);
        }
      });
      for (const s of [-1, 1])
        for (const [y, z, w] of [
          [0.62, -0.5, 0.2],
          [0.52, -0.56, 0.16],
          [0.42, 0.46, 0.15],
          [0.3, 0.46, 0.13],
        ] as const)
          k.box(0.02, 0.035, w, INK, { x: s * (z > 0 ? 0.345 : 0.315), y, z, rx: 0.15 });
      tube(
        k,
        IVORY,
        [
          [0, 0.5, -0.4, 0.13, 0.03],
          [0, 0.47, 0.1, 0.17, 0.04],
          [0, 0.42, 0.45, 0.17, 0.05],
        ],
        6,
      );
    },
    head: (k) => {
      bigCatFace(k, ORANGE, IVORY);
      tube(
        k,
        ORANGE,
        [
          [0, -0.05, -0.24, 0.2, 0.2],
          [0, 0.03, -0.06, 0.23, 0.21],
          [0, 0.05, 0.1, 0.19, 0.17],
        ],
        8,
      );
      for (const s of [-1, 1]) {
        // White cheek ruffs, striped, and round black-backed ears.
        tube(
          k,
          IVORY,
          [
            [s * 0.15, -0.02, 0.1, 0.03, 0.1],
            [s * 0.25, -0.08, 0.0, 0.03, 0.12],
            [s * 0.23, -0.2, -0.04, 0.01, 0.03],
          ],
          5,
        );
        for (const y of [0.02, -0.08])
          k.box(0.02, 0.028, 0.12, INK, { x: s * 0.245, y, z: 0.02, ry: s * 0.5 });
        k.cyl(0.075, 0.08, 0.05, INK, { x: s * 0.155, y: 0.22, z: -0.02, rx: Math.PI / 2 }, 7);
        k.cyl(0.045, 0.05, 0.02, IVORY, { x: s * 0.155, y: 0.22, z: 0.025, rx: Math.PI / 2 }, 6);
        k.box(0.08, 0.035, 0.03, IVORY, { x: s * 0.1, y: 0.17, z: 0.22, rz: s * 0.3 });
      }
      for (const [x, y, w] of [
        [0, 0.225, 0.15],
        [0, 0.18, 0.1],
        [0, 0.265, 0.1],
      ] as const)
        k.box(w, 0.018, 0.14, INK, { x, y, z: 0.03 });
    },
    neck: [0, 1.12, 0.78],
    idle: look,
  },
  orangutan: {
    body: (k) => {
      const dark = mix(APE, INK, 0.5);
      const shag = mix(APE, Z.woodDark.num, 0.35);
      // Sitting back on its haunches, shoulders rounded, arms long enough to lean on.
      tube(
        k,
        (i, n) => (n.z > 0.7 && i > 0 && i < 4 ? mix(APE, INK, 0.25) : APE),
        [
          [0, 0.06, -0.06, 0.24, 0.22],
          [0, 0.22, -0.04, 0.32, 0.29],
          [0, 0.46, 0.0, 0.33, 0.28],
          [0, 0.7, 0.02, 0.36, 0.24],
          [0, 0.86, 0.03, 0.26, 0.19],
          [0, 0.95, 0.06, 0.15, 0.14],
        ],
        9,
      );
      pair(
        k,
        APE,
        [
          [0.28, 0.8, 0.02, 0.13, 0.14],
          [0.47, 0.6, 0.06, 0.12],
          [0.55, 0.36, 0.12, 0.105],
          [0.5, 0.16, 0.26, 0.085],
          [0.46, 0.05, 0.36, 0.055],
        ],
        7,
      );
      for (const s of [-1, 1]) {
        // Long hair hanging off the arms.
        for (const [x, y, z, h] of [
          [0.42, 0.6, 0.0, 0.3],
          [0.52, 0.48, 0.04, 0.34],
          [0.56, 0.34, 0.1, 0.26],
        ] as const)
          k.cone(0.08, h, shag, { x: s * x, y, z, rx: Math.PI, sz: 1.3, sx: 0.6 }, 4);
        k.box(0.12, 0.06, 0.19, dark, { x: s * 0.45, z: 0.4 });
      }
      pair(
        k,
        APE,
        [
          [0.2, 0.18, 0.06, 0.15],
          [0.33, 0.3, 0.26, 0.11],
          [0.26, 0.08, 0.42, 0.07],
        ],
        6,
      );
      for (const s of [-1, 1]) k.box(0.11, 0.06, 0.22, dark, { x: s * 0.25, z: 0.48 });
    },
    head: (k) => {
      const face = mix(APE, INK, 0.5);
      tube(
        k,
        APE,
        [
          [0, -0.12, -0.02, 0.17, 0.17],
          [0, 0.06, 0.0, 0.21, 0.2],
          [0, 0.24, -0.02, 0.17, 0.17],
          [0, 0.35, -0.03, 0.06, 0.08],
        ],
        8,
      );
      // The flat cheek pads of a grown male.
      for (const s of [-1, 1])
        tube(
          k,
          face,
          [
            [s * 0.1, 0.06, 0.15, 0.02, 0.13],
            [s * 0.22, 0.05, 0.14, 0.03, 0.17],
            [s * 0.29, 0.03, 0.1, 0.015, 0.1],
          ],
          8,
        );
      k.box(0.22, 0.2, 0.06, face, { y: 0.02, z: 0.16 });
      k.box(0.22, 0.045, 0.06, face, { y: 0.17, z: 0.18 });
      const lip = mix(face, WHITE, 0.16);
      tube(
        k,
        lip,
        [
          [0, -0.04, 0.17, 0.115, 0.09],
          [0, -0.06, 0.29, 0.1, 0.075],
          [0, -0.07, 0.34, 0.06, 0.045],
        ],
        7,
      );
      k.box(0.15, 0.014, 0.03, INK, { y: -0.085, z: 0.325 });
      for (const s of [-1, 1]) k.box(0.025, 0.02, 0.02, INK, { x: s * 0.03, y: 0.02, z: 0.235 });
      tube(
        k,
        mix(APE, P.gold, 0.2),
        [
          [0, -0.12, 0.2, 0.09, 0.07],
          [0, -0.26, 0.2, 0.05, 0.04],
          [0, -0.36, 0.18, 0.008],
        ],
        5,
      );
      eyes(k, 0.06, 0.145, 0.205, 0.022);
    },
    neck: [0, 0.97, 0.1],
    idle: (t) => ({
      roll: Math.sin(t * 1.1) * 0.05,
      nod: Math.sin(t * 0.9) * 0.1,
      turn: Math.sin(t * 0.55) * 0.6,
    }),
  },
  hippo: {
    body: (k) => {
      const belly = mix(HIPPO, Z.desertGround.num, 0.45);
      tube(
        k,
        (_i, n) => (n.y < -0.5 ? belly : HIPPO),
        [
          [0, 0.72, -0.98, 0.16, 0.16],
          [0, 0.68, -0.86, 0.36, 0.32],
          [0, 0.63, -0.55, 0.5, 0.41],
          [0, 0.6, -0.1, 0.55, 0.42],
          [0, 0.63, 0.32, 0.52, 0.42],
          [0, 0.7, 0.62, 0.44, 0.38],
          [0, 0.74, 0.84, 0.34, 0.31],
        ],
        10,
      );
      for (const z of [-0.6, 0.48]) {
        pair(
          k,
          HIPPO,
          [
            [0.3, 0.5, z, 0.2, 0.22],
            [0.33, 0.24, z + 0.02, 0.15],
            [0.33, 0.07, z, 0.135],
            [0.33, 0.0, z + 0.02, 0.16],
          ],
          7,
        );
        for (const s of [-1, 1])
          for (const a of [-0.07, 0, 0.07])
            k.box(0.055, 0.05, 0.06, belly, { x: s * 0.33 + a, z: z + 0.15 });
      }
      tube(
        k,
        HIPPO,
        [
          [0, 0.8, -0.98, 0.04],
          [0, 0.6, -1.06, 0.035],
          [0, 0.46, -1.05, 0.045, 0.02],
        ],
        5,
      );
    },
    head: (k) => {
      const lip = mix(HIPPO, Z.desertGround.num, 0.35);
      // Deep at the cheeks, pinched before the eyes, then the huge square muzzle.
      tube(
        k,
        (i, n) => (n.y < -0.4 || i > 4 ? lip : HIPPO),
        [
          [0, 0.0, -0.18, 0.28, 0.28],
          [0, 0.02, 0.02, 0.29, 0.27],
          [0, 0.02, 0.2, 0.24, 0.22],
          [0, -0.02, 0.38, 0.22, 0.19],
          [0, -0.05, 0.54, 0.31, 0.21],
          [0, -0.07, 0.7, 0.32, 0.19],
          [0, -0.09, 0.78, 0.24, 0.13],
        ],
        9,
      );
      k.box(0.5, 0.018, 0.36, INK, { y: -0.14, z: 0.6 });
      for (const s of [-1, 1]) {
        tube(
          k,
          HIPPO,
          [
            [s * 0.14, 0.12, 0.6, 0.07, 0.05],
            [s * 0.14, 0.16, 0.7, 0.055, 0.04],
          ],
          6,
        );
        k.box(0.055, 0.03, 0.03, INK, { x: s * 0.14, y: 0.155, z: 0.725 });
        tube(
          k,
          HIPPO,
          [
            [s * 0.15, 0.2, 0.04, 0.075, 0.07],
            [s * 0.16, 0.25, 0.14, 0.06, 0.055],
          ],
          6,
        );
        k.cone(0.045, 0.11, IVORY, { x: s * 0.23, y: -0.17, z: 0.74, rx: 0.1 }, 5);
      }
      leafEars(k, HIPPO, lip, 0.2, 0.24, -0.1, 0.13, 0.6);
      eyes(k, 0.2, 0.25, 0.15, 0.03);
    },
    neck: [0, 0.8, 0.86],
    idle: (t) => ({
      hop: Math.sin(t * 1.1) * 0.012,
      nod: -0.4 * Math.max(0, Math.sin(t * 0.6)) ** 4,
      turn: Math.sin(t * 0.4) * 0.35,
    }),
  },
  tapir: {
    body: (k) => {
      const black = mix(INK, Z.gate.num, 0.3);
      const pale = mix(WHITE, Z.stone.num, 0.2);
      tube(
        k,
        (i, n) => (i >= 1 && i <= 6 && n.y > -0.72 ? pale : black),
        finer(
          [
            [0, 0.64, -0.74, 0.12, 0.12],
            [0, 0.62, -0.62, 0.27, 0.27],
            [0, 0.6, -0.3, 0.34, 0.33],
            [0, 0.6, 0.05, 0.33, 0.32],
            [0, 0.64, 0.36, 0.29, 0.31],
            [0, 0.72, 0.6, 0.21, 0.25],
            [0, 0.8, 0.76, 0.16, 0.19],
          ],
          2,
        ),
        9,
      );
      pair(k, black, [
        [0.18, 0.54, 0.42, 0.13, 0.16],
        [0.2, 0.3, 0.44, 0.085],
        [0.2, 0.05, 0.42, 0.065],
        [0.2, 0.0, 0.45, 0.085],
      ]);
      pair(k, black, [
        [0.18, 0.54, -0.46, 0.15, 0.2],
        [0.21, 0.34, -0.42, 0.1],
        [0.21, 0.2, -0.54, 0.065],
        [0.21, 0.0, -0.48, 0.075],
      ]);
    },
    head: (k) => {
      const black = mix(INK, Z.gate.num, 0.3);
      tube(
        k,
        black,
        [
          [0, -0.06, -0.14, 0.15, 0.18],
          [0, 0.0, 0.04, 0.155, 0.17],
          [0, -0.04, 0.22, 0.11, 0.125],
          [0, -0.08, 0.36, 0.075, 0.085],
          [0, -0.16, 0.46, 0.055, 0.06],
          [0, -0.27, 0.49, 0.045, 0.045],
        ],
        8,
      );
      k.box(0.1, 0.07, 0.2, mix(black, WHITE, 0.14), { y: -0.2, z: 0.22 });
      leafEars(k, black, mix(black, WHITE, 0.4), 0.12, 0.12, -0.06, 0.14, 0.35);
      for (const s of [-1, 1]) k.box(0.03, 0.03, 0.03, WHITE, { x: s * 0.155, y: 0.245, z: -0.06 });
      eyes(k, 0.125, 0.04, 0.14, 0.026, mix(Z.wood.num, WHITE, 0.2));
    },
    neck: [0, 0.84, 0.74],
    idle: graze,
  },
  penguin: {
    body: (k) => {
      // Tall and straight-backed: a spindle, not an egg.
      const coat = mix(INK, Z.gate.num, 0.25);
      tube(
        k,
        (i, n) => (n.z > 0.4 && i < 5 ? (i === 4 ? P.gold : WHITE) : coat),
        [
          [0, 0.03, -0.02, 0.13, 0.13],
          [0, 0.12, 0.0, 0.2, 0.19],
          [0, 0.32, 0.02, 0.225, 0.21],
          [0, 0.52, 0.02, 0.205, 0.19],
          [0, 0.68, 0.0, 0.15, 0.145],
          [0, 0.78, 0.0, 0.105, 0.11],
          [0, 0.84, 0.01, 0.09, 0.1],
        ],
        10,
      );
      for (const s of [-1, 1]) {
        tube(
          k,
          coat,
          [
            [s * 0.17, 0.64, 0.0, 0.025, 0.06],
            [s * 0.26, 0.46, 0.01, 0.022, 0.085],
            [s * 0.3, 0.26, -0.01, 0.015, 0.06],
            [s * 0.3, 0.16, -0.03, 0.005, 0.02],
          ],
          6,
        );
        for (const a of [-0.45, 0, 0.45])
          k.box(0.04, 0.035, 0.15, mix(INK, Z.woodDark.num, 0.4), {
            x: s * 0.09 + Math.sin(a) * 0.05,
            z: 0.14,
            ry: a,
          });
      }
      tube(
        k,
        coat,
        [
          [0, 0.12, -0.15, 0.08, 0.05],
          [0, 0.02, -0.27, 0.03, 0.015],
        ],
        5,
      );
    },
    head: (k) => {
      const coat = mix(INK, Z.gate.num, 0.1);
      tube(
        k,
        coat,
        [
          [0, -0.06, 0.0, 0.095, 0.1],
          [0, 0.04, 0.02, 0.115, 0.125],
          [0, 0.13, 0.02, 0.09, 0.1],
          [0, 0.17, 0.01, 0.035, 0.04],
        ],
        8,
      );
      for (const s of [-1, 1])
        k.box(0.02, 0.15, 0.06, P.gold, { x: s * 0.108, y: -0.06, z: -0.02, rx: 0.35 });
      tube(
        k,
        coat,
        [
          [0, 0.06, 0.11, 0.045, 0.04],
          [0, 0.05, 0.21, 0.022, 0.022],
          [0, 0.015, 0.31, 0.005],
        ],
        5,
      );
      k.box(0.03, 0.015, 0.13, P.gold, { y: 0.015, z: 0.18, rx: 0.12 });
      eyes(k, 0.095, 0.085, 0.085, 0.018, WHITE);
    },
    neck: [0, 0.88, 0.02],
    idle: (t) => ({
      roll: Math.sin(t * 4.2) * 0.1,
      hop: Math.abs(Math.sin(t * 4.2)) * 0.025,
      turn: Math.sin(t * 0.9) * 0.7,
    }),
  },
  seal: {
    body: (k) => {
      const dark = mix(SEAL, INK, 0.3);
      const belly = mix(SEAL, WHITE, 0.4);
      tube(
        k,
        (i, n, j) => (n.y < -0.35 ? belly : (i * 5 + j * 3) % 7 === 0 ? dark : SEAL),
        finer(
          [
            [0, 0.09, -0.84, 0.05, 0.04],
            [0, 0.13, -0.66, 0.12, 0.1],
            [0, 0.2, -0.3, 0.24, 0.19],
            [0, 0.25, 0.05, 0.28, 0.23],
            [0, 0.36, 0.3, 0.23, 0.22],
            [0, 0.54, 0.44, 0.16, 0.17],
            [0, 0.68, 0.5, 0.125, 0.13],
          ],
          2,
        ),
        9,
      );
      for (const s of [-1, 1]) {
        tube(
          k,
          dark,
          [
            [s * 0.2, 0.18, 0.22, 0.06, 0.05],
            [s * 0.36, 0.06, 0.2, 0.09, 0.022],
            [s * 0.5, 0.03, 0.08, 0.05, 0.015],
            [s * 0.54, 0.02, -0.02, 0.01],
          ],
          6,
        );
        tube(
          k,
          dark,
          [
            [s * 0.03, 0.09, -0.8, 0.04, 0.03],
            [s * 0.1, 0.07, -0.98, 0.075, 0.018],
            [s * 0.15, 0.06, -1.1, 0.045, 0.01],
          ],
          5,
        );
      }
    },
    head: (k) => {
      tube(
        k,
        SEAL,
        [
          [0, -0.07, -0.05, 0.125, 0.125],
          [0, 0.04, 0.0, 0.135, 0.125],
          [0, 0.08, 0.1, 0.115, 0.1],
          [0, 0.05, 0.2, 0.075, 0.065],
          [0, 0.04, 0.26, 0.04, 0.035],
        ],
        8,
      );
      const pad = mix(SEAL, WHITE, 0.45);
      for (const s of [-1, 1]) {
        k.box(0.07, 0.055, 0.07, pad, { x: s * 0.035, y: -0.015, z: 0.215 });
        for (const y of [0.0, 0.025])
          k.box(0.13, 0.006, 0.006, WHITE, { x: s * 0.11, y, z: 0.23, ry: s * 0.4, rz: s * 0.1 });
      }
      k.box(0.05, 0.035, 0.03, INK, { y: 0.045, z: 0.255 });
      eyes(k, 0.085, 0.12, 0.13, 0.032);
    },
    neck: [0, 0.72, 0.52],
    idle: (t) => ({
      roll: Math.sin(t * 1.5) * 0.04,
      nod: -0.12 + Math.sin(t * 2.2) * 0.12,
      turn: Math.sin(t * 0.7) * 0.6,
    }),
  },
  polarBear: {
    body: (k) => {
      // Rump higher than the shoulder, long low neck, pillars for legs.
      tube(
        k,
        ICE_WHITE,
        [
          [0, 0.82, -0.96, 0.14, 0.14],
          [0, 0.82, -0.84, 0.31, 0.29],
          [0, 0.8, -0.52, 0.39, 0.37],
          [0, 0.75, -0.1, 0.38, 0.34],
          [0, 0.77, 0.26, 0.4, 0.37],
          [0, 0.82, 0.52, 0.35, 0.33],
          [0, 0.88, 0.76, 0.24, 0.24],
          [0, 0.94, 0.96, 0.18, 0.19],
        ],
        9,
      );
      const shade = mix(ICE_WHITE, Z.stone.num, 0.3);
      pair(
        k,
        ICE_WHITE,
        [
          [0.22, 0.74, 0.4, 0.18, 0.22],
          [0.26, 0.44, 0.42, 0.145],
          [0.26, 0.2, 0.4, 0.12],
          [0.26, 0.06, 0.42, 0.125],
        ],
        7,
      );
      pair(
        k,
        ICE_WHITE,
        [
          [0.2, 0.74, -0.58, 0.2, 0.27],
          [0.25, 0.44, -0.5, 0.16],
          [0.25, 0.24, -0.66, 0.115],
          [0.25, 0.06, -0.62, 0.12],
        ],
        7,
      );
      for (const s of [-1, 1])
        for (const z of [0.5, -0.54]) {
          k.box(0.26, 0.11, 0.34, shade, { x: s * 0.26, z });
          for (const a of [-0.08, 0, 0.08])
            k.box(0.03, 0.035, 0.06, INK, { x: s * 0.26 + a, z: z + 0.19 });
        }
      k.box(0.1, 0.14, 0.08, ICE_WHITE, { y: 0.8, z: -1.0 });
    },
    head: (k) => {
      tube(
        k,
        ICE_WHITE,
        [
          [0, -0.03, -0.12, 0.18, 0.18],
          [0, 0.04, 0.06, 0.18, 0.165],
          [0, 0.03, 0.2, 0.135, 0.125],
          [0, -0.01, 0.34, 0.09, 0.085],
          [0, -0.02, 0.46, 0.07, 0.065],
        ],
        8,
      );
      k.box(0.1, 0.05, 0.22, mix(ICE_WHITE, Z.stone.num, 0.3), { y: -0.12, z: 0.32 });
      k.box(0.085, 0.06, 0.05, INK, { y: 0.0, z: 0.46 });
      k.box(0.09, 0.012, 0.06, INK, { y: -0.065, z: 0.44 });
      for (const s of [-1, 1]) {
        k.cyl(0.05, 0.055, 0.05, ICE_WHITE, { x: s * 0.13, y: 0.18, z: -0.02, rx: Math.PI / 2 }, 7);
        k.cyl(
          0.028,
          0.03,
          0.02,
          mix(INK, WHITE, 0.4),
          { x: s * 0.13, y: 0.18, z: 0.025, rx: Math.PI / 2 },
          6,
        );
      }
      eyes(k, 0.095, 0.115, 0.2, 0.022);
    },
    neck: [0, 0.96, 0.96],
    idle: look,
  },
  walrus: {
    body: (k) => {
      const fold = mix(WALRUS, INK, 0.16);
      // A heavy slope from tail to chest, the neck creased in folds.
      tube(
        k,
        (i) => (i > 6 && i % 2 ? fold : WALRUS),
        finer(
          [
            [0, 0.1, -1.12, 0.07, 0.05],
            [0, 0.18, -0.9, 0.22, 0.16],
            [0, 0.32, -0.5, 0.42, 0.31],
            [0, 0.44, -0.05, 0.52, 0.42],
            [0, 0.6, 0.3, 0.47, 0.44],
            [0, 0.84, 0.48, 0.35, 0.34],
            [0, 1.02, 0.54, 0.25, 0.25],
          ],
          2,
        ),
        10,
      );
      const flip = mix(WALRUS, INK, 0.28);
      for (const s of [-1, 1]) {
        tube(
          k,
          flip,
          [
            [s * 0.36, 0.34, 0.36, 0.12, 0.1],
            [s * 0.6, 0.1, 0.42, 0.14, 0.05],
            [s * 0.78, 0.04, 0.3, 0.12, 0.028],
            [s * 0.84, 0.02, 0.18, 0.03, 0.012],
          ],
          6,
        );
        tube(
          k,
          flip,
          [
            [s * 0.06, 0.1, -1.06, 0.07, 0.045],
            [s * 0.2, 0.05, -1.24, 0.12, 0.022],
            [s * 0.28, 0.03, -1.36, 0.05, 0.012],
          ],
          5,
        );
      }
    },
    head: (k) => {
      const pad = mix(WALRUS, WHITE, 0.35);
      tube(
        k,
        WALRUS,
        [
          [0, -0.08, -0.08, 0.23, 0.22],
          [0, 0.06, 0.0, 0.22, 0.2],
          [0, 0.1, 0.12, 0.17, 0.15],
          [0, 0.04, 0.24, 0.15, 0.12],
        ],
        8,
      );
      for (const s of [-1, 1]) {
        // Bristled pads, and the tusks curving down out of them.
        tube(
          k,
          pad,
          [
            [s * 0.085, 0.02, 0.18, 0.1, 0.1],
            [s * 0.09, -0.01, 0.31, 0.085, 0.085],
            [s * 0.085, -0.02, 0.35, 0.04, 0.05],
          ],
          7,
        );
        for (const [x, y] of [
          [0.05, 0.0],
          [0.11, 0.02],
          [0.08, -0.05],
          [0.13, -0.03],
        ] as const)
          k.box(0.012, 0.012, 0.07, INK, { x: s * x, y, z: 0.35 });
        tube(
          k,
          IVORY,
          [
            [s * 0.09, -0.06, 0.28, 0.034],
            [s * 0.1, -0.28, 0.32, 0.028],
            [s * 0.095, -0.5, 0.29, 0.007],
          ],
          6,
        );
      }
      k.box(0.09, 0.05, 0.04, INK, { y: 0.1, z: 0.29 });
      eyes(k, 0.135, 0.16, 0.14, 0.024);
    },
    neck: [0, 1.06, 0.56],
    idle: (t) => ({
      hop: Math.sin(t * 1.2) * 0.012,
      nod: Math.sin(t * 0.6) * 0.12,
      turn: Math.sin(t * 0.4) * 0.45,
    }),
  },
  arcticFox: {
    body: (k) => {
      const shade = mix(ICE_WHITE, Z.stone.num, 0.4);
      tube(
        k,
        (_i, n) => (n.y < -0.6 ? shade : ICE_WHITE),
        [
          [0, 0.46, -0.42, 0.06, 0.07],
          [0, 0.45, -0.34, 0.13, 0.18],
          [0, 0.45, -0.12, 0.14, 0.185],
          [0, 0.46, 0.12, 0.155, 0.205],
          [0, 0.5, 0.28, 0.135, 0.185],
          [0, 0.58, 0.38, 0.09, 0.11],
        ],
        8,
      );
      pair(
        k,
        ICE_WHITE,
        [
          [0.08, 0.42, 0.2, 0.065, 0.085],
          [0.09, 0.22, 0.2, 0.053],
          [0.09, 0.03, 0.21, 0.042],
          [0.09, 0, 0.24, 0.056, 0.07],
        ],
        5,
      );
      pair(
        k,
        ICE_WHITE,
        [
          [0.08, 0.43, -0.27, 0.075, 0.12],
          [0.1, 0.27, -0.23, 0.07],
          [0.1, 0.16, -0.33, 0.042],
          [0.1, 0, -0.28, 0.053, 0.07],
        ],
        5,
      );
      // The brush: thick in the middle, carried low and curling up.
      tube(
        k,
        (i) => (i > 3 ? shade : ICE_WHITE),
        [
          [0, 0.5, -0.4, 0.045],
          [0, 0.46, -0.54, 0.1, 0.1],
          [0, 0.42, -0.72, 0.125, 0.12],
          [0, 0.46, -0.9, 0.1, 0.1],
          [0, 0.56, -1.02, 0.055],
          [0, 0.64, -1.08, 0.008],
        ],
        7,
      );
    },
    head: (k) => {
      tube(
        k,
        ICE_WHITE,
        [
          [0, -0.04, -0.07, 0.1, 0.1],
          [0, 0.02, 0.03, 0.12, 0.1],
          [0, 0.0, 0.13, 0.07, 0.065],
          [0, -0.025, 0.24, 0.035, 0.035],
          [0, -0.03, 0.3, 0.022, 0.022],
        ],
        7,
      );
      for (const s of [-1, 1])
        tube(
          k,
          ICE_WHITE,
          [
            [s * 0.08, -0.01, 0.06, 0.02, 0.055],
            [s * 0.15, -0.05, -0.01, 0.015, 0.05],
            [s * 0.16, -0.1, -0.04, 0.004],
          ],
          5,
        ); // ruff
      leafEars(k, ICE_WHITE, mix(INK, WHITE, 0.35), 0.075, 0.09, -0.02, 0.135, 0.25);
      k.box(0.034, 0.028, 0.03, INK, { y: -0.025, z: 0.3 });
      eyes(k, 0.06, 0.045, 0.105, 0.02, P.gold);
    },
    neck: [0, 0.62, 0.4],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 1.4)) ** 10 * 0.22,
      nod: Math.sin(t * 1.4) * 0.15,
      turn: Math.sin(t * 0.8) * 0.7,
    }),
  },
  puffin: {
    body: (k) => {
      const coat = mix(INK, Z.gate.num, 0.2);
      tube(
        k,
        (i, n) => (n.z > 0.3 && i < 4 ? WHITE : coat),
        [
          [0, 0.07, -0.06, 0.08, 0.08],
          [0, 0.14, -0.02, 0.14, 0.14],
          [0, 0.28, 0.02, 0.155, 0.155],
          [0, 0.4, 0.03, 0.13, 0.125],
          [0, 0.48, 0.03, 0.09, 0.095],
        ],
        9,
      );
      for (const s of [-1, 1]) {
        tube(
          k,
          coat,
          [
            [s * 0.12, 0.4, 0.0, 0.025, 0.05],
            [s * 0.165, 0.28, -0.03, 0.022, 0.075],
            [s * 0.13, 0.13, -0.11, 0.015, 0.05],
            [s * 0.08, 0.07, -0.17, 0.004],
          ],
          6,
        );
        k.cyl(0.018, 0.018, 0.08, ORANGE, { x: s * 0.06, z: 0.02 }, 4);
        for (const a of [-0.5, 0, 0.5])
          k.box(0.028, 0.022, 0.1, ORANGE, { x: s * 0.06 + Math.sin(a) * 0.035, z: 0.06, ry: a });
      }
      tube(
        k,
        coat,
        [
          [0, 0.14, -0.13, 0.06, 0.03],
          [0, 0.09, -0.23, 0.03, 0.012],
        ],
        5,
      );
    },
    head: (k) => {
      const coat = mix(INK, Z.gate.num, 0.1);
      tube(
        k,
        (i, n) => (i > 0 && i < 3 && Math.abs(n.x) > 0.45 && n.z > -0.35 ? WHITE : coat),
        [
          [0, -0.06, 0.0, 0.09, 0.095],
          [0, 0.02, 0.02, 0.115, 0.12],
          [0, 0.09, 0.02, 0.105, 0.11],
          [0, 0.15, 0.01, 0.06, 0.07],
          [0, 0.17, 0.0, 0.02],
        ],
        10,
      );
      // The bill: tall, thin and banded.
      const bands = [mix(Z.gate.num, WHITE, 0.1), P.yellow, ORANGE, ORANGE];
      tube(
        k,
        (i) => bands[i]!,
        [
          [0, 0.03, 0.11, 0.034, 0.085],
          [0, 0.03, 0.15, 0.03, 0.088],
          [0, 0.025, 0.17, 0.028, 0.082],
          [0, 0.015, 0.23, 0.02, 0.055],
          [0, -0.005, 0.28, 0.005, 0.012],
        ],
        6,
      );
      eyes(k, 0.105, 0.065, 0.065, 0.018);
    },
    neck: [0, 0.52, 0.04],
    idle: (t) => ({
      roll: Math.sin(t * 3.4) * 0.1,
      hop: Math.abs(Math.sin(t * 3.4)) * 0.025,
      turn: Math.sin(t * 0.8) * 0.8,
    }),
  },
  tortoise: {
    body: (k) => {
      const shell = mix(Z.woodDark.num, Z.hedge.num, 0.3);
      const plate = mix(shell, Z.path.num, 0.4);
      const skin = mix(Z.stoneDark.num, Z.hedge.num, 0.25);
      // A high, long carapace in plates, flared at the rim.
      tube(
        k,
        (i, n, j) => (n.y < -0.1 ? mix(shell, Z.path.num, 0.65) : (i + j) % 2 ? plate : shell),
        [
          [0, 0.24, -0.5, 0.2, 0.06],
          [0, 0.3, -0.42, 0.34, 0.15],
          [0, 0.34, -0.22, 0.42, 0.24],
          [0, 0.36, 0.02, 0.44, 0.28],
          [0, 0.34, 0.24, 0.4, 0.23],
          [0, 0.31, 0.42, 0.3, 0.14],
          [0, 0.29, 0.5, 0.18, 0.06],
        ],
        10,
      );
      for (const z of [0.3, -0.32]) {
        pair(
          k,
          skin,
          [
            [0.26, 0.24, z, 0.12],
            [0.4, 0.16, z + Math.sign(z) * 0.06, 0.1],
            [0.4, 0.04, z + Math.sign(z) * 0.07, 0.09],
            [0.4, 0.0, z + Math.sign(z) * 0.08, 0.1],
          ],
          6,
        );
        for (const s of [-1, 1])
          for (const a of [-0.05, 0.01, 0.07])
            k.box(0.03, 0.035, 0.05, IVORY, { x: s * 0.4 + a, z: z + Math.sign(z) * 0.08 + 0.1 });
      }
      tube(
        k,
        skin,
        [
          [0, 0.22, -0.46, 0.05],
          [0, 0.12, -0.6, 0.01],
        ],
        5,
      );
    },
    head: (k) => {
      const skin = mix(Z.stoneDark.num, Z.hedge.num, 0.25);
      const crease = mix(skin, INK, 0.18);
      tube(
        k,
        (i) => (i % 2 ? crease : skin),
        finer(
          [
            [0, -0.05, -0.12, 0.12, 0.115],
            [0, 0.02, 0.04, 0.105, 0.105],
            [0, 0.09, 0.12, 0.095, 0.09],
          ],
          2,
        ),
        7,
      );
      skull(k, { from: [0.13, 0.17], to: [0.1, 0.1], size: 1.45, snout: 0.85 }, (k) => {
        tube(
          k,
          skin,
          [
            [0, 0.12, 0.14, 0.08, 0.07],
            [0, 0.15, 0.24, 0.095, 0.08],
            [0, 0.13, 0.34, 0.07, 0.06],
            [0, 0.11, 0.4, 0.035, 0.035],
          ],
          7,
        );
        k.box(0.09, 0.012, 0.1, INK, { y: 0.095, z: 0.35 });
        eyes(k, 0.082, 0.175, 0.28, 0.022);
      });
    },
    neck: [0, 0.3, 0.46],
    idle: (t) => ({ nod: -0.05 + Math.sin(t * 0.7) * 0.16, turn: Math.sin(t * 0.45) * 0.45 }),
  },
  snake: {
    body: (k) => {
      const d = mix(GREEN, Z.jungleAccent.num, 0.55);
      // One rope wound up on itself, thinning to the tail outside and rising to the neck inside.
      const path: Section[] = [];
      const n = 34;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = t * Math.PI * 2 * 2.6;
        const r = 0.36 - 0.24 * t;
        path.push([
          Math.sin(a) * r,
          0.07 + 0.2 * t ** 1.3,
          Math.cos(a) * r,
          0.02 + 0.07 * Math.min(1, t * 4),
        ]);
      }
      path.push([0.0, 0.42, 0.0, 0.075], [0, 0.56, 0.05, 0.065], [0, 0.66, 0.12, 0.055]);
      tube(k, (i, dir) => (dir.y > 0.2 && i % 3 === 0 ? d : GREEN), path, 6);
    },
    head: (k) => viperHead(k, 1),
    neck: [0, 0.68, 0.14],
    idle: (t) => ({
      roll: Math.sin(t * 1.8) * 0.1,
      nod: Math.sin(t * 1.1) * 0.12,
      turn: Math.sin(t * 0.9) * 0.7,
    }),
  },
  slither: {
    // One link of the body; `buildAnimals` strings them along the snake's own track.
    body: (k) => {
      const d = mix(GREEN, Z.jungleAccent.num, 0.55);
      tube(
        k,
        (i, n) => (i === 1 && n.y > 0.2 ? d : GREEN),
        [
          [0, 0.085, -0.12, 0.07, 0.062],
          [0, 0.085, -0.045, 0.088, 0.08],
          [0, 0.085, 0.045, 0.088, 0.08],
          [0, 0.085, 0.12, 0.07, 0.062],
        ],
        7,
      );
    },
    head: (k) => {
      const g = new Kit();
      viperHead(g, 1.2);
      k.raw(g.build(), { y: 0.1 });
    },
    neck: [0, 0, 0],
    idle: () => ({}),
  },
  lizard: {
    body: (k) => {
      reptile(
        k,
        (i, n) => (n.y > 0.75 ? P.yellow : i % 3 === 1 ? Z.foliageDark.num : GREEN),
        GREEN,
        0.85,
        1,
      );
      for (let i = 0; i < 7; i++)
        k.cone(
          0.03,
          0.1 - i * 0.006,
          P.yellow,
          { x: 0.02 - i * 0.008, y: 0.29, z: 0.34 - i * 0.09, sx: 0.4 },
          4,
        );
    },
    head: (k) => reptileHead(k, GREEN, P.yellow, 0.95),
    neck: [0.02, 0.22, 0.52],
    idle: bask,
  },
  komodo: {
    body: (k) => {
      const c = mix(Z.gate.num, Z.stoneDark.num, 0.45);
      reptile(
        k,
        (i, n, j) =>
          n.y < -0.4 ? mix(c, Z.path.num, 0.4) : (i * 3 + j) % 4 ? c : mix(c, INK, 0.25),
        c,
        1.18,
        1.25,
      );
    },
    head: (k) => {
      const c = mix(Z.gate.num, Z.stoneDark.num, 0.45);
      reptileHead(k, c, mix(c, Z.path.num, 0.4), 1.05);
      tube(
        k,
        P.yellow,
        [
          [0, -0.03, 0.3, 0.012, 0.006],
          [0, -0.05, 0.44, 0.01, 0.006],
        ],
        4,
      );
      for (const s of [-1, 1])
        k.box(0.01, 0.008, 0.08, P.yellow, { x: s * 0.018, y: -0.055, z: 0.47, ry: s * 0.4 });
    },
    neck: [0.02, 0.22, 0.52],
    idle: (t) => ({ nod: Math.sin(t * 0.8) * 0.12, turn: Math.sin(t * 0.6) * 0.6 }),
  },
  gila: {
    body: (k) =>
      reptile(
        k,
        (i, n, j) => (n.y < -0.5 ? INK : (i + (j % 3 === 0 ? 1 : 0)) % 3 === 0 ? INK : ORANGE),
        mix(INK, Z.woodDark.num, 0.3),
        1.12,
        1.6,
      ),
    head: (k) => {
      reptileHead(k, mix(INK, Z.woodDark.num, 0.15), INK, 1.15);
      k.box(0.16, 0.025, 0.09, ORANGE, { y: 0.085, z: -0.01 });
    },
    neck: [0.02, 0.22, 0.52],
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
          k.cyl(0.15, 0.105, 0.5, CAMEL, { x: s * 0.2, y: 0.5, z }, 6);
          k.ball(0.11, CAMEL, { x: s * 0.2, y: 0.5, z }, 0);
          k.cyl(0.1, 0.09, 0.48, CAMEL, { x: s * 0.2, z }, 6);
          k.cyl(0.12, 0.14, 0.08, foot, { x: s * 0.2, z: z + 0.02 }, 6);
        }
      k.cyl(0.02, 0.03, 0.45, foot, { y: 0.72, z: -0.76 }, 4);
    },
    head: (k) => {
      // The neck dips forward, then climbs: a soft S.
      for (const [y, z, r0, r1, rx] of [
        [-0.12, -0.1, 0.21, 0.18, 1.05],
        [0.04, 0.18, 0.18, 0.155, 0.6],
        [0.22, 0.31, 0.16, 0.145, 0.2],
      ] as const)
        k.cyl(r1, r0, 0.4, CAMEL, { y, z, rx }, 8);
      skull(k, { from: [0.72, 0.42], to: [0.6, 0.35], size: 1.55, snout: 0.82 }, (k) => {
        k.ball(0.15, CAMEL, { y: 0.74, z: 0.5, sz: 1.25 }, 1);
        k.box(0.17, 0.15, 0.24, CAMEL, { y: 0.6, z: 0.66, rx: 0.15 });
        k.box(0.15, 0.1, 0.1, mix(CAMEL, P.white, 0.35), { y: 0.59, z: 0.79 });
        leafEars(k, CAMEL, mix(CAMEL, WHITE, 0.3), 0.09, 0.84, 0.4, 0.13, 0.6);
        eyes(k, 0.115, 0.79, 0.58, 0.03);
      });
    },
    neck: [0, 1.15, 0.62],
    idle: (t) => ({ nod: Math.sin(t * 0.7) * 0.08, turn: Math.sin(t * 0.45) * 0.35 }),
  },
  giraffe: {
    body: (k) => {
      // Withers well above the rump; the coat is a net of pale lines round brown patches.
      const coat: Skin = (i, n, j) =>
        n.y < -0.45
          ? mix(TAN, WHITE, 0.4)
          : (i * 7 + j * 4) % 5 < 2 || (i + j * 3) % 7 === 0
            ? SPOT
            : TAN;
      tube(
        k,
        coat,
        finer(
          [
            [0, 1.3, -0.66, 0.1, 0.12],
            [0, 1.34, -0.54, 0.25, 0.25],
            [0, 1.38, -0.2, 0.29, 0.3],
            [0, 1.46, 0.16, 0.3, 0.35],
            [0, 1.58, 0.42, 0.24, 0.34],
            [0, 1.74, 0.58, 0.16, 0.24],
          ],
          2,
        ),
        9,
      );
      const leg = mix(TAN, WHITE, 0.15);
      const coatLeg: Skin = (i, _n, j) => (i === 0 && j % 2 ? SPOT : leg);
      pair(k, coatLeg, [
        [0.15, 1.34, 0.34, 0.12, 0.16],
        [0.17, 0.96, 0.36, 0.119],
        [0.17, 0.68, 0.36, 0.098],
        [0.17, 0.6, 0.37, 0.105],
        [0.17, 0.1, 0.35, 0.063],
        [0.17, 0.06, 0.36, 0.077],
      ]);
      pair(k, coatLeg, [
        [0.15, 1.26, -0.46, 0.196, 0.28],
        [0.17, 0.9, -0.42, 0.126],
        [0.17, 0.64, -0.54, 0.084],
        [0.17, 0.1, -0.48, 0.063],
        [0.17, 0.06, -0.47, 0.077],
      ]);
      for (const s of [-1, 1])
        for (const z of [0.37, -0.46])
          k.box(0.11, 0.09, 0.14, mix(SPOT, INK, 0.4), { x: s * 0.17, z, s: 1.3 });
      tube(
        k,
        SPOT,
        [
          [0, 1.36, -0.68, 0.031],
          [0, 1, -0.74, 0.022],
          [0, 0.86, -0.73, 0.056, 0.056],
          [0, 0.68, -0.72, 0.014],
        ],
        5,
      );
    },
    head: (k) => {
      const coat: Skin = (i, n, j) => (n.z > 0.8 ? TAN : (i * 3 + j * 5) % 7 < 3 ? SPOT : TAN);
      tube(
        k,
        coat,
        finer(
          [
            [0, -0.12, -0.08, 0.19, 0.25],
            [0, 0.2, 0.1, 0.165, 0.2],
            [0, 0.55, 0.24, 0.14, 0.165],
            [0, 0.9, 0.36, 0.125, 0.145],
          ],
          4,
        ),
        8,
      );
      tube(
        k,
        SPOT,
        [
          [0, 0.06, -0.16, 0.03, 0.06],
          [0, 0.55, 0.07, 0.03, 0.06],
          [0, 0.95, 0.22, 0.028, 0.055],
        ],
        4,
      ); // mane
      skull(k, { from: [1.38, 0.42], to: [0.93, 0.35], size: 1.85, snout: 0.74 }, (k) => {
        const pale = mix(TAN, WHITE, 0.4);
        tube(
          k,
          (i) => (i > 2 ? pale : TAN),
          [
            [0, 1.4, 0.36, 0.085, 0.09],
            [0, 1.43, 0.48, 0.105, 0.1],
            [0, 1.39, 0.6, 0.08, 0.075],
            [0, 1.32, 0.74, 0.058, 0.055],
            [0, 1.28, 0.82, 0.05, 0.045],
          ],
          7,
        );
        for (const s of [-1, 1]) {
          k.cyl(0.02, 0.024, 0.15, TAN, { x: s * 0.05, y: 1.5, z: 0.44, rx: -0.2 }, 5);
          k.cyl(0.034, 0.03, 0.045, SPOT, { x: s * 0.05, y: 1.64, z: 0.41, rx: -0.2 }, 6);
          k.box(0.016, 0.016, 0.02, INK, { x: s * 0.03, y: 1.3, z: 0.83 });
        }
        leafEars(k, TAN, pale, 0.1, 1.46, 0.38, 0.17, 1.15);
        eyes(k, 0.092, 1.45, 0.53, 0.024);
      });
    },
    neck: [0, 1.8, 0.58],
    idle: (t) => ({ nod: 0.06 + Math.sin(t * 0.6) * 0.12, turn: Math.sin(t * 0.4) * 0.4 }),
  },
  zebra: {
    body: (k) => {
      const white = mix(WHITE, Z.sand.num, 0.12);
      const black = mix(INK, Z.gate.num, 0.12);
      const stripes: Skin = (i, n) => (n.y < -0.75 ? white : i % 2 ? black : white);
      tube(
        k,
        stripes,
        finer(
          [
            [0, 0.9, -0.68, 0.1, 0.12],
            [0, 0.9, -0.56, 0.23, 0.25],
            [0, 0.87, -0.26, 0.255, 0.26],
            [0, 0.85, 0.08, 0.26, 0.26],
            [0, 0.89, 0.38, 0.235, 0.27],
            [0, 0.99, 0.56, 0.16, 0.2],
          ],
          3,
        ),
        9,
      );
      // Horse legs: a forearm, a knee, a cannon bone and a hoof; hocks behind.
      pair(
        k,
        stripes,
        finer(
          [
            [0.12, 0.84, 0.4, 0.1, 0.13],
            [0.14, 0.56, 0.42, 0.091],
            [0.14, 0.42, 0.42, 0.077],
            [0.14, 0.1, 0.41, 0.05],
            [0.14, 0.07, 0.43, 0.063],
          ],
          2,
        ),
      );
      pair(
        k,
        stripes,
        finer(
          [
            [0.12, 0.84, -0.5, 0.12, 0.17],
            [0.14, 0.58, -0.45, 0.112],
            [0.14, 0.42, -0.57, 0.073],
            [0.14, 0.1, -0.51, 0.05],
            [0.14, 0.07, -0.49, 0.063],
          ],
          2,
        ),
      );
      for (const s of [-1, 1])
        for (const z of [0.44, -0.48]) k.cyl(0.065, 0.085, 0.08, black, { x: s * 0.14, z }, 6);
      tube(
        k,
        (i) => (i > 1 ? black : white),
        [
          [0, 0.98, -0.68, 0.024],
          [0, 0.84, -0.8, 0.022],
          [0, 0.64, -0.82, 0.02],
          [0, 0.5, -0.81, 0.045],
          [0, 0.32, -0.8, 0.008],
        ],
        5,
      );
    },
    head: (k) => {
      const white = mix(WHITE, Z.sand.num, 0.12);
      const black = mix(INK, Z.gate.num, 0.12);
      tube(
        k,
        (i) => (i % 2 ? black : white),
        finer(
          [
            [0, -0.1, -0.06, 0.17, 0.23],
            [0, 0.11, 0.08, 0.145, 0.195],
            [0, 0.32, 0.18, 0.12, 0.155],
          ],
          4,
        ),
        8,
      );
      tube(
        k,
        (i) => (i % 2 ? white : black),
        finer(
          [
            [0, 0.04, -0.14, 0.028, 0.07],
            [0, 0.26, -0.01, 0.03, 0.1],
            [0, 0.52, 0.1, 0.028, 0.09],
          ],
          4,
        ),
        4,
      ); // stiff mane
      skull(k, { from: [0.46, 0.2], to: [0.4, 0.17], size: 1.6, snout: 0.74 }, (k) => {
        tube(
          k,
          (i) => (i > 5 ? black : i % 2 ? black : white),
          finer(
            [
              [0, 0.46, 0.14, 0.09, 0.1],
              [0, 0.47, 0.27, 0.1, 0.115],
              [0, 0.36, 0.44, 0.07, 0.08],
              [0, 0.26, 0.58, 0.058, 0.062],
              [0, 0.22, 0.64, 0.045, 0.045],
            ],
            2,
          ),
          8,
        );
        leafEars(k, white, black, 0.065, 0.54, 0.18, 0.16, 0.2);
        eyes(k, 0.09, 0.49, 0.33, 0.024);
      });
    },
    neck: [0, 1.08, 0.5],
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
      // A domed back, the belly lower behind, legs like columns.
      tube(
        k,
        ELEPHANT,
        [
          [0, 1.16, -0.98, 0.2, 0.22],
          [0, 1.16, -0.86, 0.44, 0.44],
          [0, 1.15, -0.5, 0.57, 0.56],
          [0, 1.18, -0.05, 0.61, 0.59],
          [0, 1.2, 0.4, 0.55, 0.53],
          [0, 1.28, 0.74, 0.42, 0.42],
          [0, 1.34, 0.92, 0.3, 0.32],
        ],
        10,
      );
      const toe = mix(ELEPHANT, IVORY, 0.6);
      for (const z of [0.5, -0.58]) {
        pair(
          k,
          ELEPHANT,
          [
            [0.32, 1.02, z, 0.24, 0.28],
            [0.35, 0.62, z + (z > 0 ? 0.02 : 0.06), 0.19],
            [0.35, 0.34, z, 0.165],
            [0.35, 0.08, z, 0.17],
            [0.35, 0.0, z + 0.01, 0.2],
          ],
          8,
        );
        for (const s of [-1, 1])
          for (const a of [-0.09, 0, 0.09])
            k.box(0.07, 0.07, 0.05, toe, { x: s * 0.35 + a, z: z + 0.175 - Math.abs(a) * 0.4 });
      }
      tube(
        k,
        ELEPHANT,
        [
          [0, 1.34, -0.98, 0.045],
          [0, 0.94, -1.1, 0.026],
          [0, 0.72, -1.08, 0.02],
        ],
        5,
      );
      k.cone(0.045, 0.2, INK, { y: 0.54, z: -1.07 }, 5);
    },
    head: (k) => {
      tube(
        k,
        ELEPHANT,
        [
          [0, 0.0, -0.18, 0.3, 0.34],
          [0, 0.14, 0.02, 0.36, 0.38],
          [0, 0.18, 0.2, 0.32, 0.34],
          [0, 0.06, 0.36, 0.24, 0.26],
          [0, -0.06, 0.46, 0.17, 0.18],
        ],
        9,
      );
      // Trunk: one taper, curling at the tip.
      tube(
        k,
        (i) => (i % 2 ? mix(ELEPHANT, INK, 0.07) : ELEPHANT),
        finer(
          [
            [0, 0.06, 0.42, 0.165, 0.16],
            [0, -0.18, 0.56, 0.135],
            [0, -0.44, 0.6, 0.11],
            [0, -0.68, 0.57, 0.09],
            [0, -0.82, 0.63, 0.076],
            [0, -0.85, 0.76, 0.064],
            [0, -0.79, 0.84, 0.05],
          ],
          2,
        ),
        8,
      );
      for (const s of [-1, 1]) {
        tube(
          k,
          IVORY,
          [
            [s * 0.17, -0.14, 0.42, 0.055],
            [s * 0.22, -0.36, 0.62, 0.045],
            [s * 0.2, -0.4, 0.86, 0.03],
            [s * 0.15, -0.3, 1.02, 0.006],
          ],
          6,
        );
        // Ears: broad, flat and shaped like Africa, folded back from the top.
        const ear = new THREE.Shape();
        ear.moveTo(0, 0.28);
        ear.lineTo(0.32, 0.42);
        ear.lineTo(0.62, 0.28);
        ear.lineTo(0.66, 0.02);
        ear.lineTo(0.46, -0.28);
        ear.lineTo(0.3, -0.56);
        ear.lineTo(0.16, -0.34);
        ear.lineTo(0.0, -0.2);
        const g = new THREE.ExtrudeGeometry(ear, { depth: 0.05, bevelEnabled: false });
        if (s < 0) g.rotateY(Math.PI).translate(0, 0, 0.05);
        k.add(g, mix(ELEPHANT, INK, 0.09), { x: s * 0.28, y: 0.14, z: -0.06, ry: s * 0.8 });
      }
      eyes(k, 0.285, 0.14, 0.3, 0.032);
    },
    neck: [0, 1.4, 0.94],
    idle: (t) => ({
      nod: Math.sin(t * 0.8) * 0.1,
      turn: Math.sin(t * 0.5) * 0.25,
      roll: Math.sin(t * 0.8) * 0.012,
    }),
  },
  rhino: {
    body: (k) => {
      // Armor: the hide breaks into plates at the shoulder and the hip.
      const fold = mix(RHINO, INK, 0.28);
      tube(
        k,
        (i) => (i === 2 || i === 6 ? fold : RHINO),
        [
          [0, 0.86, -0.94, 0.16, 0.18],
          [0, 0.82, -0.82, 0.38, 0.36],
          [0, 0.8, -0.5, 0.46, 0.42],
          [0, 0.79, -0.45, 0.43, 0.39],
          [0, 0.76, -0.1, 0.48, 0.42],
          [0, 0.8, 0.26, 0.47, 0.43],
          [0, 0.86, 0.34, 0.44, 0.42],
          [0, 0.89, 0.39, 0.48, 0.46],
          [0, 0.9, 0.62, 0.38, 0.4],
          [0, 0.82, 0.84, 0.26, 0.29],
        ],
        9,
      );
      for (const z of [0.46, -0.6]) {
        pair(
          k,
          RHINO,
          [
            [0.26, 0.7, z, 0.2, 0.24],
            [0.29, 0.4, z + (z > 0 ? 0.0 : 0.05), 0.145],
            [0.29, 0.22, z - (z > 0 ? 0 : 0.04), 0.12],
            [0.29, 0.05, z, 0.12],
            [0.29, 0.0, z + 0.02, 0.145],
          ],
          7,
        );
        for (const s of [-1, 1])
          for (const a of [-0.07, 0, 0.07])
            k.box(0.055, 0.06, 0.05, mix(RHINO, WHITE, 0.3), { x: s * 0.29 + a, z: z + 0.13 });
      }
      tube(
        k,
        RHINO,
        [
          [0, 0.96, -0.94, 0.035],
          [0, 0.66, -1.02, 0.02],
          [0, 0.54, -1.0, 0.03],
          [0, 0.42, -1.0, 0.006],
        ],
        5,
      );
    },
    head: (k) => {
      const horn = mix(IVORY, Z.stoneDark.num, 0.35);
      // Long and low, dished behind the horns, with a square lip.
      tube(
        k,
        RHINO,
        [
          [0, 0.02, -0.14, 0.23, 0.26],
          [0, -0.02, 0.1, 0.215, 0.23],
          [0, -0.08, 0.32, 0.17, 0.18],
          [0, -0.11, 0.52, 0.155, 0.16],
          [0, -0.15, 0.68, 0.14, 0.13],
          [0, -0.18, 0.76, 0.09, 0.08],
        ],
        8,
      );
      tube(
        k,
        horn,
        [
          [0, 0.0, 0.62, 0.085, 0.1],
          [0, 0.17, 0.68, 0.06, 0.07],
          [0, 0.36, 0.68, 0.036, 0.042],
          [0, 0.56, 0.62, 0.006],
        ],
        6,
      );
      tube(
        k,
        horn,
        [
          [0, 0.06, 0.4, 0.065, 0.08],
          [0, 0.17, 0.42, 0.04, 0.05],
          [0, 0.28, 0.4, 0.006],
        ],
        6,
      );
      k.box(0.2, 0.014, 0.22, INK, { y: -0.215, z: 0.66 });
      for (const s of [-1, 1]) k.box(0.02, 0.04, 0.04, INK, { x: s * 0.125, y: -0.12, z: 0.69 });
      leafEars(k, RHINO, mix(RHINO, INK, 0.3), 0.14, 0.19, -0.06, 0.2, 0.25);
      eyes(k, 0.185, 0.02, 0.28, 0.028);
    },
    neck: [0, 0.84, 0.84],
    idle: graze,
  },
  meerkat: {
    body: (k) => {
      const belly = mix(MEERKAT, WHITE, 0.5);
      const dark = mix(MEERKAT, Z.woodDark.num, 0.4);
      // Bolt upright: hips, a long waist, narrow shoulders.
      tube(
        k,
        (i, n) => (n.z > 0.5 ? belly : n.z < -0.4 && i % 2 ? dark : MEERKAT),
        finer(
          [
            [0, 0.06, -0.04, 0.095, 0.1],
            [0, 0.16, -0.02, 0.115, 0.11],
            [0, 0.32, 0.0, 0.088, 0.082],
            [0, 0.46, 0.01, 0.092, 0.075],
            [0, 0.55, 0.01, 0.05, 0.052],
          ],
          2,
        ),
        8,
      );
      pair(
        k,
        MEERKAT,
        [
          [0.08, 0.14, 0.0, 0.055, 0.07],
          [0.1, 0.07, 0.08, 0.036],
          [0.09, 0.02, 0.02, 0.026],
          [0.09, 0.015, 0.15, 0.028, 0.016],
        ],
        5,
      );
      pair(
        k,
        MEERKAT,
        [
          [0.085, 0.48, 0.01, 0.034],
          [0.11, 0.36, 0.04, 0.026],
          [0.06, 0.28, 0.11, 0.02],
          [0.05, 0.25, 0.12, 0.022],
        ],
        5,
      );
      tube(
        k,
        (i) => (i > 2 ? INK : MEERKAT),
        [
          [0, 0.07, -0.1, 0.035],
          [0, 0.03, -0.24, 0.026],
          [0, 0.03, -0.4, 0.02],
          [0, 0.05, -0.52, 0.016],
          [0, 0.08, -0.6, 0.006],
        ],
        5,
      );
    },
    head: (k) => {
      tube(
        k,
        MEERKAT,
        [
          [0, -0.04, -0.03, 0.055, 0.06],
          [0, 0.04, 0.0, 0.082, 0.078],
          [0, 0.065, 0.06, 0.066, 0.06],
          [0, 0.045, 0.12, 0.036, 0.036],
          [0, 0.035, 0.175, 0.016, 0.018],
        ],
        7,
      );
      k.box(0.05, 0.02, 0.09, mix(MEERKAT, WHITE, 0.5), { y: 0.005, z: 0.11 });
      k.box(0.028, 0.024, 0.02, INK, { y: 0.03, z: 0.172 });
      for (const s of [-1, 1]) {
        k.box(0.04, 0.045, 0.03, mix(INK, Z.woodDark.num, 0.3), {
          x: s * 0.047,
          y: 0.05,
          z: 0.078,
          ry: s * 0.5,
        });
        k.box(0.016, 0.016, 0.02, P.gold, { x: s * 0.05, y: 0.066, z: 0.09, ry: s * 0.5 });
        k.box(0.02, 0.035, 0.035, INK, { x: s * 0.085, y: 0.04, z: -0.01 });
      }
    },
    neck: [0, 0.59, 0.01],
    idle: (t) => ({
      hop: Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.05,
      nod: Math.sin(t * 1.1) * 0.1,
      turn: Math.round(Math.sin(t * 0.9) * 1.6) * 0.5,
    }),
  },
};

// ─── Proportions ───────────────────────────────────────────────────────────────────────────

interface Build {
  /** The body's width, height and length against its shape above. */
  body: readonly [w: number, h: number, l: number];
  /** The head's size, and its length on top of that (a shorter snout is under 1). */
  head: number;
  snout?: number;
  /** The head runs straight on from the neck: its back end keeps the body's girth. */
  thick?: true;
}

/**
 * Zoo-toy proportions, all in one place: stocky bodies and heads big enough to read from the couch.
 */
const BUILDS: Readonly<Record<SpeciesId, Build>> = {
  gorilla: { body: [1.06, 1, 1], head: 1.26 },
  parrot: { body: [1.12, 0.92, 1.05], head: 1.25 },
  tiger: { body: [1.2, 1, 0.77], head: 1.36, snout: 0.88 },
  orangutan: { body: [1.06, 0.95, 1], head: 1.25 },
  hippo: { body: [1.1, 1, 0.74], head: 1.36, snout: 0.72, thick: true },
  tapir: { body: [1.2, 0.97, 0.73], head: 1.45, snout: 0.7, thick: true },
  penguin: { body: [1.18, 0.86, 1.18], head: 1.35, snout: 0.85 },
  seal: { body: [1.35, 1.08, 0.68], head: 1.6, snout: 0.8 },
  polarBear: { body: [1.14, 0.97, 0.7], head: 1.6, snout: 0.64, thick: true },
  walrus: { body: [1.05, 1, 0.78], head: 1.36 },
  arcticFox: { body: [1.4, 0.95, 0.7], head: 1.6, snout: 0.7 },
  puffin: { body: [1.12, 0.92, 1.1], head: 1.1 },
  tortoise: { body: [1.05, 1, 0.92], head: 1 },
  snake: { body: [1, 1, 1], head: 1.5, snout: 0.8 },
  slither: { body: [1, 1, 1], head: 1.3, snout: 0.8 },
  lizard: { body: [1.4, 1.5, 0.58], head: 1.8, snout: 0.64, thick: true },
  komodo: { body: [1.4, 1.5, 0.58], head: 1.8, snout: 0.64, thick: true },
  gila: { body: [1.2, 1.3, 0.66], head: 1.6, snout: 0.7, thick: true },
  camel: { body: [1.16, 0.94, 0.82], head: 1 },
  giraffe: { body: [1.2, 0.86, 0.85], head: 1 },
  zebra: { body: [1.2, 0.95, 0.77], head: 1 },
  lion: { body: [1.15, 1, 0.78], head: 1.2, snout: 0.9 },
  lioness: { body: [1.2, 1, 0.76], head: 1.36, snout: 0.88 },
  elephant: { body: [1.08, 1, 0.82], head: 1.3 },
  rhino: { body: [1.12, 1, 0.73], head: 1.42, snout: 0.72, thick: true },
  meerkat: { body: [1.28, 0.86, 1.1], head: 1.4, snout: 0.85 },
};

const smooth = (t: number): number => t * t * (3 - 2 * t);

function reshaped(
  part: (k: Kit) => void,
  move: (v: THREE.Vector3, back: number, reach: number) => void,
) {
  return (k: Kit): void => {
    const own = new Kit();
    part(own);
    const geo = own.build();
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      move(v.fromBufferAttribute(pos, i), min.z, (max.z - min.z) * 0.35);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    k.raw(geo);
  };
}

function built(shape: Species, { body: [w, h, l], head, snout = 1, thick }: Build): Species {
  return {
    ...shape,
    body: reshaped(shape.body, (v) => v.set(v.x * w, v.y * h, v.z * l)),
    head: reshaped(shape.head, (v, back, reach) => {
      const t = thick ? smooth(Math.min(1, (v.z - back) / reach)) : 1;
      v.set(
        v.x * (w + (head - w) * t),
        v.y * (h + (head - h) * t),
        v.z * head * (v.z > 0 ? snout : 1),
      );
    }),
    neck: [shape.neck[0] * w, shape.neck[1] * h, shape.neck[2] * l],
  };
}

export const SPECIES = Object.fromEntries(
  (Object.keys(SHAPES) as SpeciesId[]).map((id) => [id, built(SHAPES[id], BUILDS[id])]),
) as Readonly<Record<SpeciesId, Species>>;

/** A viper's head: narrow neck, broad jaw, blunt snout, forked tongue. */
export function viperHead(k: Kit, s: number): void {
  const d = mix(GREEN, Z.jungleAccent.num, 0.55);
  tube(
    k,
    (i, n) => (n.y > 0.75 && i < 3 ? d : GREEN),
    [
      [0, -0.02, -0.06, 0.055 * s, 0.05 * s],
      [0, 0.0, 0.03 * s, 0.1 * s, 0.06 * s],
      [0, 0.0, 0.11 * s, 0.092 * s, 0.056 * s],
      [0, -0.005, 0.2 * s, 0.055 * s, 0.042 * s],
      [0, -0.01, 0.25 * s, 0.03 * s, 0.026 * s],
    ],
    8,
  );
  k.box(0.012, 0.008, 0.1 * s, Z.desertAccent.num, { y: -0.015, z: 0.28 * s });
  for (const x of [-1, 1])
    k.box(0.008, 0.008, 0.06 * s, Z.desertAccent.num, {
      x: x * 0.016,
      y: -0.015,
      z: 0.35 * s,
      ry: x * 0.45,
    });
  eyes(k, 0.063 * s, 0.035 * s, 0.13 * s, 0.02 * s, P.gold);
}

/** A piece recut in one stone: eyes, mouths and nostrils stay a shade deeper. */
export function carved(stone: number, part: (g: Kit) => void): THREE.BufferGeometry {
  const g = new Kit();
  part(g);
  const geo = g.build();
  const col = geo.getAttribute('color');
  const own = new THREE.Color();
  const base = new THREE.Color(stone);
  const dark = new THREE.Color(mix(stone, INK, 0.5));
  for (let v = 0; v < col.count; v++) {
    own.fromBufferAttribute(col, v);
    const use = own.getHex() === INK ? dark : base;
    col.setXYZ(v, use.r, use.g, use.b);
  }
  return geo;
}

/** An animal carved from one stone: the same shape as the live one. `at` places it in the kit. */
export function statue(k: Kit, id: SpeciesId, stone: number, at: Place): void {
  const [x, y, z] = SPECIES[id].neck;
  const whole = new Kit();
  whole.raw(carved(stone, SPECIES[id].body));
  whole.raw(carved(mix(stone, WHITE, 0.08), SPECIES[id].head), { x, y, z });
  k.raw(whole.build(), at);
}
