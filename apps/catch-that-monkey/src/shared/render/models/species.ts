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
  skin: Skin,
  sections: readonly (readonly [z: number, w: number, lo: number, hi: number, rise?: number])[],
  sides = 10,
  /** Turned half a side: a flat brow and nose rather than a ridge. */
  flat = false,
): void {
  const turn = Math.PI / 2 + (flat ? Math.PI / sides : 0);
  const ring = ([z, w, lo, hi, rise = 0]: (typeof sections)[number]): THREE.Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + turn;
      const up = Math.max(0, Math.sin(a));
      const mid = (lo + hi) / 2;
      return new THREE.Vector3(
        Math.cos(a) * w,
        mid + (Math.sin(a) * (hi - lo)) / 2 + rise * up ** 2,
        z,
      );
    });
  const byColor = new Map<number, number[]>();
  const tri = (c: number, ...v: THREE.Vector3[]): void => {
    const list = byColor.get(c) ?? [];
    byColor.set(c, list);
    for (const p of v) list.push(p.x, p.y, p.z);
  };
  const rings = sections.map(ring);
  const color = (span: number, j: number): number => {
    if (typeof skin === 'number') return skin;
    const a = ((j + 0.5) / sides) * Math.PI * 2 + turn;
    return skin(span, new THREE.Vector3(Math.cos(a), Math.sin(a), 0), j);
  };
  const middle = (g: THREE.Vector3[]): THREE.Vector3 =>
    g.reduce((m, v) => m.add(v), new THREE.Vector3()).divideScalar(g.length);
  for (let j = 0; j < sides; j++) {
    const n = (j + 1) % sides;
    for (let i = 0; i + 1 < rings.length; i++) {
      const [a, b] = [rings[i]!, rings[i + 1]!];
      const c = color(i, j);
      tri(c, a[j]!, a[n]!, b[j]!);
      tri(c, a[n]!, b[n]!, b[j]!);
    }
    const [first, last] = [rings[0]!, rings[rings.length - 1]!];
    tri(color(0, j), middle(first), first[n]!, first[j]!);
    tri(color(rings.length - 2, j), middle(last), last[j]!, last[n]!);
  }
  for (const [c, pos] of byColor) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    k.add(g, c);
  }
}

/** Puts an oval on a head's skin: `u` and `v` slide it sideways and up, `lift` raises it. */
type Dab = (
  color: number,
  w: number,
  h: number,
  at?: { u?: number; v?: number; lift?: number; roll?: number; deep?: number },
) => void;
/** Where on the head: looking out from (0, y, z), `yaw` round to the side and `pitch` up. */
type Spot = readonly [y: number, z: number, yaw: number, pitch?: number];

/**
 * A head's skin, and a way to set eyes, noses and markings flush into it: each is dropped onto the
 * surface and lies along it, so nothing floats or sticks out. Spots off the midline come in pairs.
 */
function hide(k: Kit, part: (k: Kit) => void): (spot: Spot, draw: (dab: Dab) => void) => void {
  const own = new Kit();
  part(own);
  const geo = own.build();
  k.raw(geo);
  const skin = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  return ([y, z, yaw, pitch = 0], draw) => {
    for (const s of yaw ? [-1, 1] : [1]) {
      const out = new THREE.Vector3(
        Math.sin(yaw * s) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      );
      ray.set(new THREE.Vector3(0, y, z).addScaledVector(out, 4), out.clone().negate());
      const hit = ray.intersectObject(skin)[0];
      if (!hit) throw new Error(`no skin at ${y}, ${z}, ${yaw}`);
      const n = hit.face!.normal.clone();
      if (n.dot(out) < 0) n.negate();
      const side = new THREE.Vector3(0, 1, 0).cross(n).normalize();
      const up = new THREE.Vector3().crossVectors(n, side);
      draw((color, w, h, { u = 0, v = 0, lift = 0, roll = 0, deep = 0.35 } = {}) => {
        const g =
          Math.max(w, h) < 0.016 || h < w * 0.3 // specks and stripes
            ? new THREE.OctahedronGeometry(1, 0)
            : new THREE.IcosahedronGeometry(1, 0);
        g.scale(w, h, Math.min(w, h) * deep);
        g.rotateZ(roll * s);
        g.applyMatrix4(new THREE.Matrix4().makeBasis(side, up, n));
        const p = hit.point
          .clone()
          .addScaledVector(side, u * s)
          .addScaledVector(up, v)
          .addScaledVector(n, lift);
        k.add(g, color, { x: p.x, y: p.y, z: p.z });
      });
    }
  };
}

/** A calm, round eye with a glint; an `iris` leaves a dark pupil in it. */
const eye =
  (r: number, iris?: number) =>
  (dab: Dab): void => {
    dab(INK, r, r * 1.08);
    if (iris !== undefined) {
      dab(iris, r * 0.84, r * 0.9, { lift: r * 0.12 });
      dab(INK, r * 0.48, r * 0.6, { lift: r * 0.3 });
    }
    dab(WHITE, r * 0.26, r * 0.26, { u: r * 0.25, v: r * 0.35, lift: r * 0.42 });
  };

/** Rounded ears set into the skull, cupped forward. */
const roundEars = (
  k: Kit,
  c: number,
  inner: number,
  x: number,
  y: number,
  z: number,
  r: number,
): void => {
  for (const s of [-1, 1]) {
    const at = { x: s * x, ry: s * 0.35, rz: -s * 0.35 };
    k.ball(r, c, { ...at, y, z, sz: 0.42 }, 1);
    k.ball(
      r * 0.62,
      inner,
      { ...at, x: s * (x + r * 0.06), y: y + r * 0.04, z: z + r * 0.27, sz: 0.32 },
      0,
    );
  }
};

/** Paws, broad and low, growing out of the bottom of the leg. */
const paws = (k: Kit, c: number, x: number, z: number, r: number): void =>
  pair(
    k,
    c,
    [
      [x, r * 0.55, z - r * 0.9, r * 0.7, r * 0.5],
      [x, r * 0.62, z + r * 0.1, r * 1.08, r * 0.62],
      [x, r * 0.5, z + r * 1.1, r * 1.0, r * 0.5],
      [x, r * 0.4, z + r * 1.55, r * 0.6, r * 0.3],
    ],
    6,
  );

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

