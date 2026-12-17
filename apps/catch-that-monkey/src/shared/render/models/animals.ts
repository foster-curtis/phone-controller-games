// The zoo's animals (SPEC §6.5, §6.17): decoration only, never simulated. Each species is two merged
// meshes, a body and a head on a neck pivot, drawn instanced over the whole map (two draw calls a
// species), with small idle loops posed from the clock: sway, look around, graze, waddle.
import * as THREE from 'three';
import type { MapDef } from '../../../content/maps/types';
import { theme } from '../../theme';
import { Kit, PALETTE as P } from '../kit';
import { mix, PEN_GROUND_M, spotIn } from './dress';

const INK = theme.color.brandInk.num;
const Z = theme.zoo;

export type SpeciesId = 'gorilla' | 'penguin' | 'tortoise' | 'giraffe';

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
};

/** Who lives where, by silhouette kind: angle from outward, how far out, facing offset, scale. */
const PENS: Readonly<
  Record<string, { species: SpeciesId; at: [number, number, number, number][] }>
> = {
  'gorilla-rock': {
    species: 'gorilla',
    at: [
      [1.35, 0.74, 0.2, 1.05],
      [-1.5, 0.74, -0.3, 0.9],
      [3.0, 0.72, 0.4, 0.8],
    ],
  },
  'ice-floe': {
    species: 'penguin',
    at: [
      [0.5, 0.76, 0.2, 1],
      [0.95, 0.74, -0.3, 0.85],
      [-0.7, 0.76, 0.4, 1],
      [-1.7, 0.74, 0, 0.95],
      [1.8, 0.74, 0.5, 0.8],
      [-2.3, 0.76, -0.4, 0.9],
    ],
  },
  'shell-dome': {
    species: 'tortoise',
    at: [
      [1.5, 0.74, 1.2, 1],
      [-1.2, 0.75, -1.0, 0.85],
      [3.1, 0.74, 1.4, 0.95],
      [-0.3, 0.76, -1.3, 0.6],
    ],
  },
  'tall-trees': {
    species: 'giraffe',
    at: [
      [0.7, 0.72, 1.0, 1.05],
      [3.0, 0.7, -0.9, 0.95],
      [-2.0, 0.72, 0.9, 0.75],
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

export function speciesGeometry(id: SpeciesId): {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
} {
  const body = new Kit();
  const head = new Kit();
  SPECIES[id].body(body);
  SPECIES[id].head(head);
  return { body: body.build(), head: head.build() };
}

export interface AnimalsModel {
  readonly root: THREE.Group;
  readonly count: number;
  update(t: number): void;
}

/** Poses one animal's two matrices at time `t`. */
export function poseAnimal(
  sp: Species,
  a: Animal,
  t: number,
  body: THREE.Matrix4,
  head: THREE.Matrix4,
): void {
  const p = sp.idle(t + a.phase);
  q.setFromEuler(e.set(p.pitch ?? 0, a.yaw, p.roll ?? 0, 'YXZ'));
  body.compose(v.set(a.x, a.y + (p.hop ?? 0), a.z), q, one.setScalar(a.s));
  q.setFromEuler(e.set(p.nod ?? 0, p.turn ?? 0, 0, 'YXZ'));
  head.compose(v.set(...sp.neck), q, one.setScalar(1)).premultiply(body);
}
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const one = new THREE.Vector3();

export function buildAnimals(map: MapDef, material: THREE.Material): AnimalsModel {
  const root = new THREE.Group();
  root.name = 'zoo-animals';
  const herds: {
    sp: Species;
    list: Animal[];
    body: THREE.InstancedMesh;
    head: THREE.InstancedMesh;
  }[] = [];
  const bySpecies = new Map<SpeciesId, Animal[]>();
  for (const block of map.blocks) {
    const home = PENS[block.silhouette ?? ''];
    if (!home) continue;
    const list = bySpecies.get(home.species) ?? [];
    home.at.forEach(([a, f, face, s], i) => {
      const at = spotIn(map, block, a, f);
      const yaw = outYaw(map, at, block) + face;
      list.push({ ...at, y: block.floorHeight + PEN_GROUND_M, yaw, s, phase: i * 2.3 });
    });
    bySpecies.set(home.species, list);
  }
  let count = 0;
  for (const [id, list] of bySpecies) {
    const g = speciesGeometry(id);
    const body = new THREE.InstancedMesh(g.body, material, list.length);
    const head = new THREE.InstancedMesh(g.head, material, list.length);
    for (const m of [body, head]) {
      m.castShadow = true;
      m.frustumCulled = false;
      m.name = `animals-${id}`;
      root.add(m);
    }
    herds.push({ sp: SPECIES[id], list, body, head });
    count += list.length;
  }
  const mb = new THREE.Matrix4();
  const mh = new THREE.Matrix4();
  const model: AnimalsModel = {
    root,
    count,
    update(t) {
      for (const h of herds) {
        h.list.forEach((a, i) => {
          poseAnimal(h.sp, a, t, mb, mh);
          h.body.setMatrixAt(i, mb);
          h.head.setMatrixAt(i, mh);
        });
        h.body.instanceMatrix.needsUpdate = true;
        h.head.instanceMatrix.needsUpdate = true;
      }
    },
  };
  model.update(0);
  return model;
}

/** Facing away from the block's middle, toward the path. */
function outYaw(
  map: MapDef,
  at: { x: number; z: number },
  block: MapDef['blocks'][number],
): number {
  const mid = spotIn(map, block, 0, 0);
  return Math.atan2(at.x - mid.x, at.z - mid.z);
}
