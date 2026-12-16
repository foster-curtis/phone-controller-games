// The art boundary (SPEC §5, §6.17, §12.8). Frozen at CTMR0 (BUILD_PLAN §3): additive changes only;
// the art agent keeps every name and signature here and in src/assets/2d/index.ts (BUILD_PLAN §9).
// Game code builds and poses art only through this file. The character adapters sit over the
// spike's rigs (`MonkeyRig`, `KeeperRig`, `CatchNet`); the clips the rigs lack (`keySwipe`,
// `hatShove`, `slide`, `hatDown`, `hatPop`, `huh`) map to the nearest existing pose as placeholders
// until the art pass (CTM17). `createZooModel(map)` draws a rev 7 map as flat grey blocks, one
// mesh per block, until the block-out renderer (CTMR4) replaces the body.
import * as THREE from 'three';
import type { MapDef } from '../../content/maps/types';
import type { KeeperLook } from '../messages';
import { theme } from '../theme';
import type { Vec2 } from '../sim/geom';
import { CatchNet, KeeperRig, MonkeyRig, type KeeperPose, type MonkeyPose } from './characters';
import { flatMaterial } from './kit';

export type MonkeyClip =
  'idle' | 'run' | 'caught' | 'dance' | 'keySwipe' | 'slide' | 'hatShove';
export const MONKEY_CLIPS: readonly MonkeyClip[] = [
  'idle',
  'run',
  'caught',
  'dance',
  'keySwipe',
  'slide',
  'hatShove',
];

export type KeeperClip =
  | 'idle'
  | 'run'
  | 'dive'
  | 'getUp'
  | 'gloat'
  | 'cheer'
  | 'slump'
  | 'huh'
  | 'slide'
  | 'hatDown'
  | 'hatPop';
export const KEEPER_CLIPS: readonly KeeperClip[] = [
  'idle',
  'run',
  'dive',
  'getUp',
  'gloat',
  'cheer',
  'slump',
  'huh',
  'slide',
  'hatDown',
  'hatPop',
];

/** Per-clip inputs; each clip reads only the ones it needs. */
export interface ClipParams {
  /** run: ground speed, m/s. */
  speed?: number;
  /** run: stride phase, radians (advance by speed × dt × ~2.2). */
  stride?: number;
  /** dive, getUp, slide, hatPop: progress 0..1. */
  p?: number;
  /** getUp: whether the keeper still holds the net (false for the catcher after the THWOMP). */
  net?: boolean;
}

export interface CharacterModel<C extends string> {
  readonly root: THREE.Object3D;
  /**
   * Poses the model. `t` is seconds since the clip started (looping clips use it as their clock).
   * Returns the root's lift above the ground for this pose (lying down, a dive's arc): the caller
   * sets `root.position.y` to the ground height plus it.
   */
  pose(clip: C, params: ClipParams, t: number): number;
  /** World point between the hands (the net's grip). */
  hands(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

export type MonkeyModel = CharacterModel<MonkeyClip>;
export type KeeperModel = CharacterModel<KeeperClip>;

function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m !== flatMaterial) m.dispose();
  });
}

function monkeyPose(clip: MonkeyClip, q: ClipParams, t: number): MonkeyPose {
  switch (clip) {
    case 'idle':
      return { kind: 'idle' };
    case 'run':
      return { kind: 'run', speed: q.speed ?? 0, stride: q.stride ?? 0 };
    case 'caught':
      return { kind: 'caught', t };
    case 'dance':
      return { kind: 'dance', t };
    case 'keySwipe':
    case 'hatShove':
      // Placeholder: the dance waves the keys about.
      return { kind: 'dance', t };
    case 'slide':
      // Placeholder: standing still while the lane carries it.
      return { kind: 'idle' };
  }
}

export function createMonkeyModel(): MonkeyModel {
  const rig = new MonkeyRig();
  return {
    root: rig.root,
    pose: (clip, params, t) => rig.pose(monkeyPose(clip, params, t), t),
    hands: (out) => out.copy(rig.handsWorld),
    dispose: () => disposeTree(rig.root),
  };
}