/** A big cat's lean body: deep chest, tucked waist, muscled shoulders and haunches. */
function bigCat(k: Kit, chest: number, c = LION, tip = MANE, pale = mix(c, WHITE, 0.3)): void {
  loft(
    k,
    (_i, n) => (n.y < -0.75 ? pale : c),
    [
      [-0.78, 0.14, 0.66, 0.92],
      [-0.64, 0.26, 0.52, 1.02],
      [-0.4, 0.29, 0.5, 1.04],
      [-0.1, 0.27, 0.5, 1.02],
      [0.16, 0.3 * chest, 0.45, 1.07],
      [0.42, 0.33 * chest, 0.42, 1.16],
      [0.64, 0.29 * chest, 0.5, 1.2],
      [0.8, 0.2, 0.66, 1.16],
    ],
    10,
    true,
  );
  const x = 0.22 * chest;
  pair(
    k,
    c,
    [
      [x * 0.85, 0.88, 0.44, 0.12, 0.17],
      [x, 0.62, 0.44, 0.125, 0.15],
      [x, 0.34, 0.46, 0.095],
      [x, 0.06, 0.46, 0.09],
    ],
    6,
  );
  pair(
    k,
    c,
    [
      [0.14, 0.82, -0.5, 0.12, 0.19],
      [0.19, 0.56, -0.44, 0.13, 0.19],
      [0.2, 0.32, -0.62, 0.08, 0.1],
      [0.2, 0.06, -0.57, 0.08],
    ],
    6,
  );
  paws(k, pale, x, 0.5, 0.11);
  paws(k, pale, 0.2, -0.54, 0.1);
  // One tail, low then curling up, ending in a tuft or rings.
  tube(
    k,
    (i) => (tip === INK && i > 2 && i % 3 === 0 ? INK : c),
    finer(
      [
        [0, 0.9, -0.72, 0.06],
        [0, 0.74, -0.94, 0.045],
        [0, 0.66, -1.2, 0.04],
        [0, 0.74, -1.44, 0.038],
        [0, 0.94, -1.56, 0.036],
      ],
      tip === INK ? 3 : 1,
    ),
    5,
  );
  const end = tip === INK ? 0.038 : 0.062;
  tube(
    k,
    tip,
    [
      [0, 0.9, -1.545, 0.034],
      [0, 1.0, -1.58, end],
      [0, 1.07, -1.59, end * 0.85],
      [0, 1.14, -1.58, 0.01],
    ],
    6,
  );
}

/**
 * A big cat's head on its neck: a broad flat skull with wide cheekbones, a straight wide nose running
 * down to a deep square muzzle, and a strong chin. Slanted amber eyes under a level lid: proud, not
 * cross. `cheek` colors the lower sides of the skull.
 */
