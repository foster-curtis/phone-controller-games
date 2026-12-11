// The art boundary (SPEC §5, §6.17, §12.8). Frozen at CTM0 (BUILD_PLAN §3): additive changes only;
// the art agent keeps every name and signature here and in src/assets/2d/index.ts (BUILD_PLAN §9).
// Game code builds and poses art only through this file. CTM0 implements it as adapters over the
// spike's rigs (`MonkeyRig`, `KeeperRig`, `CatchNet`) and `buildZoo`; the clips the spike lacks
// (`keySwipe`, `rattle`, `huh`, the door's `slam` and `opening`) map to the nearest existing pose
// as placeholders until the art pass (CTM17).
import * as THREE from 'three';
import type { MapDef, RoundLayout } from '../../content/maps/types';
import type { KeeperLook } from '../messages';
import { toZooMap } from '../sim/map';
import { CatchNet, KeeperRig, MonkeyRig, type KeeperPose, type MonkeyPose } from './characters';
import { flatMaterial } from './kit';
import { buildZoo, updateVine } from './zoo';

export type MonkeyClip =
  'idle' | 'run' | 'gateClimb' | 'vineSwing' | 'caught' | 'dance' | 'keySwipe';
export const MONKEY_CLIPS: readonly MonkeyClip[] = [
  'idle',
  'run',
  'gateClimb',
  'vineSwing',
  'caught',
  'dance',
  'keySwipe',
];

export type KeeperClip =
  'idle' | 'run' | 'dive' | 'getUp' | 'gloat' | 'cheer' | 'slump' | 'rattle' | 'huh';
export const KEEPER_CLIPS: readonly KeeperClip[] = [
  'idle',
  'run',
  'dive',
  'getUp',
  'gloat',
  'cheer',
  'slump',
  'rattle',
  'huh',
];

/** Per-clip inputs; each clip reads only the ones it needs. */
export interface ClipParams {
  /** run: ground speed, m/s. */
  speed?: number;
  /** run: stride phase, radians (advance by speed × dt × ~2.2). */
  stride?: number;
  /** gateClimb, vineSwing, dive, getUp: progress 0..1. */
  p?: number;
  /** vineSwing: world point the hands hold (the rope end). */
  hands?: THREE.Vector3;
  /** getUp: whether the keeper still holds the net (false for the catcher after the THWOMP). */
  net?: boolean;
}

export interface CharacterModel<C extends string> {
  readonly root: THREE.Object3D;
  /**
   * Poses the model. `t` is seconds since the clip started (looping clips use it as their clock).
   * Returns the root's lift above the ground for this pose (climb and swing arcs, lying down):
   * the caller sets `root.position.y` to it.
   */
  pose(clip: C, params: ClipParams, t: number): number;
  /** World point between the hands (vine ropes, the net's grip). */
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
    case 'gateClimb':
      return { kind: 'gate', p: q.p ?? 0 };
    case 'vineSwing':
      return q.hands
        ? { kind: 'vine', p: q.p ?? 0, hands: q.hands }
        : { kind: 'vine', p: q.p ?? 0 };
    case 'caught':
      return { kind: 'caught', t };
    case 'dance':
      return { kind: 'dance', t };
    case 'keySwipe':
      // Placeholder: the dance waves the keys about.
      return { kind: 'dance', t };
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
    case 'rattle':
      // Placeholder: running on the spot at the door.
      return { kind: 'run', speed: 2.5, stride: t * 9 };
    case 'huh':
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

/** The enclosure door (§6.2): shut, slammed by the monkey, swinging open at "GO!", open. */
export type DoorPose = 'open' | 'closed' | 'slam' | 'opening';

/** The monkey's grip on a vine this frame. */
export interface VineHold {
  /** Swing progress 0..1. */
  p: number;
  /** World point between the monkey's hands. */
  hands: THREE.Vector3;
  /** Monkey's position along the slot's a→b, 0..1 (defaults to p). */
  u?: number;
}

export interface VineModel {
  readonly slotId: string;
  /** Idle sway, or the rope the monkey holds following its hands. `t`: seconds, any clock. */
  pose(hold: VineHold | null, t: number): void;
}

export interface ZooModel {
  readonly root: THREE.Object3D;
  /** Meshes a camera ray may be blocked by (occlusion, catch cam). */
  readonly blockers: readonly THREE.Object3D[];
  /** This round's vines by slot id (always drawn in 3D; never on the overview map). */
  readonly vines: ReadonlyMap<string, VineModel>;
  /** Poses the enclosure door; `t` is seconds since that pose began. */
  setDoor(pose: DoorPose, t: number): void;
  readonly door: DoorPose;
  /** Resolves when every loaded prop is in (or fell back to primitives). */
  readonly ready: Promise<void>;
  dispose(): void;
}

/** The zoo for one map and one round's layout (§6.5: one source of truth per round). */
export function createZooModel(map: MapDef, layout: RoundLayout): ZooModel {
  const zoo = buildZoo(toZooMap(map), layout);
  const vines = new Map<string, VineModel>();
  for (const [id, rig] of zoo.vines) {
    vines.set(id, { slotId: id, pose: (hold, t) => updateVine(rig, t, hold) });
  }
  let door: DoorPose = 'open';
  return {
    root: zoo.root,
    blockers: zoo.blockers,
    vines,
    // Placeholder: the spike's door always stands open (no door mesh to move yet; CTM12 + art).
    setDoor(pose) {
      door = pose;
    },
    get door() {
      return door;
    },
    ready: zoo.ready.then(() => undefined),
    dispose: () => disposeTree(zoo.root),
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
  gateClosed: string;
  gateOpen: string;
  /** Line widths in meters (scaled with the map). */
  closedGateWidthM: number;
  openGatePostRadiusM: number;
  minLineWidthM: number;
  boundaryWidthM: number;
  /** Keeper dot radius: meters, with a pixel floor (CSS px). */
  dotRadiusM: number;
  dotMinPx: number;
  dotOutline: string;
  /** Monkey-face icon size relative to a keeper dot. */
  monkeyIconScale: number;
}

/** The spike's overview colors and widths (src/shared/render/overview.ts), until the art pass. */
export const OVERVIEW_STYLE: OverviewStyle = {
  background: { tv: 'rgba(235,235,230,0.55)', phone: 'rgba(250,246,236,0.92)' },
  blocked: { tv: 'rgba(90,90,90,0.75)', phone: '#8b8b8b' },
  gateClosed: '#d8402f',
  gateOpen: '#3fae4a',
  closedGateWidthM: 0.9,
  openGatePostRadiusM: 0.55,
  minLineWidthM: 0.45,
  boundaryWidthM: 1.2,
  dotRadiusM: 1.1,
  dotMinPx: 4,
  dotOutline: '#fff',
  monkeyIconScale: 1.15,
};