function keeperPose(clip: KeeperClip, q: ClipParams, t: number): KeeperPose {
  switch (clip) {
    case 'idle':
      return { kind: 'idle' };
    case 'run':
      return { kind: 'run', speed: q.speed ?? 0, stride: q.stride ?? 0 };
    case 'dive':
      return { kind: 'dive', p: q.p ?? 0 };
    case 'getUp':
      return q.net === undefined
        ? { kind: 'getUp', p: q.p ?? 0 }
        : { kind: 'getUp', p: q.p ?? 0, net: q.net };
    case 'gloat':
      return { kind: 'gloat', t };
    case 'cheer':
      return { kind: 'cheer', t };
    case 'slump':
      return { kind: 'slump', t };
    case 'huh':
    case 'slide':
    case 'hatDown':
    case 'hatPop':
      // Placeholder: standing still.
      return { kind: 'idle' };
  }
}

/** A keeper in a player color (the hat, SPEC §6.0) and a look (decision #65). */
export function createKeeperModel(color: string, look: KeeperLook): KeeperModel {
  const rig = new KeeperRig(color, look);
  return {
    root: rig.root,
    pose: (clip, params, t) => rig.pose(keeperPose(clip, params, t), t),
    hands: (out) => rig.handsWorld(out),
    dispose: () => disposeTree(rig.root),
  };
}

export interface ZooModel {
  readonly root: THREE.Object3D;
  /** Meshes a camera ray may be blocked by (occlusion, catch cam). */
  readonly blockers: readonly THREE.Object3D[];
  /** One mesh per block, by block id (occlusion fade, culling). */
  readonly blocks: ReadonlyMap<string, THREE.Object3D>;
  /** Animates the zoo's living parts (animals, water, later); `t` is seconds, any clock. */
  update(t: number): void;
  /** Resolves when every loaded prop is in (or fell back to primitives). */
  readonly ready: Promise<void>;
  dispose(): void;
}

const GREY = theme.color.mapBlocked.num;
const GREY_LIGHT = theme.color.mapWalk.num;
/** Placeholder heights (CTMR4's block-out replaces them): a solid block's core, a kiosk, the wall. */
const SOLID_H = 2.6;
const KIOSK_H = 1.4;
const WALL_H = 2;

/** An outline extruded upward from `y0` by `h` (three.js extrudes along +z; turned to +y). */
function prism(outline: readonly Vec2[], y0: number, h: number, color: number): THREE.Mesh {
  const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, -p.z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The zoo for one map (SPEC §6.5: one source of truth; no per-round part, #79). */
export function createZooModel(map: MapDef): ZooModel {
  const root = new THREE.Group();
  const blockers: THREE.Object3D[] = [];
  const blocks = new Map<string, THREE.Object3D>();
  const { across, center } = map;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(across + 120, across + 120),
    new THREE.MeshLambertMaterial({ color: GREY_LIGHT }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, -0.01, center.z);
  ground.receiveShadow = true;
  ground.name = 'zoo-ground';
  root.add(ground);
  for (const b of map.blocks) {
    const g = new THREE.Group();
    g.name = `block-${b.id}`;
    if (b.kind === 'solid') g.add(prism(b.outline, 0, b.floorHeight + SOLID_H, GREY));
    else {
      if (b.floorHeight > 0) g.add(prism(b.outline, 0, b.floorHeight, GREY_LIGHT));
      for (const k of b.kiosks) g.add(prism(k, b.floorHeight, KIOSK_H, GREY));
    }
    root.add(g);
    blocks.set(b.id, g);
    blockers.push(g);
  }
  const plaza = prism(
    circlePts(map.plaza.center, map.plaza.radius, 24),
    0,
    Math.max(0.02, map.plaza.height),
    GREY_LIGHT,
  );
  root.add(plaza);
  const fountain = prism(
    circlePts(map.plaza.center, map.plaza.fountainRadius, 12),
    map.plaza.height,
    1,
    GREY,
  );
  root.add(fountain);
  blockers.push(fountain);
  const w = map.wall.outline;
  for (let i = 0; i < w.length; i++) {
    const a = w[i]!;
    const b = w[(i + 1) % w.length]!;
    const seg = prism(slab(a, b, map.wall.thickness), 0, WALL_H, GREY);
    root.add(seg);
    blockers.push(seg);
  }
  return {
    root,
    blockers,
    blocks,
    update() {},
    ready: Promise.resolve(),
    dispose: () => disposeTree(root),
  };
}

function circlePts(c: Vec2, r: number, n: number): Vec2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
  });
}

