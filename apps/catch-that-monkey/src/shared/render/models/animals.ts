// The zoo's animals (SPEC §6.5, §6.17): decoration only, never simulated. Each species is two merged
// geometries, a body and a head on a neck pivot, all drawn by one batched mesh, with small idle loops posed from the clock: sway, look around, graze, waddle.
import * as THREE from 'three';
import type { BiomeId, MapDef } from '../../../content/maps/types';
import { theme } from '../../theme';
import { fadeStateOf, fadeUniforms, seeThroughMaterial } from '../cameras';
import { Kit } from '../kit';
import { dropUndersides, mix, PEN_GROUND_M, reach, share, TONES } from './common';
import { spotIn } from './dress';
import { SPECIES, type Species, type SpeciesId } from './species';

const INK = theme.color.brandInk.num;

export { SPECIES, type SpeciesId } from './species';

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
      [1.35, 1.35, 0.785, 0.8],
      [-1.75, 1.75, -0.785, 0.65],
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
      [2.15, -0.2, R, 1.1],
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
      [-1.9, -1.6, 3.9, 1.0],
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

export function speciesGeometry(id: SpeciesId): {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
} {
  const body = new Kit();
  const head = new Kit();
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
 * skips the ones outside each camera. An animal whose block is faded out of a camera's way fades with
 * it (`blocks` by id), so none is left floating.
 */
export function buildAnimals(
  map: MapDef,
  material: THREE.Material,
  blocks: ReadonlyMap<string, THREE.Object3D> = new Map(),
): AnimalsModel {
  const root = new THREE.Group();
  root.name = 'zoo-animals';
  const herd: { id: SpeciesId; a: Animal; block: string }[] = [];
  for (const block of map.blocks) {
    const pen = PENS[block.silhouette ?? ''];
    pen?.homes.forEach(([x, z, face, s, up = 0, id], i) => {
      const at = spotIn(map, block, x, z);
      const y = block.floorHeight + PEN_GROUND_M + up;
      herd.push({
        id: id ?? pen.species,
        block: block.id,
        a: { x: at.x, y, z: at.z, yaw: at.yaw + face, s, phase: i * 2.3 },
      });
    });
  }
  const trails = map.blocks.flatMap((b) =>
    b.silhouette === 'coil-tower' ? slitherTracks(map, b).map((t) => ({ ...t, block: b.id })) : [],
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
  const instances = herd.length * 2 + trails.length * (LINKS + 1);
  // One texel per instance: how faded its block is in the view being drawn.
  const fades = new Float32Array(instances);
  const fadeTexture = new THREE.DataTexture(fades, instances, 1, THREE.RedFormat, THREE.FloatType);
  fadeTexture.needsUpdate = true;
  const view = fadeUniforms();
  const mesh = new THREE.BatchedMesh(
    instances,
    verts,
    faces,
    seeThroughMaterial(material, view, { value: fadeTexture }),
  );
  /** The instances standing on each block. */
  const standing = new Map<string, number[]>();
  const stand = (block: string, ...ids: number[]): void => {
    standing.set(block, [...(standing.get(block) ?? []), ...ids]);
  };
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
  const list = herd.map(({ id, a, block }) => {
    const [bodyId, headId] = ids.get(id)!;
    const far = SHOW_M * Math.sqrt(tall.get(id)! * a.s);
    const body = mesh.addInstance(bodyId);
    const head = mesh.addInstance(headId);
    stand(block, body, head);
    return { sp: SPECIES[id], a, body, head, far };
  });
  const snakes = trails.map((track) => {
    const [link, head] = ids.get('slither')!;
    const links = Array.from({ length: LINKS }, () => mesh.addInstance(link));
    const at = mesh.addInstance(head);
    stand(track.block, ...links, at);
    return { track, links, head: at };
  });
  // The blocks' fades are set for this camera by now (`Occlusion.prepareRender`): copy them over.
  const copyFades = (): void => {
    let changed = false;
    for (const [id, instanceIds] of standing) {
      const block = blocks.get(id);
      const state = block && fadeStateOf(block);
      const fade = state?.uCtmFade.value ?? 0;
      if (state && fade > 0) {
        view.uCtmFloor.value = state.uCtmFloor.value;
        view.uCtmTarget.value.copy(state.uCtmTarget.value);
        view.uCtmRadius.value = state.uCtmRadius.value;
      }
      for (const i of instanceIds) {
        if (fades[i] === Math.fround(fade)) continue;
        fades[i] = fade;
        changed = true;
      }
    }
    if (changed) fadeTexture.needsUpdate = true;
  };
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
    copyFades();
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
    dispose: () => {
      mesh.dispose();
      fadeTexture.dispose();
    },
  };
  model.update(0);
  return model;
}
