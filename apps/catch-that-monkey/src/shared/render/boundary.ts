// The art boundary (SPEC §5, §6.17, §12.8). Frozen at CTMR0 (BUILD_PLAN §3): additive changes only;
// the art agent keeps every name and signature here and in src/assets/2d/index.ts (BUILD_PLAN §9).
// Game code builds and poses art only through this file. The character adapters sit over the
// rigs (`MonkeyRig`, `KeeperRig`, `CatchNet`), rev 7's clips included. `createZooModel(map)` draws
// `./blockout` (CTMR4), one mesh per block, dressed by `./models` where a block's silhouette has art.
import * as THREE from 'three';
import type { MapDef } from '../../content/maps/types';
import type { KeeperLook } from '../messages';
import { theme } from '../theme';
import { CatchNet, KeeperRig, MonkeyRig, type KeeperPose, type MonkeyPose } from './characters';
import { buildBlockout } from './blockout';
import { flatMaterial } from './kit';
import type { PlazaStyle } from './models/plaza';

export type MonkeyClip = 'idle' | 'run' | 'caught' | 'dance' | 'keySwipe' | 'slide' | 'hatShove';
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
      return { kind: 'keySwipe', t };
    case 'hatShove':
      return { kind: 'hatShove', t };
    case 'slide':
      return { kind: 'slide', p: q.p ?? 0 };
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
      return { kind: 'huh', t };
    case 'slide':
      return { kind: 'slide', p: q.p ?? 0 };
    case 'hatDown':
      return { kind: 'hatDown', t };
    case 'hatPop':
      return { kind: 'hatPop', p: q.p ?? 0 };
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

/**
 * The zoo for one map (SPEC §6.5: one source of truth; no per-round part, #79): the block-out
 * (`./blockout`, CTMR4) until the art pass dresses it (CTM17). One mesh per block in `blocks`.
 */
export function createZooModel(map: MapDef, plaza?: PlazaStyle): ZooModel {
  const zoo = buildBlockout(map, plaza);
  return {
    root: zoo.root,
    blockers: zoo.blockers,
    blocks: zoo.blocks,
    update: (t) => zoo.animals.update(t),
    ready: Promise.resolve(),
    dispose: () => zoo.dispose(),
  };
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
  /** The plaza's floor (CTMR4, additive). */
  plaza?: string;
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
  // The brand kit's biome and map-feature tokens (§9 step 5b; CTMR4).
  biomeTint: {
    jungle: theme.zoo.jungleGround.hex,
    arctic: theme.zoo.arcticGround.hex,
    desert: theme.zoo.desertGround.hex,
    savannah: theme.zoo.savannahGround.hex,
  },
  water: theme.zoo.pool.hex,
  plaza: theme.zoo.plaza.hex,
  ramp: theme.zoo.ramp.hex,
  ledge: theme.zoo.ledge.hex,
  slide: theme.zoo.slide.hex,
  slideArrow: theme.color.mapEdge.hex,
  ledgeWidthM: 0.35,
  minLineWidthM: 0.45,
  boundaryWidthM: 1.2,
  dotRadiusM: 1.1,
  dotMinPx: 4,
  dotOutline: '#fff',
  monkeyIconScale: 1.15,
};