/** A wall piece a→b as a quad `t` thick. */
function slab(a: Vec2, b: Vec2, t: number): Vec2[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (t / 2);
  const nz = (dx / l) * (t / 2);
  return [
    { x: a.x + nx, z: a.z + nz },
    { x: b.x + nx, z: b.z + nz },
    { x: b.x - nx, z: b.z - nz },
    { x: a.x - nx, z: a.z - nz },
  ];
}

/** The net over a caught monkey (§6.9, decision #66). */
export interface CatchNetModel {
  readonly root: THREE.Object3D;
  /** `t`: seconds since the THWOMP; `toward`: a world point the handle lies toward (the catcher). */
  update(at: THREE.Vector3, t: number, toward: THREE.Vector3): void;
  hide(): void;
  /** Art check: is this world point under the net? */
  contains(p: THREE.Vector3): boolean;
  dispose(): void;
}

export function createCatchNetModel(): CatchNetModel {
  const net = new CatchNet();
  return {
    root: net.root,
    update: (at, t, toward) => net.update(at, t, toward),
    hide: () => net.hide(),
    contains: (p) => net.contains(p),
    dispose: () => disposeTree(net.root),
  };
}

/** The overview map's look (§6.7): one style, TV (translucent) and phone (solid). */
export interface OverviewStyle {
  background: { tv: string; phone: string };
  /** Everything you can't walk through. */
  blocked: { tv: string; phone: string };
  /** Pale ground tint per biome (SPEC §6.7), drawn under everything. */
  biomeTint: { jungle: string; arctic: string; desert: string; savannah: string };
  water: string;
  ramp: string;
  ledge: string;
  slide: string;
  /** The arrow on each slide showing its direction. */
  slideArrow: string;
  /** Line widths in meters (scaled with the map). */
  ledgeWidthM: number;
  minLineWidthM: number;
  boundaryWidthM: number;
  /** Keeper dot radius: meters, with a pixel floor (CSS px). */
  dotRadiusM: number;
  dotMinPx: number;
  dotOutline: string;
  /** Monkey-face icon size relative to a keeper dot. */
  monkeyIconScale: number;
}

/** The overview's colors and widths (src/shared/render/overview.ts), until the art pass. */
export const OVERVIEW_STYLE: OverviewStyle = {
  background: { tv: 'rgba(235,235,230,0.55)', phone: 'rgba(250,246,236,0.92)' },
  blocked: { tv: 'rgba(90,90,90,0.75)', phone: '#8b8b8b' },
  // Placeholders from the existing zoo tokens until the brand kit's biome tokens (§9 step 5b).
  biomeTint: {
    jungle: theme.zoo.grass.hex,
    arctic: theme.zoo.sky.hex,
    desert: theme.zoo.roof.hex,
    savannah: theme.zoo.sand.hex,
  },
  water: theme.zoo.water.hex,
  ramp: theme.zoo.path.hex,
  ledge: theme.color.mapGate.hex,
  slide: theme.zoo.aviary.hex,
  slideArrow: theme.color.mapEdge.hex,
  ledgeWidthM: 0.35,
  minLineWidthM: 0.45,
  boundaryWidthM: 1.2,
  dotRadiusM: 1.1,
  dotMinPx: 4,
  dotOutline: '#fff',
  monkeyIconScale: 1.15,
};