function bigCatFace(k: Kit, c: number, pale: number, cheek = c): ReturnType<typeof hide> {
  tube(
    k,
    c,
    [
      [0, -0.28, -0.26, 0.26, 0.27],
      [0, -0.12, -0.12, 0.23, 0.235],
      [0, -0.03, 0.0, 0.19, 0.19],
    ],
    8,
  );
  const on = hide(k, (g) => {
    loft(
      g,
      (i, n) => (i > 0 && n.y < 0.1 ? cheek : c),
      [
        [-0.16, 0.14, -0.12, 0.16],
        [-0.08, 0.215, -0.19, 0.235],
        [0.03, 0.25, -0.215, 0.262],
        [0.12, 0.24, -0.205, 0.24],
        [0.195, 0.198, -0.185, 0.185],
        [0.24, 0.14, -0.17, 0.12],
      ],
      10,
      true,
    );
    // The muzzle: nearly as deep as it is wide, squared off at the lip.
    loft(
      g,
      pale,
      [
        [0.14, 0.15, -0.2, 0.05],
        [0.25, 0.148, -0.2, 0.035],
        [0.345, 0.138, -0.195, 0.02],
        [0.39, 0.112, -0.172, 0.0],
        [0.402, 0.07, -0.14, -0.03],
      ],
      8,
      true,
    );
    // The bridge of the nose, one straight line from brow to tip.
    loft(
      g,
      c,
      [
        [0.08, 0.09, 0.0, 0.24],
        [0.2, 0.078, -0.02, 0.165],
        [0.32, 0.066, -0.03, 0.07],
        [0.395, 0.058, -0.03, 0.03],
      ],
      6,
      true,
    );
  });
  const dark = mix(INK, Z.woodDark.num, 0.25);
  on([0.0, 0.3, 0, 0.1], (dab) => {
    dab(dark, 0.054, 0.026, { v: 0.006, deep: 0.6 });
    dab(dark, 0.026, 0.024, { v: -0.018, deep: 0.6 });
  });
  on([-0.085, 0.3, 0], (dab) => dab(dark, 0.007, 0.035));
  on([-0.125, 0.2, 0.2], (dab) => dab(dark, 0.042, 0.007, { roll: 0.1, deep: 0.6 }));
  on([-0.11, 0.2, 0.62], (dab) => dab(dark, 0.036, 0.007, { roll: 0.4, deep: 0.6 }));
  on([0.07, 0.12, 0.66], (dab) => {
    dab(dark, 0.05, 0.034, { roll: 0.22 });
    dab(mix(P.gold, Z.path.num, 0.15), 0.038, 0.026, { roll: 0.22, lift: 0.005 });
    dab(INK, 0.016, 0.02, { lift: 0.01 });
    dab(WHITE, 0.006, 0.006, { u: 0.006, v: 0.009, lift: 0.015 });
    // The lid lies level over the eye, which is what keeps the look calm.
    dab(mix(c, INK, 0.22), 0.056, 0.013, { v: 0.032, lift: 0.004, roll: 0.12, deep: 0.9 });
  });
  return on;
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
          [s * 0.06, 0.18, z, 0.07 * fat],
          [s * 0.2, 0.185, z + knee * 0.7 + swing, 0.062 * fat],
          [s * 0.29, 0.14, z + knee + swing, 0.056 * fat],
          [s * 0.33, 0.05, z + foot + swing, 0.046 * fat],
          [s * 0.34, 0.015, z + foot + swing + 0.02, 0.05 * fat, 0.03],
        ],
        6,
      );
      for (const a of [-0.5, 0, 0.5])
        tube(
          k,
          limb,
          [
            [s * 0.34, 0.02, z + foot + swing, 0.02, 0.016],
            [s * 0.34 + Math.sin(a + s * 0.3) * 0.12, 0.014, z + foot + swing + 0.2, 0.009, 0.008],
          ],
          4,
        );
    }
  };
  step(0.3, -0.08, 0.06);
  step(-0.3, 0.1, -0.02);
}
/** A lizard's head running straight on from the neck: broad at the jaw, blunt at the nose. */
function reptileHead(k: Kit, c: number, jaw: number, s: number, iris: number = P.gold): void {
  const on = hide(k, (g) =>
    tube(
      g,
      (_i, n) => (n.y < -0.3 ? jaw : c),
      [
        [0, -0.03, -0.1, 0.1 * s, 0.085 * s],
        [0, 0.0, 0.0, 0.118 * s, 0.1 * s],
        [0, 0.015, 0.09, 0.14 * s, 0.105 * s],
        [0, 0.005, 0.18, 0.118 * s, 0.085 * s],
        [0, -0.01, 0.27, 0.085 * s, 0.06 * s],
        [0, -0.015, 0.31, 0.045 * s, 0.035 * s],
      ],
      8,
    ),
  );
  on([0.02, 0.12, 1.1, 0.42], eye(0.026 * s, iris));
  on([0.0, 0.2, 0.22, 0.12], (dab) => dab(INK, 0.008, 0.006));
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
          [0.2, 1.06, 0.26, 0.08, 0.1],
          [0.34, 0.99, 0.26, 0.16, 0.18],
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
      paws(k, skin, 0.27, -0.27, 0.09);
      for (const s of [-1, 1]) {
        k.ball(0.1, skin, { x: s * 0.45, y: 0.075, z: 0.49, sx: 1.05, sy: 0.8, sz: 1.05 }, 1);
      }
    },
    head: (k) => {
      const face = mix(FUR, WHITE, 0.24);
      // No neck to speak of: the back of the head runs down into the shoulders.
      const on = hide(k, (g) => {
        tube(
          g,
          (i, n) => (i > 0 && i < 3 && n.z > 0.8 ? face : FUR),
          [
            [0, -0.3, -0.14, 0.3, 0.24],
            [0, -0.12, 0.0, 0.26, 0.23],
            [0, 0.06, 0.06, 0.245, 0.23],
            [0, 0.2, 0.05, 0.235, 0.235],
            [0, 0.32, 0.0, 0.17, 0.2],
            [0, 0.4, -0.05, 0.08, 0.12],
          ],
          10,
        );
        tube(
          g,
          face,
          [
            [0, -0.08, 0.16, 0.18, 0.15],
            [0, -0.085, 0.31, 0.155, 0.12],
            [0, -0.1, 0.39, 0.11, 0.08],
          ],
          8,
        );
        // One heavy brow, wrapped round the skull.
        tube(
          g,
          FUR,
          [
            [-0.22, 0.15, 0.12, 0.03, 0.03],
            [-0.12, 0.18, 0.26, 0.045, 0.045],
            [0.12, 0.18, 0.26, 0.045, 0.045],
            [0.22, 0.15, 0.12, 0.03, 0.03],
          ],
          6,
        );
      });
      on([0.1, 0.05, 0.36], eye(0.026, mix(Z.wood.num, INK, 0.2)));
      on([-0.04, 0.25, 0.28], (dab) => dab(INK, 0.026, 0.018, { roll: 0.3 }));
      on([-0.125, 0.2, 0], (dab) => dab(INK, 0.075, 0.008));
      for (const s of [-1, 1])
        k.ball(0.05, face, { x: s * 0.245, y: 0.08, z: 0.02, sx: 0.4, sy: 1.2 }, 0);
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
      // Neck and head in one: no wider than the shoulders it grows from.
      const on = hide(k, (g) =>
        tube(
          g,
          Z.foliage.num,
          [
            [0, -0.13, 0.0, 0.118, 0.112],
            [0, -0.05, 0.005, 0.114, 0.114],
            [0, 0.03, 0.012, 0.122, 0.128],
            [0, 0.11, 0.008, 0.106, 0.116],
            [0, 0.165, -0.006, 0.06, 0.07],
            [0, 0.185, -0.015, 0.02],
          ],
          10,
        ),
      );
      on([0.035, 0.03, 1.1], (dab) => {
        dab(WHITE, 0.05, 0.042, { deep: 0.2, v: -0.008 });
        dab(INK, 0.018, 0.019, { v: 0.008, lift: 0.006 });
        dab(WHITE, 0.005, 0.005, { u: 0.004, v: 0.014, lift: 0.013 });
      });
      // The hooked bill, as deep as the face at its root.
      tube(
        k,
        mix(INK, Z.gate.num, 0.2),
        [
          [0, 0.04, 0.09, 0.052, 0.062],
          [0, 0.038, 0.16, 0.046, 0.056],
          [0, 0.008, 0.215, 0.034, 0.042],
          [0, -0.045, 0.232, 0.018, 0.024],
          [0, -0.085, 0.222, 0.004],
        ],
        7,
      );
      tube(
        k,
        mix(INK, Z.gate.num, 0.4),
        [
          [0, -0.025, 0.1, 0.036, 0.026],
          [0, -0.04, 0.17, 0.024, 0.018],
        ],
        6,
      );
      // A short crest lying back along the crown.
      for (const [z, y, l] of [
        [0.055, 0.145, 0.1],
        [0.02, 0.165, 0.12],
        [-0.02, 0.165, 0.11],
      ] as const)
        tube(
          k,
          P.yellow,
          [
            [0, y - 0.02, z, 0.026, 0.02],
            [0, y + l * 0.45, z - l * 0.45, 0.022, 0.016],
            [0, y + l * 0.7, z - l * 1.0, 0.004],
          ],
          5,
        );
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
      const on = hide(k, (g) => bigCat(g, 1.02, ORANGE, INK, IVORY));
      // Tapered bars round the outside of each leg.
      for (const [y, z, w, roll] of [
        [0.7, 0.44, 0.1, 0.2],
        [0.58, 0.45, 0.09, -0.1],
        [0.46, 0.46, 0.085, 0.12],
        [0.34, 0.46, 0.07, -0.08],
        [0.74, -0.5, 0.11, 0.3],
        [0.62, -0.47, 0.11, 0.15],
        [0.5, -0.5, 0.09, 0.35],
        [0.38, -0.58, 0.07, 0.25],
      ] as const)
        on([y, z, Math.PI / 2], (dab) => dab(INK, w, 0.02, { roll, deep: 0.5 }));
      // Stripes wrap down from the spine, thin, uneven and broken.
      const line: readonly (readonly [number, number, number, number])[] = [
        [-0.64, 0.26, 0.52, 1.02],
        [-0.4, 0.29, 0.5, 1.04],
        [-0.1, 0.27, 0.5, 1.02],
        [0.16, 0.306, 0.45, 1.07],
        [0.42, 0.337, 0.42, 1.16],
        [0.64, 0.296, 0.5, 1.2],
      ];
      const at = (z: number): [number, number, number] => {
        const i = Math.max(0, line.findIndex((l) => l[0] >= z) - 1);
        const [a, b] = [line[i]!, line[i + 1]!];
        const t = (z - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
      };
      [-0.56, -0.41, -0.25, -0.09, 0.07, 0.23, 0.39, 0.55].forEach((z, i) => {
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
    },
    head: (k) => {
      const on = bigCatFace(k, ORANGE, IVORY, IVORY);
      // Black behind the ears, pale inside.
      for (const s of [-1, 1])
        k.ball(0.092, INK, { x: s * 0.188, y: 0.214, z: -0.035, ry: s * 0.35, sz: 0.35 }, 0);
      roundEars(k, ORANGE, IVORY, 0.185, 0.208, -0.012, 0.086);
      // White ruffs standing out from the cheeks, barred with black.
      const ruff = hide(k, (g) =>
        pair(
          g,
          IVORY,
          [
            [0.19, 0.05, 0.08, 0.04, 0.09],
            [0.262, -0.05, 0.01, 0.04, 0.125],
            [0.255, -0.17, -0.04, 0.025, 0.06],
          ],
          6,
        ),
      );
      for (const [y, z, l] of [
        [0.0, 0.04, 0.05],
        [-0.07, 0.02, 0.055],
        [-0.135, 0.0, 0.04],
      ] as const)
        ruff([y, z, 1.35], (dab) => dab(INK, l, 0.012, { deep: 0.6, roll: -0.25 }));
      // Forehead bars, and white over the eyes.
      for (const [z, w] of [
        [0.13, 0.05],
        [0.075, 0.085],
        [0.02, 0.11],
      ] as const)
        on([0.1, z, 0, 1.4], (dab) => dab(INK, w, 0.013, { deep: 0.6 }));
      on([0.145, 0.11, 0.6], (dab) => dab(IVORY, 0.048, 0.016, { deep: 0.5, roll: 0.15 }));
    },
    neck: [0, 1.12, 0.78],
    idle: look,
  },
  orangutan: {
    body: (k) => {
      const dark = mix(APE, INK, 0.5);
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
      paws(k, dark, 0.25, 0.46, 0.065);
      paws(k, dark, 0.45, 0.38, 0.062);
    },
    head: (k) => {
      const face = mix(APE, INK, 0.45);
      const lip = mix(face, WHITE, 0.16);
      const on = hide(k, (g) => {
        tube(
          g,
          APE,
          [
            [0, -0.24, -0.05, 0.24, 0.2],
            [0, -0.08, 0.0, 0.235, 0.215],
            [0, 0.1, 0.01, 0.25, 0.23],
            [0, 0.26, -0.01, 0.21, 0.2],
            [0, 0.38, -0.03, 0.1, 0.11],
          ],
          10,
        );
        // The face, with a grown male's cheek pads framing it like a plate.
        tube(
          g,
          face,
          [
            [0, 0.05, 0.1, 0.31, 0.24],
            [0, 0.05, 0.19, 0.28, 0.21],
            [0, 0.05, 0.22, 0.17, 0.14],
          ],
          10,
        );
        tube(
          g,
          lip,
          [
            [0, -0.05, 0.17, 0.15, 0.12],
            [0, -0.07, 0.32, 0.13, 0.095],
            [0, -0.08, 0.39, 0.085, 0.06],
          ],
          8,
        );
      });
      on([0.15, 0.05, 0.4], eye(0.026, mix(Z.wood.num, INK, 0.2)));
      on([0.0, 0.2, 0.13], (dab) => dab(INK, 0.016, 0.011));
      on([-0.095, 0.2, 0], (dab) => dab(INK, 0.07, 0.008));
      // The beard grows from under the lip.
      tube(
        k,
        mix(APE, P.gold, 0.2),
        [
          [0, -0.1, 0.2, 0.13, 0.11],
          [0, -0.24, 0.2, 0.09, 0.08],
          [0, -0.38, 0.17, 0.02],
        ],
        7,
      );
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
      // As broad as the neck it grows from, pinched before the eyes, then the great square muzzle.
      const on = hide(k, (g) => {
        loft(
          g,
          (i, n) => (n.y < -0.45 || i > 5 ? lip : HIPPO),
          [
            [-0.26, 0.42, -0.4, 0.24],
            [-0.08, 0.38, -0.36, 0.27],
            [0.08, 0.33, -0.31, 0.27],
            [0.22, 0.28, -0.28, 0.2],
            [0.34, 0.31, -0.29, 0.14],
            [0.46, 0.36, -0.3, 0.12],
            [0.56, 0.34, -0.27, 0.07],
            [0.61, 0.23, -0.2, 0.0],
          ],
          10,
          true,
        );
        // Eyes sit high on low mounds.
        pair(
          g,
          HIPPO,
          [
            [0.15, 0.15, -0.08, 0.07, 0.07],
            [0.165, 0.215, 0.06, 0.08, 0.07],
            [0.165, 0.21, 0.13, 0.07, 0.06],
            [0.15, 0.14, 0.22, 0.05, 0.04],
          ],
          7,
        );
      });
      on([0.205, 0.04, 1.15, 0.05], eye(0.03));
      on([0.0, 0.42, 0.26, 0.62], (dab) => dab(mix(HIPPO, INK, 0.6), 0.036, 0.03));
      for (const s of [-1, 1]) {
        // The mouth line, curling up at the cheek.
        tube(
          k,
          mix(HIPPO, INK, 0.7),
          [
            [0, -0.15, 0.6, 0.008],
            [s * 0.23, -0.15, 0.585, 0.008],
            [s * 0.345, -0.13, 0.48, 0.008],
            [s * 0.315, -0.07, 0.34, 0.005],
          ],
          4,
        );
      }
      roundEars(k, HIPPO, lip, 0.25, 0.24, -0.16, 0.055);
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
      const on = hide(k, (g) =>
        tube(
          g,
          black,
          [
            [0, -0.17, -0.27, 0.215, 0.185],
            [0, -0.06, -0.08, 0.215, 0.225],
            [0, 0.0, 0.07, 0.19, 0.195],
            [0, -0.02, 0.19, 0.15, 0.155],
            [0, -0.06, 0.3, 0.11, 0.115],
            [0, -0.12, 0.385, 0.08, 0.085],
            [0, -0.21, 0.42, 0.062, 0.062],
          ],
          9,
        ),
      );
      on([0.05, 0.14, 1.0, 0.1], eye(0.028, mix(Z.wood.num, WHITE, 0.15)));
      on([-0.15, 0.2, 0.2, -0.1], (dab) => dab(mix(black, WHITE, 0.3), 0.012, 0.016));
      roundEars(k, black, mix(black, WHITE, 0.5), 0.13, 0.2, 0.0, 0.065);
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
      const coat = mix(INK, Z.gate.num, 0.25);
      const on = hide(k, (g) =>
        tube(
          g,
          (i, n) => (i < 2 && Math.abs(n.x) > 0.75 ? P.gold : coat),
          [
            [0, -0.13, -0.015, 0.125, 0.128],
            [0, -0.05, 0.0, 0.116, 0.122],
            [0, 0.04, 0.01, 0.128, 0.134],
            [0, 0.12, 0.01, 0.112, 0.12],
            [0, 0.175, 0.0, 0.065, 0.07],
            [0, 0.195, -0.005, 0.02],
          ],
          10,
        ),
      );
      on([0.07, 0.03, 0.85], (dab) => {
        dab(mix(coat, WHITE, 0.75), 0.018, 0.019);
        dab(INK, 0.012, 0.013, { lift: 0.005 });
      });
      tube(
        k,
        coat,
        [
          [0, 0.045, 0.11, 0.044, 0.042],
          [0, 0.035, 0.19, 0.026, 0.026],
          [0, 0.005, 0.27, 0.005],
        ],
        6,
      );
      tube(
        k,
        P.gold,
        [
          [0, 0.018, 0.12, 0.032, 0.02],
          [0, 0.008, 0.2, 0.014, 0.01],
          [0, -0.002, 0.24, 0.004],
        ],
        5,
      );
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
      const pad = mix(SEAL, WHITE, 0.4);
      const on = hide(k, (g) =>
        tube(
          g,
          (i, n) => (i < 2 && n.z > 0.75 ? mix(SEAL, WHITE, 0.4) : i > 3 && n.y < 0.3 ? pad : SEAL),
          [
            [0, -0.24, -0.09, 0.16, 0.12],
            [0, -0.08, -0.01, 0.16, 0.14],
            [0, 0.03, 0.03, 0.165, 0.155],
            [0, 0.07, 0.11, 0.15, 0.135],
            [0, 0.045, 0.19, 0.11, 0.1],
            [0, 0.03, 0.25, 0.07, 0.062],
          ],
          10,
        ),
      );
      on([0.09, 0.1, 0.75, 0.1], eye(0.032));
      on([0.06, 0.15, 0, 0.1], (dab) => dab(INK, 0.026, 0.018));
      on([0.02, 0.15, 0], (dab) => dab(INK, 0.022, 0.005, { v: -0.012 }));
      for (const s of [-1, 1])
        for (const y of [0.0, 0.022])
          tube(
            k,
            WHITE,
            [
              [s * 0.06, y + 0.01, 0.23, 0.004],
              [s * 0.16, y, 0.22, 0.002],
            ],
            3,
          );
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
          [0, 0.77, -0.1, 0.385, 0.355],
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
      paws(k, shade, 0.26, 0.46, 0.13);
      paws(k, shade, 0.25, -0.58, 0.125);
      k.ball(0.08, ICE_WHITE, { y: 0.86, z: -1.0, sz: 0.9 }, 1);
    },
    head: (k) => {
      const shade = mix(ICE_WHITE, Z.stone.num, 0.3);
      const on = hide(k, (g) =>
        tube(
          g,
          (i, n) => (i > 3 && n.y < -0.5 ? shade : ICE_WHITE),
          [
            [0, -0.12, -0.3, 0.31, 0.28],
            [0, -0.05, -0.12, 0.25, 0.235],
            [0, 0.01, 0.04, 0.22, 0.205],
            [0, 0.01, 0.15, 0.185, 0.17],
            [0, -0.03, 0.24, 0.125, 0.12],
            [0, -0.045, 0.34, 0.105, 0.095],
            [0, -0.05, 0.385, 0.07, 0.065],
          ],
          10,
        ),
      );
      on([0.05, 0.14, 0.6, 0.1], eye(0.026));
      on([-0.005, 0.26, 0, 0.1], (dab) => dab(INK, 0.042, 0.03));
      on([-0.085, 0.22, 0.22], (dab) => dab(INK, 0.036, 0.007, { roll: 0.3 }));
      roundEars(k, ICE_WHITE, mix(INK, WHITE, 0.55), 0.155, 0.195, 0.02, 0.062);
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
      const on = hide(k, (g) => {
        tube(
          g,
          WALRUS,
          [
            [0, -0.24, -0.08, 0.31, 0.29],
            [0, -0.06, -0.02, 0.27, 0.255],
            [0, 0.07, 0.05, 0.25, 0.23],
            [0, 0.09, 0.16, 0.215, 0.185],
            [0, 0.03, 0.27, 0.16, 0.13],
          ],
          10,
        );
        // Whisker pads swelling out of the muzzle.
        for (const s of [-1, 1])
          tube(
            g,
            pad,
            [
              [s * 0.09, 0.02, 0.18, 0.11, 0.11],
              [s * 0.095, -0.005, 0.31, 0.1, 0.095],
              [s * 0.09, -0.01, 0.37, 0.055, 0.055],
            ],
            8,
          );
      });
      for (const s of [-1, 1])
        tube(
          k,
          IVORY,
          [
            [s * 0.1, -0.04, 0.3, 0.038],
            [s * 0.115, -0.26, 0.34, 0.032],
            [s * 0.11, -0.46, 0.31, 0.008],
          ],
          7,
        );
      on([0.11, 0.1, 0.72, 0.1], eye(0.027));
      on([0.08, 0.2, 0, 0.15], (dab) => dab(INK, 0.045, 0.026));
      for (const [y, yaw] of [
        [0.02, 0.22],
        [-0.02, 0.36],
        [0.03, 0.42],
      ] as const)
        on([y, 0.12, yaw], (dab) => dab(INK, 0.008, 0.008, { deep: 1 }));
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
      // A winter coat: deep, rounded and close to the ground.
      const shade = mix(ICE_WHITE, Z.stone.num, 0.4);
      tube(
        k,
        (_i, n) => (n.y < -0.6 ? shade : ICE_WHITE),
        [
          [0, 0.43, -0.42, 0.06, 0.08],
          [0, 0.4, -0.34, 0.14, 0.19],
          [0, 0.39, -0.12, 0.155, 0.205],
          [0, 0.4, 0.12, 0.16, 0.215],
          [0, 0.45, 0.28, 0.145, 0.205],
          [0, 0.48, 0.35, 0.1, 0.13],
        ],
        9,
      );
      pair(
        k,
        ICE_WHITE,
        [
          [0.07, 0.38, 0.2, 0.07, 0.1],
          [0.085, 0.2, 0.2, 0.055],
          [0.085, 0.03, 0.21, 0.044],
        ],
        6,
      );
      pair(
        k,
        ICE_WHITE,
        [
          [0.07, 0.4, -0.27, 0.075, 0.13],
          [0.09, 0.24, -0.23, 0.065, 0.08],
          [0.09, 0.14, -0.32, 0.042],
          [0.09, 0.03, -0.28, 0.044],
        ],
        6,
      );
      paws(k, shade, 0.085, 0.22, 0.045);
      paws(k, shade, 0.09, -0.27, 0.045);
      // The brush: as long as the back, thick in the middle, the tip turned up.
      tube(
        k,
        (i) => (i > 3 ? shade : ICE_WHITE),
        [
          [0, 0.46, -0.36, 0.06],
          [0, 0.42, -0.54, 0.1, 0.11],
          [0, 0.37, -0.74, 0.12, 0.135],
          [0, 0.4, -0.94, 0.1, 0.115],
          [0, 0.5, -1.08, 0.055, 0.065],
          [0, 0.58, -1.14, 0.008],
        ],
        8,
      );
    },
    head: (k) => {
      const on = hide(k, (g) =>
        tube(
          g,
          ICE_WHITE,
          [
            [0, -0.19, -0.13, 0.165, 0.15],
            [0, -0.05, -0.02, 0.17, 0.17],
            [0, 0.005, 0.06, 0.16, 0.142],
            [0, -0.005, 0.13, 0.115, 0.1],
            [0, -0.03, 0.19, 0.06, 0.058],
            [0, -0.038, 0.245, 0.038, 0.036],
          ],
          9,
        ),
      );
      on([0.03, 0.08, 0.6, 0.1], eye(0.02, P.gold));
      on([-0.025, 0.15, 0, 0.1], (dab) => dab(INK, 0.022, 0.018));
      leafEars(k, ICE_WHITE, mix(INK, WHITE, 0.6), 0.085, 0.105, 0.015, 0.125, 0.25);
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
        (i, n) => (n.z > 0.3 && i < 3 ? WHITE : coat),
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
      const coat = mix(INK, Z.gate.num, 0.2);
      const on = hide(k, (g) =>
        tube(
          g,
          (i, n) => (i > 0 && i < 4 && Math.abs(n.x) > 0.45 && n.z > -0.35 ? WHITE : coat),
          [
            [0, -0.12, -0.01, 0.132, 0.13],
            [0, -0.045, 0.0, 0.12, 0.124],
            [0, 0.03, 0.015, 0.128, 0.132],
            [0, 0.1, 0.015, 0.112, 0.118],
            [0, 0.155, 0.005, 0.07, 0.08],
            [0, 0.18, -0.005, 0.02],
          ],
          10,
        ),
      );
      // The bill: tall, thin and banded, as deep as the face where it meets it.
      const bands = [mix(Z.gate.num, WHITE, 0.1), P.yellow, ORANGE, ORANGE];
      tube(
        k,
        (i) => bands[i]!,
        [
          [0, 0.025, 0.11, 0.04, 0.085],
          [0, 0.025, 0.165, 0.034, 0.085],
          [0, 0.02, 0.185, 0.032, 0.08],
          [0, 0.01, 0.24, 0.022, 0.052],
          [0, -0.01, 0.285, 0.005, 0.012],
        ],
        7,
      );
      on([0.05, 0.03, 0.9], eye(0.018));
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
      const on = hide(k, (g) =>
        tube(
          g,
          (i) => (i < 3 && i % 2 ? crease : skin),
          [
            [0, -0.05, -0.14, 0.115, 0.11],
            [0, -0.02, -0.04, 0.108, 0.105],
            [0, 0.02, 0.05, 0.1, 0.1],
            [0, 0.06, 0.12, 0.102, 0.1],
            [0, 0.09, 0.2, 0.12, 0.108],
            [0, 0.085, 0.29, 0.112, 0.092],
            [0, 0.06, 0.36, 0.072, 0.06],
          ],
          9,
        ),
      );
      on([0.11, 0.23, 0.95, 0.1], eye(0.024));
      on([0.05, 0.2, 0.28], (dab) => dab(INK, 0.034, 0.006, { roll: 0.25 }));
      on([0.09, 0.24, 0.1, 0.1], (dab) => dab(INK, 0.007, 0.006));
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
      path.push(
        [0.0, 0.42, 0.0, 0.075],
        [0, 0.55, 0.03, 0.066],
        [0, 0.64, 0.08, 0.06],
        [0, 0.675, 0.16, 0.056],
      );
      tube(k, (i, dir) => (dir.y > 0.2 && i % 3 === 0 ? d : GREEN), path, 6);
    },
    head: (k) => {
      viperHead(k, 1.35);
    },
    neck: [0, 0.685, 0.18],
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
      viperHead(g, 1.4);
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
          0.05,
          0.075 - i * 0.004,
          P.yellow,
          { x: 0.02 - i * 0.008, y: 0.29, z: 0.34 - i * 0.09, sx: 0.35 },
          4,
        );
    },
    head: (k) => {
      reptileHead(k, GREEN, mix(GREEN, P.yellow, 0.6), 0.9);
    },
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
      reptileHead(k, c, mix(c, Z.path.num, 0.4), 1.15);
      tongue(k, P.yellow, 0.3, 0.12);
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
      reptileHead(k, mix(INK, Z.woodDark.num, 0.3), mix(INK, Z.woodDark.num, 0.15), 1.15, ORANGE);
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
      for (const z of [-0.48, 0.46]) {
        pair(
          k,
          CAMEL,
          [
            [0.17, 1.02, z, 0.15, 0.2],
            [0.2, 0.68, z, 0.12, 0.14],
            [0.2, 0.52, z, 0.105],
            [0.2, 0.44, z, 0.09],
            [0.2, 0.1, z, 0.08],
          ],
          7,
        );
        paws(k, foot, 0.2, z, 0.1);
      }
      tube(
        k,
        CAMEL,
        [
          [0, 1.16, -0.72, 0.045],
          [0, 0.9, -0.82, 0.028],
          [0, 0.72, -0.81, 0.045],
          [0, 0.6, -0.8, 0.008],
        ],
        5,
      );
    },
    head: (k) => {
      const pale = mix(CAMEL, P.white, 0.35);
      // The neck dips forward out of the chest, then climbs: a soft S.
      tube(
        k,
        CAMEL,
        [
          [0, -0.05, -0.26, 0.24, 0.25],
          [0, -0.1, -0.06, 0.2, 0.22],
          [0, -0.02, 0.12, 0.165, 0.185],
          [0, 0.16, 0.24, 0.142, 0.155],
          [0, 0.36, 0.29, 0.126, 0.138],
          [0, 0.52, 0.31, 0.115, 0.125],
        ],
        10,
      );
      const skull = new Kit();
      const on = hide(skull, (g) =>
        loft(
          g,
          (i, n) => (i > 4 || (i > 2 && n.y < -0.5) ? pale : CAMEL),
          [
            [-0.13, 0.08, -0.1, 0.06],
            [-0.05, 0.135, -0.16, 0.115],
            [0.05, 0.14, -0.15, 0.125],
            [0.14, 0.112, -0.12, 0.085],
            [0.22, 0.095, -0.115, 0.05],
            [0.3, 0.1, -0.12, 0.04],
            [0.345, 0.07, -0.09, 0.015],
          ],
          10,
          true,
        ),
      );
      on([0.04, 0.06, 0.95, 0.1], eye(0.028));
      on([0.01, 0.2, 0.3, 0.1], (dab) => dab(mix(CAMEL, INK, 0.6), 0.016, 0.009, { roll: 0.4 }));
      on([-0.06, 0.2, 0.3], (dab) => dab(mix(CAMEL, INK, 0.6), 0.045, 0.006, { roll: 0.2 }));
      roundEars(skull, CAMEL, pale, 0.105, 0.1, -0.05, 0.04);
      k.raw(skull.build(), { y: 0.56, z: 0.34, rx: 0.14, s: 1.14 });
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
          k.cyl(0.075, 0.1, 0.12, mix(SPOT, INK, 0.4), { x: s * 0.17, z, sz: 1.2 }, 7);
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
          [0, 0.9, 0.2, 0.026, 0.05],
        ],
        4,
      ); // mane
      const pale = mix(TAN, WHITE, 0.4);
      // A wide brow between the horns, a short taper, soft broad lips.
      const skull = new Kit();
      const on = hide(skull, (g) =>
        loft(
          g,
          (i, n) => (i > 3 || (i > 1 && n.y < -0.5) ? pale : TAN),
          [
            [-0.13, 0.08, -0.1, 0.07],
            [-0.04, 0.135, -0.14, 0.125],
            [0.06, 0.14, -0.14, 0.12],
            [0.15, 0.108, -0.115, 0.075],
            [0.23, 0.088, -0.1, 0.04],
            [0.31, 0.09, -0.1, 0.025],
            [0.355, 0.06, -0.075, 0.0],
          ],
          10,
          true,
        ),
      );
      on([0.03, 0.06, 0.95, 0.1], eye(0.028));
      on([-0.01, 0.22, 0.28, 0.1], (dab) => dab(mix(SPOT, INK, 0.4), 0.014, 0.01));
      on([-0.06, 0.2, 0.28], (dab) => dab(mix(SPOT, INK, 0.4), 0.04, 0.006, { roll: 0.2 }));
      for (const s of [-1, 1])
        tube(
          skull,
          (i) => (i > 0 ? SPOT : TAN),
          [
            [s * 0.06, 0.09, -0.01, 0.036],
            [s * 0.066, 0.21, -0.035, 0.028],
            [s * 0.068, 0.235, -0.04, 0.042],
            [s * 0.07, 0.275, -0.048, 0.034],
          ],
          7,
        );
      leafEars(skull, TAN, pale, 0.12, 0.06, -0.06, 0.16, 1.2);
      k.raw(skull.build(), { y: 0.98, z: 0.4, rx: 0.4, s: 1.28 });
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
        for (const z of [0.44, -0.48])
          k.cyl(0.06, 0.085, 0.1, black, { x: s * 0.14, z, sz: 1.15 }, 7);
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
            [0, 0.4, 0.08, 0.026, 0.07],
          ],
          4,
        ),
        4,
      ); // stiff mane
      // A pony's head: deep round cheeks, a straight short face, a soft black nose.
      const skull = new Kit();
      const on = hide(skull, (g) =>
        loft(
          g,
          (i) => (i > 6 ? black : i % 2 ? black : white),
          [
            [-0.12, 0.07, -0.1, 0.07],
            [-0.06, 0.115, -0.155, 0.105],
            [0.0, 0.122, -0.165, 0.115],
            [0.045, 0.12, -0.155, 0.112],
            [0.09, 0.11, -0.135, 0.1],
            [0.135, 0.1, -0.115, 0.085],
            [0.18, 0.09, -0.1, 0.068],
            [0.225, 0.085, -0.095, 0.055],
            [0.29, 0.087, -0.095, 0.045],
            [0.33, 0.058, -0.07, 0.015],
          ],
          10,
          true,
        ),
      );
      on([0.03, 0.05, 1.0, 0.1], (dab) => {
        dab(white, 0.036, 0.034, { deep: 0.2 });
        dab(INK, 0.025, 0.027, { lift: 0.005 });
        dab(WHITE, 0.007, 0.007, { u: 0.006, v: 0.009, lift: 0.015 });
      });
      on([0.0, 0.2, 0.3, 0.1], (dab) => dab(mix(black, WHITE, 0.35), 0.012, 0.014));
      leafEars(skull, white, black, 0.07, 0.085, -0.045, 0.14, 0.2);
      k.raw(skull.build(), { y: 0.38, z: 0.22, rx: 0.46, s: 1.24 });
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
      bigCatFace(k, LION, mix(LION, WHITE, 0.32));
      const mane = new Kit();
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
          mane.add(lock, color, { x: Math.sin(a) * r, y: 0.05 + Math.cos(a) * r, z, s: long });
        }
      };
      mane.ball(0.4, mix(MANE, INK, 0.28), { y: 0.04, z: -0.2, sz: 0.85 }, 1);
      layer(10, 0.2, 0.06, 0.26, 0.15, 0.95, mix(MANE, LION, 0.35));
      layer(11, 0.27, -0.07, 0.4, 0.2, 1.1, MANE);
      layer(10, 0.27, -0.2, 0.52, 0.24, 1.3, mix(MANE, INK, 0.28));
      k.raw(mane.build(), { z: -0.01, s: 1.1 });
      roundEars(k, LION, mix(LION, MANE, 0.65), 0.185, 0.25, 0.07, 0.075);
    },
    neck: [0, 1.2, 0.76],
    // Slow and unhurried: chin up, surveying.
    idle: (t) => ({ nod: -0.06 + Math.sin(t * 0.35) * 0.05, turn: Math.sin(t * 0.28) * 0.5 }),
  },
  lioness: {
    body: (k) => {
      bigCat(k, 1);
    },
    head: (k) => {
      const pale = mix(LION, WHITE, 0.32);
      bigCatFace(k, LION, pale);
      roundEars(k, LION, mix(LION, MANE, 0.5), 0.185, 0.21, -0.01, 0.088);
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
      const on = hide(k, (g) =>
        tube(
          g,
          ELEPHANT,
          [
            [0, -0.1, -0.28, 0.32, 0.31],
            [0, 0.14, 0.02, 0.36, 0.38],
            [0, 0.18, 0.2, 0.32, 0.34],
            [0, 0.06, 0.36, 0.24, 0.26],
            [0, -0.06, 0.46, 0.17, 0.18],
          ],
          9,
        ),
      );
      on([0.12, 0.22, 1.15], eye(0.03, mix(Z.wood.num, INK, 0.2)));
      // The lower jaw, tucked under the trunk.
      tube(
        k,
        mix(ELEPHANT, INK, 0.07),
        [
          [0, -0.12, 0.08, 0.2, 0.16],
          [0, -0.2, 0.3, 0.13, 0.11],
          [0, -0.24, 0.44, 0.06, 0.05],
        ],
        8,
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
      // Short, deep and square: a heavy cheek, a dip behind the horns, a blunt lip.
      const on = hide(k, (g) =>
        loft(
          g,
          RHINO,
          [
            [-0.3, 0.38, -0.36, 0.33],
            [-0.12, 0.31, -0.35, 0.28],
            [0.04, 0.26, -0.34, 0.21],
            [0.17, 0.225, -0.32, 0.12],
            [0.28, 0.19, -0.3, 0.06],
            [0.38, 0.185, -0.29, 0.045],
            [0.46, 0.17, -0.27, 0.01],
            [0.5, 0.11, -0.22, -0.06],
          ],
          10,
          true,
        ),
      );
      tube(
        k,
        horn,
        [
          [0, -0.02, 0.38, 0.1, 0.1],
          [0, 0.1, 0.415, 0.066, 0.07],
          [0, 0.24, 0.425, 0.038, 0.042],
          [0, 0.38, 0.39, 0.006],
        ],
        7,
      );
      tube(
        k,
        horn,
        [
          [0, 0.06, 0.2, 0.075, 0.08],
          [0, 0.15, 0.215, 0.044, 0.048],
          [0, 0.23, 0.2, 0.006],
        ],
        7,
      );
      on([-0.02, 0.12, 1.0, 0.05], eye(0.028));
      on([-0.1, 0.3, 0.55], (dab) => dab(mix(RHINO, INK, 0.7), 0.02, 0.014));
      on([-0.2, 0.28, 0.36], (dab) => dab(mix(RHINO, INK, 0.7), 0.07, 0.007, { roll: 0.2 }));
      leafEars(k, RHINO, mix(RHINO, INK, 0.3), 0.17, 0.2, -0.06, 0.17, 0.3);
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
          [0.045, 0.505, 0.0, 0.03],
          [0.085, 0.46, 0.01, 0.034],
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
      const belly = mix(MEERKAT, WHITE, 0.5);
      const mask = mix(INK, Z.woodDark.num, 0.3);
      // A slim neck straight up out of the shoulders, then a neat wedge of a head.
      tube(
        k,
        (_i, n) => (n.z > 0.5 ? belly : MEERKAT),
        [
          [0, -0.15, -0.002, 0.105, 0.074],
          [0, -0.08, 0.0, 0.085, 0.07],
          [0, 0.0, 0.005, 0.07, 0.066],
          [0, 0.05, 0.01, 0.06, 0.058],
        ],
        8,
      );
      const on = hide(k, (g) =>
        loft(
          g,
          (i, n) => (i > 2 && n.y < -0.3 ? belly : MEERKAT),
          [
            [-0.085, 0.045, 0.0, 0.085],
            [-0.05, 0.08, -0.025, 0.125],
            [0.01, 0.09, -0.032, 0.138],
            [0.06, 0.078, -0.028, 0.115],
            [0.105, 0.048, -0.02, 0.068],
            [0.15, 0.03, -0.012, 0.04],
            [0.172, 0.016, 0.0, 0.028],
          ],
          9,
          true,
        ),
      );
      on([0.07, 0.035, 0.75], (dab) => {
        dab(mask, 0.03, 0.026, { deep: 0.25, roll: -0.2 });
        dab(mix(P.gold, Z.woodDark.num, 0.3), 0.014, 0.015, { lift: 0.005 });
        dab(INK, 0.009, 0.01, { lift: 0.009 });
        dab(WHITE, 0.004, 0.004, { u: 0.003, v: 0.005, lift: 0.014 });
      });
      on([0.02, 0.1, 0], (dab) => dab(INK, 0.014, 0.011));
      on([0.05, -0.02, 1.5], (dab) => dab(mask, 0.02, 0.026, { deep: 0.5 }));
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
  /** The head's size, if it isn't modelled at its own. */
  head?: number;
}

/**
 * Zoo-toy proportions, all in one place: stocky bodies under heads modelled to read from the couch.
 */
const BUILDS: Readonly<Record<SpeciesId, Build>> = {
  gorilla: { body: [1.06, 1, 1] },
  parrot: { body: [1.12, 0.92, 1.05] },
  tiger: { body: [1.2, 1, 0.77] },
  orangutan: { body: [1.06, 0.95, 1] },
  hippo: { body: [1.1, 1, 0.74] },
  tapir: { body: [1.2, 0.97, 0.73] },
  penguin: { body: [1.18, 0.86, 1.18] },
  seal: { body: [1.35, 1.08, 0.68] },
  polarBear: { body: [1.14, 0.97, 0.7], head: 1.1 },
  walrus: { body: [1.05, 1, 0.78] },
  arcticFox: { body: [1.4, 0.95, 0.7] },
  puffin: { body: [1.12, 0.92, 1.1] },
  tortoise: { body: [1.05, 1, 0.92] },
  snake: { body: [1, 1, 1] },
  slither: { body: [1, 1, 1] },
  lizard: { body: [1.4, 1.5, 0.58] },
  komodo: { body: [1.4, 1.5, 0.58] },
  gila: { body: [1.2, 1.3, 0.66] },
  camel: { body: [1.16, 0.94, 0.82] },
  giraffe: { body: [1.2, 0.86, 0.85] },
  zebra: { body: [1.2, 0.95, 0.77] },
  lion: { body: [1.15, 1, 0.78], head: 1.12 },
  lioness: { body: [1.2, 1, 0.76] },
  elephant: { body: [1.08, 1, 0.82], head: 1.3 },
  rhino: { body: [1.12, 1, 0.73] },
  meerkat: { body: [1.28, 0.86, 1.1] },
};

const scaled =
  (part: (k: Kit) => void, sx: number, sy: number, sz: number) =>
  (k: Kit): void => {
    const own = new Kit();
    part(own);
    k.raw(own.build(), { sx, sy, sz });
  };

function built(shape: Species, { body: [w, h, l], head = 1 }: Build): Species {
  return {
    ...shape,
    body: scaled(shape.body, w, h, l),
    head: scaled(shape.head, head, head, head),
    neck: [shape.neck[0] * w, shape.neck[1] * h, shape.neck[2] * l],
  };
}

export const SPECIES = Object.fromEntries(
  (Object.keys(SHAPES) as SpeciesId[]).map((id) => [id, built(SHAPES[id], BUILDS[id])]),
) as Readonly<Record<SpeciesId, Species>>;

/** A forked tongue, flicked out of a mouth at `z`. */
function tongue(k: Kit, c: number, z: number, l: number): void {
  for (const s of [-1, 1])
    tube(
      k,
      c,
      [
        [0, -0.02, z - 0.04, 0.008, 0.005],
        [0, -0.025, z + l * 0.6, 0.007, 0.004],
        [s * l * 0.2, -0.03, z + l, 0.002],
      ],
      4,
    );
}

/** A viper's head: it widens out of the neck to the jaw, then a blunt snout. */
export function viperHead(k: Kit, s: number): void {
  const d = mix(GREEN, Z.jungleAccent.num, 0.55);
  const on = hide(k, (g) =>
    tube(
      g,
      (i, n) => (n.y > 0.75 && i > 0 && i < 4 ? d : GREEN),
      [
        [0, -0.02 * s, -0.08 * s, 0.045 * s, 0.045 * s],
        [0, -0.005 * s, -0.02 * s, 0.062 * s, 0.054 * s],
        [0, 0, 0.05 * s, 0.092 * s, 0.062 * s],
        [0, 0, 0.11 * s, 0.09 * s, 0.06 * s],
        [0, -0.004 * s, 0.18 * s, 0.062 * s, 0.046 * s],
        [0, -0.008 * s, 0.22 * s, 0.032 * s, 0.026 * s],
      ],
      8,
    ),
  );
  on([0.012 * s, 0.11 * s, 1.0, 0.3], eye(0.017 * s, P.gold));
  tongue(k, Z.desertAccent.num, 0.22 * s, 0.09 * s);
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
