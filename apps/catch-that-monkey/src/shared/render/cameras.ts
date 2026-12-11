// Follow cameras (one per keeper on the TV, one behind the monkey on the phone) and the catch cam
// angle picker (SPEC §6.9: preset angles, raycast to the monkey, first unblocked, top-down fallback).
import { lerpAngle } from '@pcg/game-kit';
import * as THREE from 'three';

export interface FollowRig {
  back: number;
  height: number;
  lookAhead: number;
  /** Yaw catch-up rate (1/s) toward the character's facing. */
  turnRate: number;
}

export const TV_RIG: FollowRig = { back: 7.2, height: 6.2, lookAhead: 1.8, turnRate: 2.2 };
// Closer than the spike first had it: the monkey is 0.66 scale now (art pass 3).
export const PHONE_RIG: FollowRig = { back: 4.2, height: 3.2, lookAhead: 2.0, turnRate: 2.6 };

export class FollowCam {
  readonly camera: THREE.PerspectiveCamera;
  yaw: number;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private primed = false;

  constructor(
    private readonly rig: FollowRig,
    private readonly fixed: boolean,
    far: number,
    startYaw = 0,
  ) {
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.3, far);
    this.yaw = fixed ? Math.PI : startYaw;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // Keep at least ~68° horizontally in narrow views (two halves side by side are 8:9).
    const minH = THREE.MathUtils.degToRad(68);
    const vFromH = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(minH / 2) / aspect));
    this.camera.fov = Math.max(55, Math.min(80, vFromH));
    this.camera.updateProjectionMatrix();
  }

  /** Forward direction on the ground for camera-relative sticks. */
  forward(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  update(target: THREE.Vector3, facing: number, speed: number, dt: number): void {
    if (!this.fixed && speed > 0.6)
      this.yaw = lerpAngle(this.yaw, facing, 1 - Math.exp(-dt * this.rig.turnRate));
    const f = this.forward();
    const desiredPos = new THREE.Vector3(
      target.x - f.x * this.rig.back,
      target.y + this.rig.height,
      target.z - f.z * this.rig.back,
    );
    const desiredLook = new THREE.Vector3(
      target.x + f.x * this.rig.lookAhead,
      target.y + 0.8,
      target.z + f.z * this.rig.lookAhead,
    );
    const k = this.primed ? 1 - Math.exp(-dt * 10) : 1;
    this.primed = true;
    this.pos.lerp(desiredPos, k);
    this.look.lerp(desiredLook, k);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  snapTo(target: THREE.Vector3, facing: number): void {
    this.primed = false;
    if (!this.fixed) this.yaw = facing;
    this.update(target, facing, 0, 0);
  }
}

/** Camera-relative stick (x right, y up on screen) → world stick. */
export function stickToWorld(
  sx: number,
  sy: number,
  fwd: { x: number; z: number },
): { x: number; z: number } {
  // Right of a camera looking along f (y up) is (-f.z, f.x).
  return { x: fwd.x * sy - fwd.z * sx, z: fwd.z * sy + fwd.x * sx };
}

export interface Shot {
  position: THREE.Vector3;
  target: THREE.Vector3;
  label: string;
}

const raycaster = new THREE.Raycaster();

/**
 * Catch cam / victory dance angle (§6.9, §6.10): preset angles around the monkey, starting side-on
 * to the catcher (so both read: the monkey in the net and the keeper on the ground); the first
 * whose rays to the monkey hit nothing wins; else straight down.
 */
export function pickShot(
  monkey: THREE.Vector3,
  baseYaw: number,
  blockers: THREE.Object3D[],
  /** The catcher's gloat spot: framed with the monkey, side-on, at a similar depth. */
  also: THREE.Vector3 | null = null,
): Shot {
  const centre = also ? monkey.clone().lerp(also, 0.5) : monkey.clone();
  const span = also ? Math.hypot(also.x - monkey.x, also.z - monkey.z) : 0;
  // Aim a little high with the catcher in shot, so the "Caught!" title sits above both heads.
  const target = centre.add(new THREE.Vector3(0, also ? 1.35 : 0.55, 0));
  const subjects = also ? [monkey.clone().setY(0.6), also.clone().setY(1.2)] : [target];
  const offsets = [
    Math.PI / 2,
    -Math.PI / 2,
    Math.PI / 4,
    -Math.PI / 4,
    (3 * Math.PI) / 4,
    (-3 * Math.PI) / 4,
    0,
    Math.PI,
  ];
  const probes = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.45, 0),
    new THREE.Vector3(0, -0.35, 0),
  ];
  const near = Math.max(4.6, span * 1.15 + 2.6);
  for (const [dist, height] of [
    [near, 1.9],
    [near * 0.85, 3.2],
  ] as const) {
    for (const o of offsets) {
      const yaw = baseYaw + o;
      const pos = new THREE.Vector3(
        target.x + Math.sin(yaw) * dist,
        monkey.y + height,
        target.z + Math.cos(yaw) * dist,
      );
      const blocked = subjects
        .flatMap((s) => probes.map((off) => s.clone().add(off)))
        .some((aim) => {
          const dir = aim.clone().sub(pos);
          const len = dir.length();
          raycaster.set(pos, dir.normalize());
          raycaster.far = len - 0.8;
          return raycaster.intersectObjects(blockers, true).length > 0;
        });
      if (!blocked)
        return {
          position: pos,
          target,
          label: `angle ${Math.round(THREE.MathUtils.radToDeg(o))}°/${dist}m`,
        };
    }
  }
  return {
    position: monkey.clone().add(new THREE.Vector3(0.01, 8, 0.6)),
    target,
    label: 'top-down fallback',
  };
}
