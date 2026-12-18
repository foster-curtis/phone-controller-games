// Character rigs (SPEC §6.17): hierarchical low-poly rigs, parts on pivots, animated in code.
// The monkey is the star (big eyes, cheeky grin, long curled tail that reads from behind); one
// keeper design whose hat takes the player color by a material swap; a long-handled net with a
// see-through mesh bag.
import * as THREE from 'three';
import { Kit, PALETTE as P, flatMaterial, netMaterial, type Place } from './kit';

const TAU = Math.PI * 2;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function part(build: (k: Kit) => void, material: THREE.Material = flatMaterial): THREE.Mesh {
  const k = new Kit();
  build(k);
  const m = k.mesh(material);
  m.castShadow = true;
  return m;
}

function pivot(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  child?: THREE.Object3D,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (child) g.add(child);
  parent.add(g);
  return g;
}

// ─── Monkey ────────────────────────────────────────────────────────────────────────────────

export type MonkeyPose =
  | { kind: 'idle' }
  | { kind: 'run'; speed: number; stride: number }
  | { kind: 'gate'; p: number }
  | { kind: 'vine'; p: number; hands?: THREE.Vector3 }
  | { kind: 'caught'; t: number }
  | { kind: 'dance'; t: number }
  /** Intro (§6.2): snatches the keys off a keeper's belt and holds them up; `t` seconds, ~0.9 s. */
  | { kind: 'keySwipe'; t: number }
  /** Intro: springs up and yanks a keeper's hat down; `t` seconds, one shove ~0.6 s. */
  | { kind: 'hatShove'; t: number }
  /** On a slide (§6.5): sitting, arms up; `p` 0..1 from top to landing. */
  | { kind: 'slide'; p: number };

export class MonkeyRig {
  readonly root = new THREE.Group();
  private readonly hips: THREE.Group;
  private readonly head: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly tail: THREE.Group[] = [];
  private readonly keys: THREE.Mesh;
  /** World-space point between the hands (vine rope end). */
  readonly handsWorld = new THREE.Vector3();
  private readonly handR: THREE.Object3D;
  private readonly handL: THREE.Object3D;

  constructor() {
    // A little shorter than a keeper (~1.3 m with the tuft), so it fits under one net (§6.9).
    this.root.scale.setScalar(MONKEY_SCALE);
    this.hips = pivot(this.root, 0, 0.5, 0);
    this.hips.add(
      part((k) => {
        k.ball(0.32, P.fur, { y: 0.22, sx: 1, sy: 1.15, sz: 0.9 });
        k.ball(0.22, P.face, { y: 0.2, z: 0.17, sx: 1, sy: 1.2, sz: 0.6 });
      }),
    );
    this.head = pivot(
      this.hips,
      0,
      0.6,
      0,
      part((k) => {
        k.ball(0.37, P.fur, { y: 0.2 });
        // Hair tuft: three soft, rounded locks and a little curl on top (hair, not spikes).
        k.ball(0.085, P.furDark, { x: -0.07, y: 0.56, z: 0.02, sx: 0.75, sy: 1.25, rz: 0.45 });
        k.ball(0.095, P.furDark, { x: 0.0, y: 0.6, z: 0.0, sx: 0.8, sy: 1.35, rz: -0.05 });
        k.ball(0.08, P.furDark, { x: 0.08, y: 0.56, z: -0.01, sx: 0.75, sy: 1.2, rz: -0.5 });
        k.add(new THREE.TorusGeometry(0.06, 0.03, 4, 8, Math.PI * 1.3), P.furDark, {
          x: 0.03,
          y: 0.7,
          z: 0,
          rz: -0.6,
        });
        // Face mask and muzzle.
        k.ball(0.29, P.face, { y: 0.18, z: 0.2, sx: 1.12, sy: 0.88, sz: 0.55 });
        k.ball(0.19, P.face, { y: 0.03, z: 0.31, sx: 1.15, sy: 0.75, sz: 0.8 });
        // Big eyes with glints.
        for (const s of [-1, 1]) {
          k.ball(0.105, P.white, { x: s * 0.12, y: 0.24, z: 0.37, sz: 0.6 });
          k.ball(0.058, P.black, { x: s * 0.11, y: 0.235, z: 0.425 }, 0);
          k.ball(0.022, P.white, { x: s * 0.11 - 0.02, y: 0.265, z: 0.47 }, 0);
          // Ears.
          k.cyl(0.15, 0.15, 0.06, P.fur, { x: s * 0.36, y: 0.22, rz: Math.PI / 2 }, 8);
          k.cyl(0.095, 0.095, 0.065, P.face, { x: s * 0.38, y: 0.22, rz: Math.PI / 2 }, 8);
          k.ball(0.022, P.furDark, { x: s * 0.035, y: 0.1, z: 0.43 }, 0);
        }
        // Cheeky brows: one cocked up.
        k.box(0.15, 0.045, 0.05, P.furDark, { x: -0.12, y: 0.35, z: 0.38, rz: 0.35 });
        k.box(0.15, 0.045, 0.05, P.furDark, { x: 0.12, y: 0.37, z: 0.38, rz: 0.05 });
        // Lopsided grin with teeth.
        k.add(new THREE.TorusGeometry(0.11, 0.028, 4, 10, Math.PI), P.mouth, {
          x: 0.02,
          y: 0.0,
          z: 0.41,
          rz: Math.PI + 0.15,
        });
        k.box(0.12, 0.035, 0.03, P.white, { x: 0.02, y: -0.045, z: 0.44, rz: 0.15 });
      }),
    );
    const arm = () =>
      part((k) => {
        k.cyl(0.06, 0.07, 0.5, P.fur, { y: -0.5 }, 6);
        k.ball(0.1, P.face, { y: -0.53 }, 0);
      });
    this.armL = pivot(this.hips, 0.29, 0.4, 0, arm());
    this.armR = pivot(this.hips, -0.29, 0.4, 0, arm());
    this.handR = pivot(this.armR, 0, -0.55, 0);
    this.handL = pivot(this.armL, 0, -0.55, 0);
    const leg = () =>
      part((k) => {
        k.cyl(0.07, 0.08, 0.42, P.fur, { y: -0.42 }, 6);
        k.ball(0.11, P.face, { y: -0.45, z: 0.08, sz: 1.5, sy: 0.6 }, 0);
      });
    this.legL = pivot(this.hips, 0.14, 0.04, 0, leg());
    this.legR = pivot(this.hips, -0.14, 0.04, 0, leg());
    // Long tail: 7 links that curl up into a question mark (reads from behind on a phone).
    let parent: THREE.Object3D = this.hips;
    for (let i = 0; i < 7; i++) {
      const r = 0.075 - i * 0.006;
      const link = pivot(
        parent,
        0,
        i === 0 ? 0.1 : 0.19,
        i === 0 ? -0.27 : 0,
        part((k) => {
          k.cyl(r * 0.9, r, 0.2, i === 6 ? P.furDark : P.fur, {}, 5);
          if (i === 6) k.ball(0.07, P.furDark, { y: 0.2 }, 0);
        }),
      );
      this.tail.push(link);
      parent = link;
    }
    this.keys = part((k) => {
      k.add(new THREE.TorusGeometry(0.09, 0.022, 4, 10), P.gold);
      k.box(0.05, 0.22, 0.02, P.gold, { x: 0.05, y: -0.17, rz: 0.3 });
      k.box(0.05, 0.2, 0.02, P.gold, { x: -0.06, y: -0.16, rz: -0.4 });
      // Each key's teeth, at the foot of its shaft.
      k.box(0.07, 0.035, 0.02, P.gold, { x: 0.095, y: -0.155, rz: 0.3 });
      k.box(0.07, 0.035, 0.02, P.gold, { x: -0.105, y: -0.145, rz: -0.4 });
    });
    // Oversized on purpose: the prop has to read in a quarter of the TV.
    this.keys.scale.setScalar(1.7);
    this.keys.visible = false;
    this.handR.add(this.keys);
  }

  private rest(): void {
    this.root.rotation.set(0, this.root.rotation.y, 0);
    this.hips.position.set(0, 0.5, 0);
    this.hips.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.set(0, 0, 0.15);
    this.armR.rotation.set(0, 0, -0.15);
    this.legL.rotation.set(0, 0, 0);
    this.legR.rotation.set(0, 0, 0);
    this.keys.visible = false;
  }

  private tailPose(base: number, curl: number, wag: number, t: number): void {
    this.tail.forEach((link, i) => {
      link.rotation.x = i === 0 ? base : curl * (0.6 + i * 0.12);
      link.rotation.z = Math.sin(t * 3 - i * 0.6) * wag;
    });
  }

  /** Root height above the ground for this pose (climb and swing arcs). */
  pose(p: MonkeyPose, time: number): number {
    this.rest();
    let lift = 0;
    switch (p.kind) {
      case 'idle': {
        this.hips.position.y = 0.5 + Math.sin(time * 2.2) * 0.02;
        this.head.rotation.y = Math.sin(time * 0.7) * 0.4;
        this.head.rotation.z = Math.sin(time * 1.3) * 0.08;
        this.armR.rotation.x = -0.3 + Math.sin(time * 2) * 0.1;
        // Scratch the head now and then.
        const scratch = Math.max(0, Math.sin(time * 0.5)) ** 8;
        this.armL.rotation.x = -2.6 * scratch;
        this.armL.rotation.z = 0.15 + 0.5 * scratch;
        this.tailPose(-1.15, 0.42, 0.25, time);
        break;
      }
      case 'run': {
        const s = p.stride;
        const k = Math.min(1, p.speed / 5.5);
        this.hips.position.y = 0.5 + Math.abs(Math.sin(s)) * 0.12 * k;
        this.hips.rotation.x = 0.28 * k;
        this.head.rotation.x = -0.22 * k;
        this.legL.rotation.x = Math.sin(s) * 1.0 * k;
        this.legR.rotation.x = -Math.sin(s) * 1.0 * k;
        // Arms flung up and back: a cheeky scamper.
        this.armL.rotation.x = -Math.sin(s) * 1.2 * k - 0.4 * k;
        this.armR.rotation.x = Math.sin(s) * 1.2 * k - 0.4 * k;
        this.armL.rotation.z = 0.5 * k;
        this.armR.rotation.z = -0.5 * k;
        this.tailPose(-1.5 + 0.2 * k, 0.32 - 0.12 * k, 0.35, time * 2.5);
        break;
      }
      case 'gate': {
        // Scramble up (0–.4), roll over the top (.4–.6), drop and land (.6–1).
        const t = p.p;
        lift = GATE_TOP * Math.sin(Math.PI * t) ** 0.8;
        const up = seg(t, 0, 0.4);
        const over = seg(t, 0.35, 0.65);
        const land = seg(t, 0.85, 1);
        const claw = Math.sin(t * 28);
        this.armL.rotation.x = lerp(-2.8 + claw * 0.4, -0.4, over);
        this.armR.rotation.x = lerp(-2.8 - claw * 0.4, -0.4, over);
        this.legL.rotation.x = up < 1 ? -0.9 + claw * 0.6 : lerp(-1.2, 0, land);
        this.legR.rotation.x = up < 1 ? -0.9 - claw * 0.6 : lerp(-1.2, 0, land);
        this.hips.rotation.x = Math.sin(over * Math.PI) * 0.9;
        this.hips.position.y = 0.5 - land * (1 - land) * 0.6;
        this.tailPose(-0.6, 0.5, 0.6, time * 3);
        break;
      }
      case 'vine': {
        // Leap to grab (0–.15), swing (.15–.85), let go and land (.85–1).
        const t = p.p;
        const q = seg(t, 0.15, 0.85);
        if (t < 0.15) lift = VINE_GRAB * smooth(t / 0.15);
        else if (t < 0.85) lift = VINE_GRAB - VINE_DIP * Math.sin(Math.PI * q);
        else lift = VINE_GRAB * (1 - smooth((t - 0.85) / 0.15));
        const hold = t < 0.9 ? 1 : 0;
        const reach = hold * smooth(seg(t, 0, 0.12));
        // Hand over hand along the row of ropes (monkey bars): the leading arm reaches ahead.
        const alt = Math.sin(q * Math.PI * 3) * 0.35 * hold;
        this.armL.rotation.x = lerp(-0.3, -3.0, reach) + alt;
        this.armR.rotation.x = lerp(-0.3, -3.0, reach) - alt;
        this.armL.rotation.z = 0.1;
        this.armR.rotation.z = -0.1;
        const swing = Math.sin((q - 0.5) * Math.PI) * 0.7;
        this.hips.rotation.x = -swing * hold;
        this.legL.rotation.x = -0.6 - swing * 0.5;
        this.legR.rotation.x = -0.4 - swing * 0.5;
        this.tailPose(-2.2 + swing, 0.25, 0.4, time * 2);
        break;
      }
      case 'caught': {
        // Squashed down under the net: sitting, hunched, pushing up at the mesh and wriggling.
        const t = p.t;
        this.hips.position.y = 0.17;
        this.hips.rotation.x = 0.3;
        this.root.rotation.z = Math.sin(t * 17) * 0.06;
        this.hips.rotation.y = Math.sin(t * 9) * 0.3;
        this.armL.rotation.x = -2.0 + Math.sin(t * 14) * 0.25;
        this.armR.rotation.x = -2.0 - Math.sin(t * 14) * 0.25;
        this.armL.rotation.z = 0.15;
        this.armR.rotation.z = -0.15;
        this.legL.rotation.x = -1.9 + Math.sin(t * 16) * 0.35;
        this.legR.rotation.x = -1.9 - Math.sin(t * 16) * 0.35;
        this.head.rotation.y = Math.sin(t * 11) * 0.45;
        this.head.rotation.x = -0.25;
        this.tailPose(-2.2, 0.55, 0.5, t * 6);
        break;
      }
      case 'dance': {
        // Victory dance, waving the stolen keys.
        const t = p.t;
        lift = Math.abs(Math.sin(t * 6)) * 0.28;
        this.root.rotation.z = Math.sin(t * 6) * 0.12;
        this.hips.rotation.y = Math.sin(t * 3) * 0.5;
        this.armR.rotation.x = -2.9;
        this.armR.rotation.z = -0.3 + Math.sin(t * 9) * 0.5;
        this.armL.rotation.x = -0.8;
        this.armL.rotation.z = 1.4;
        this.legL.rotation.x = Math.sin(t * 6) * 0.7;
        this.legR.rotation.x = -Math.sin(t * 6) * 0.7;
        this.head.rotation.z = Math.sin(t * 6) * 0.25;
        this.keys.visible = true;
        this.tailPose(-1.2, 0.45, 0.7, t * 3);
        break;
      }
      case 'keySwipe': {
        // Sneak in low (0–.25), snatch (.25–.45), spin away holding the keys up (.45–.9).
        const t = p.t;
        const reach = smooth(seg(t, 0.08, 0.3));
        const snatch = smooth(seg(t, 0.36, 0.6));
        const jig = smooth(seg(t, 0.6, 0.8)) * Math.sin(t * 22);
        this.hips.position.y = 0.5 - 0.03 * reach * (1 - snatch);
        this.hips.rotation.x = lerp(0.5 * reach, -0.12, snatch);
        this.hips.rotation.y = lerp(0.35 * reach, -0.5, snatch);
        this.head.rotation.x = lerp(-0.35 * reach, 0, snatch);
        this.head.rotation.y = lerp(0, 0.4, snatch);
        this.head.rotation.z = 0.12 * snatch + jig * 0.08;
        this.armR.rotation.x = lerp(-1.75 * reach, -2.95, snatch);
        this.armR.rotation.z = lerp(-0.1, -0.85 + jig * 0.25, snatch);
        this.armL.rotation.x = lerp(0.6 * reach, -0.35, snatch);
        this.armL.rotation.z = lerp(0.3, 0.9, snatch);
        // Tiptoe: one foot back for the reach, then up on one leg.
        this.legL.rotation.x = lerp(-0.45 * reach, 0, snatch);
        this.legR.rotation.x = lerp(0.55 * reach, -0.75, snatch);
        this.keys.visible = t > 0.34;
        this.tailPose(-1.3, 0.4, 0.5, t * 4);
        break;
      }
      case 'hatShove': {
        // Crouch (0–.12), spring up with both hands high (.12–.32), yank down (.32–.42), land.
        const t = p.t % 0.8;
        const crouch = Math.sin(Math.PI * seg(t, 0, 0.16));
        const air = seg(t, 0.12, 0.6);
        const pull = smooth(seg(t, 0.32, 0.42));
        const done = smooth(seg(t, 0.55, 0.7));
        lift = HAT_SHOVE_JUMP * Math.sin(Math.PI * air);
        this.hips.position.y = 0.5 - 0.12 * crouch;
        this.hips.rotation.x = lerp(0.25 * crouch - 0.1, 0.3, pull) * (1 - done);
        const arms = lerp(lerp(-0.8 - 0.3 * crouch, -2.85, smooth(seg(t, 0.1, 0.24))), -1.35, pull);
        // Never hangs straight down: the big key ring would dip into the ground.
        this.armL.rotation.x = this.armR.rotation.x = lerp(arms, -0.8, done);
        this.armL.rotation.z = lerp(-0.1, 0.15, done);
        this.armR.rotation.z = lerp(0.1, -0.15, done);
        const tuck = Math.sin(Math.PI * air);
        this.legL.rotation.x = -0.5 * crouch + 0.9 * tuck;
        this.legR.rotation.x = -0.5 * crouch + 0.4 * tuck;
        this.head.rotation.x = lerp(-0.35 * tuck, 0.1, pull);
        this.keys.visible = true;
        this.tailPose(-0.9 - 0.5 * tuck, 0.3, 0.4, t * 5);
        break;
      }
      case 'slide': {
        // "Wheee": on its bottom, legs out, arms up, tail streaming; it hops up to land.
        const land = smooth(seg(p.p, 0.86, 1));
        const wob = Math.sin(time * 13) * (1 - land);
        this.hips.position.y = lerp(0.3, 0.5, land);
        this.hips.rotation.x = lerp(-0.3, 0.15, land);
        this.hips.rotation.z = wob * 0.05;
        this.legL.rotation.x = lerp(-1.3 + wob * 0.12, 0, land);
        this.legR.rotation.x = lerp(-1.3 - wob * 0.12, 0, land);
        this.legL.rotation.z = lerp(0.25, 0, land);
        this.legR.rotation.z = lerp(-0.25, 0, land);
        this.armL.rotation.x = lerp(-2.7 + wob * 0.2, -0.5, land);
        this.armR.rotation.x = lerp(-2.7 - wob * 0.2, -0.5, land);
        this.armL.rotation.z = 0.5;
        this.armR.rotation.z = -0.5;
        this.head.rotation.x = 0.15 * (1 - land);
        this.tailPose(-1.15, 0.12, 0.35, time * 4);
        break;
      }
    }
    this.root.updateMatrixWorld(true);
    // Between the hands (both hold the vine rope).
    this.handR.getWorldPosition(this.handsWorld);
    this.handsWorld.add(this.handL.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    this.handsWorld.y += 0.05;
    return lift;
  }
}

// Climb and swing arc heights (zoo.ts builds the scenery to clear them).
export const GATE_TOP = 2.35;
export const VINE_GRAB = 2.8;
export const VINE_DIP = 0.5;
/** How high the monkey jumps to reach a keeper's hat (its hands reach ~1.75 m). */
const HAT_SHOVE_JUMP = 0.85;

// ─── Keeper ────────────────────────────────────────────────────────────────────────────────
// Rounded, organic body (lathe torso, capsule limbs, ball joints) with elbows and knees, so poses
// bend like a person instead of a box. The net lives in the right hand in every animation (cheer
// slings it on the back) and its handle is short (~0.85 m). A ground clamp keeps every body part,
// the net included, above the floor.

export type KeeperPose =
  | { kind: 'idle' }
  | { kind: 'run'; speed: number; stride: number }
  | { kind: 'dive'; p: number }
  /** Getting up after a dive (a miss starts it at once; also the catcher after the THWOMP). */
  | { kind: 'getUp'; p: number; net?: boolean }
  | { kind: 'netted' }
  /** The catcher: standing, one foot on the net's handle, looking down and shaking the head. */
  | { kind: 'gloat'; t: number }
  | { kind: 'cheer'; t: number }
  | { kind: 'slump'; t: number }
  /** Head start (§6.2): the hat is down over the eyes, both hands tugging at it (loops). */
  | { kind: 'hatDown'; t: number }
  /** "GO!": the hat pops off the eyes, up in the air and back onto the head; `p` 0..1. */
  | { kind: 'hatPop'; p: number }
  /** Intro react: looks round, then a puzzled shrug. */
  | { kind: 'huh'; t: number }
  /** On a slide (§6.5): sitting back, boots out, net held high; `p` 0..1 from top to landing. */
  | { kind: 'slide'; p: number };

/** The two keeper looks (SPEC §6.0): same uniform and rig; build, face and hair differ. */
export type KeeperLook = 'man' | 'woman';

/** Hip joint height when standing. */
const HIP_Y = 0.91;
const NET_HANDLE = 0.84;
/** The net the keepers carry: hoop radius and bag depth. */
const HAND_NET_R = 0.34;
const HAND_NET_D = 0.5;
/** The net over a caught monkey: big enough to cover it. */
const NET_R = 0.52;
/** Bag depth (a deep, rounded monkey net). */
const NET_D = 1.18;

/** The net's bag: a rounded sock along +y from its hoop (radius NET_R) at y = 0. */
const BAG_PROFILE: [number, number][] = [
  [1, 0],
  [1.0, 0.25],
  [0.94, 0.5],
  [0.8, 0.72],
  [0.55, 0.9],
  [0.2, 1],
];

/** The bag's radius at height `y` above the hoop (0 above the top). */
function bagRadius(y: number): number {
  const v = y / NET_D;
  if (v < 0) return NET_R;
  for (let i = 1; i < BAG_PROFILE.length; i++) {
    const [r1, y1] = BAG_PROFILE[i]!;
    const [r0, y0] = BAG_PROFILE[i - 1]!;
    if (v <= y1) return NET_R * (r0 + ((r1 - r0) * (v - y0)) / (y1 - y0));
  }
  return 0;
}

function bagGeometry(): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    BAG_PROFILE.map(([r, y]) => new THREE.Vector2(r * NET_R, y * NET_D)),
    14,
  );
}

function capsule(k: Kit, r: number, len: number, color: number, at: Place = {}): void {
  // Joint at the origin, hanging down `len` (cap centers at 0 and -len).
  const g = new THREE.CapsuleGeometry(r, len, 2, 7);
  g.translate(0, -len / 2, 0);
  k.add(g, color, at);
}

function lathe(k: Kit, profile: [number, number][], color: number, at: Place = {}): void {
  k.add(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      9,
    ),
    color,
    at,
  );
}

interface Limb {
  root: THREE.Group;
  mid: THREE.Group;
  end: THREE.Group;
}

interface Contact {
  obj: THREE.Object3D;
  at: THREE.Vector3;
  r: number;
}

/** The short-handled net, grip at the origin, handle up +y, opening facing +z. */
function buildNet(): THREE.Group {
  const g = new THREE.Group();
  const handle = part((k) => {
    k.cyl(0.03, 0.03, NET_HANDLE, P.wood, { y: -0.14 }, 5);
    k.ball(0.04, P.woodDark, { y: -0.15 }, 0);
    k.add(new THREE.TorusGeometry(HAND_NET_R, 0.032, 4, 14), P.white, {
      y: NET_HANDLE - 0.14 + HAND_NET_R,
    });
  });
  // The carried net keeps the original, smaller size; the net over a caught monkey is bigger
  // (CatchNet) so the whole monkey fits under it (decision #66).
  const bagGeo = new THREE.CylinderGeometry(HAND_NET_R, 0.08, HAND_NET_D, 10, 1, true);
  bagGeo.rotateX(Math.PI / 2); // wide end at +z (the hoop), narrow tip at -z
  bagGeo.translate(0, NET_HANDLE - 0.14 + HAND_NET_R, -HAND_NET_D / 2);
  g.add(handle, new THREE.Mesh(bagGeo, netMaterial()));
  return g;
}

export class KeeperRig {
  readonly root = new THREE.Group();
  readonly hatMaterial: THREE.MeshLambertMaterial;
  private readonly body: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
  private readonly hat: THREE.Group;
  private readonly armL: Limb;
  private readonly armR: Limb;
  private readonly legL: Limb;
  private readonly legR: Limb;
  /** The net in the right hand (`grip` aims it relative to the hand). */
  private readonly grip: THREE.Group;
  /** The same net slung across the back (cheer). */
  private readonly netBack: THREE.Group;
  readonly net: THREE.Group;
  private readonly contacts: Contact[] = [];

  constructor(color: string, look: KeeperLook = 'man') {
    this.hatMaterial = new THREE.MeshLambertMaterial({ color, flatShading: true });
    this.body = pivot(this.root, 0, HIP_Y, 0);
    const w = look === 'woman';
    // The woman: a nipped-in waist, slightly narrower shoulders, fuller hips.
    const waist = w ? 0.9 : 1;
    const hips = w ? 1.06 : 1;
    const shoulders = w ? 0.93 : 1;

    // Hips and shorts, then the shirt: two lathes with a soft, pear-ish silhouette.
    this.torso = pivot(
      this.body,
      0,
      0,
      0,
      part((k) => {
        lathe(
          k,
          [
            [0.001, -0.11],
            [0.13 * hips, -0.1],
            [0.19 * hips, -0.03],
            [0.205 * hips, 0.07],
            [0.205 * (w ? 0.96 : 1), 0.15],
          ],
          P.trousers,
          { sz: 0.74 },
        );
        lathe(
          k,
          [
            [0.205 * (w ? 0.96 : 1), 0.13],
            [0.218 * waist, 0.24],
            [0.235 * (w ? 0.95 : 1), 0.37],
            [0.238 * shoulders, 0.46],
            [0.215 * shoulders, 0.56],
            [0.15, 0.625],
            [0.07, 0.66],
            [0.001, 0.665],
          ],
          P.shirt,
          { sz: 0.74 },
        );
        // Belt and buckle, badge, pocket, collar.
        k.add(new THREE.TorusGeometry(0.207 * (w ? 0.96 : 1), 0.03, 4, 14), P.boot, {
          y: 0.135,
          rx: Math.PI / 2,
          sy: 0.74,
        });
        k.box(0.07, 0.06, 0.03, P.gold, { y: 0.105, z: 0.152 });
        k.box(0.07, 0.08, 0.02, P.gold, { x: 0.1, y: 0.42, z: 0.172 });
        k.box(0.12, 0.1, 0.02, P.shirtDark, { x: -0.1, y: 0.38, z: 0.17 });
        k.add(new THREE.TorusGeometry(0.085, 0.03, 4, 10), P.shirtDark, {
          y: 0.63,
          rx: Math.PI / 2,
          sy: 0.85,
        });
        // Rounded shoulders.
        for (const s of [-1, 1])
          k.ball(0.095 * shoulders, P.shirt, { x: s * 0.215 * shoulders, y: 0.545, sy: 0.85 });
      }),
    );

    this.head = pivot(
      this.torso,
      0,
      0.64,
      0,
      part((k) => {
        k.cyl(0.065, 0.07, 0.1, P.skin, { y: -0.02 }, 6);
        k.ball(0.2, P.skin, { y: 0.24, sy: 1.06, sz: 0.96 });
        k.ball(0.05, P.skin, { y: 0.2, z: 0.2 }, 0);
        for (const s of [-1, 1]) {
          k.ball(0.034, P.black, { x: s * 0.075, y: 0.27, z: 0.175 }, 0);
          k.ball(0.012, P.white, { x: s * 0.075 - 0.01, y: 0.285, z: 0.2 }, 0);
          k.ball(0.055, P.skin, { x: s * 0.2, y: 0.23, sx: 0.6 }, 0);
          k.ball(0.04, 0xf0a48a, { x: s * 0.12, y: 0.19, z: 0.155, sz: 0.4 }, 0);
        }
        k.add(new THREE.TorusGeometry(0.06, 0.016, 3, 8, Math.PI), w ? P.lips : P.mouth, {
          y: 0.15,
          z: 0.18,
          rz: Math.PI,
        });
        if (w) {
          // Lashes, and hair: side locks under the hat and a ponytail out the back.
          for (const s of [-1, 1])
            k.box(0.07, 0.018, 0.02, P.black, { x: s * 0.08, y: 0.305, z: 0.18, rz: -s * 0.25 });
          for (const s of [-1, 1])
            k.ball(0.09, P.hair, { x: s * 0.16, y: 0.29, z: -0.02, sx: 0.5, sy: 1.1 });
          k.ball(0.17, P.hair, { y: 0.3, z: -0.07, sz: 0.85 });
          k.ball(0.075, P.hair, { y: 0.26, z: -0.21 }, 0);
          k.ball(0.07, P.hair, { y: 0.16, z: -0.25, sx: 0.85, sy: 1.25 });
          k.ball(0.055, P.hair, { y: 0.05, z: -0.26, sx: 0.8, sy: 1.2 });
        } else {
          // Short hair showing under the hat, and sideburns.
          k.ball(0.18, P.hair, { y: 0.3, z: -0.05, sz: 0.9, sy: 0.85 });
          for (const s of [-1, 1])
            k.box(0.03, 0.07, 0.05, P.hair, { x: s * 0.19, y: 0.26, z: 0.03 });
        }
      }),
    );
    // Player color: the safari hat (material swap; SPEC §6.0, decision #60).
    // The hat moves on its own (pulled over the eyes, popped off), its band with it.
    this.hat = pivot(
      this.head,
      0,
      0,
      0,
      part((k) => {
        k.cyl(0.34, 0.35, 0.035, 0xffffff, { y: 0.36 }, 12);
        k.cyl(0.17, 0.21, 0.2, 0xffffff, { y: 0.37 }, 10);
        k.ball(0.17, 0xffffff, { y: 0.56, sy: 0.35 });
      }, this.hatMaterial),
    );
    this.hat.add(part((k) => k.cyl(0.212, 0.212, 0.05, P.boot, { y: 0.375 }, 10)));

    const arm = (side: 1 | -1): Limb => {
      const root = pivot(this.torso, side * 0.27, 0.53, 0);
      root.add(part((k) => capsule(k, 0.068, 0.25, P.shirt)));
      const mid = pivot(root, 0, -0.27, 0);
      // Forearm and hand in one mesh (the wrist never bends; saves a draw call per arm).
      mid.add(
        part((k) => {
          capsule(k, 0.056, 0.22, P.skin);
          k.add(new THREE.TorusGeometry(0.06, 0.018, 3, 8), P.shirtDark, {
            y: 0.02,
            rx: Math.PI / 2,
          });
          k.ball(0.072, P.skin, { y: -0.29, sx: 0.85, sz: 1.1 });
        }),
      );
      const end = pivot(mid, 0, -0.26, 0);
      return { root, mid, end };
    };
    this.armL = arm(1);
    this.armR = arm(-1);

    const leg = (side: 1 | -1): Limb => {
      const root = pivot(this.body, side * 0.105, -0.02, 0);
      root.add(part((k) => capsule(k, 0.088, 0.33, P.trousers)));
      const mid = pivot(root, 0, -0.41, 0);
      mid.add(part((k) => capsule(k, 0.075, 0.31, P.trousers)));
      const end = pivot(mid, 0, -0.4, 0);
      end.add(
        part((k) => {
          k.ball(0.1, P.boot, { y: -0.02, z: 0.05, sx: 0.95, sy: 0.72, sz: 1.5 });
          k.cyl(0.085, 0.08, 0.1, P.boot, { y: -0.04 }, 7);
        }),
      );
      return { root, mid, end };
    };
    this.legL = leg(1);
    this.legR = leg(-1);

    // The net: in the right hand, plus a copy slung on the back for the cheer.
    this.grip = pivot(this.armR.end, 0, -0.03, 0.02);
    this.net = buildNet();
    this.grip.add(this.net);
    this.netBack = buildNet();
    // Slung diagonally across the back: grip at the right hip, hoop behind the left shoulder.
    this.netBack.position.set(-0.2, 0.0, -0.2);
    this.netBack.rotation.set(-0.25, 0, -0.75);
    this.torso.add(this.netBack);

    // Contact points for the ground clamp (local offsets and radii).
    const c = (obj: THREE.Object3D, x: number, y: number, z: number, r: number) =>
      this.contacts.push({ obj, at: new THREE.Vector3(x, y, z), r });
    for (const [y, z] of [
      [0.0, 0.15],
      [0.25, 0.165],
      [0.42, 0.175],
      [0.55, 0.14],
      [0.42, -0.175],
      [0.0, -0.15],
    ] as const)
      c(this.torso, 0, y, z, 0.0);
    for (const s of [-1, 1]) c(this.torso, s * 0.215, 0.545, 0, 0.09);
    c(this.head, 0, 0.24, 0, 0.21);
    for (const [x, z] of [
      [0.34, 0],
      [-0.34, 0],
      [0, 0.34],
      [0, -0.34],
    ] as const)
      c(this.head, x, 0.36, z, 0.02);
    for (const l of [this.armL, this.armR]) {
      c(l.mid, 0, 0, 0, 0.06);
      c(l.end, 0, -0.03, 0, 0.075);
    }
    for (const l of [this.legL, this.legR]) {
      c(l.mid, 0, 0, 0, 0.085);
      c(l.end, 0, -0.035, 0.19, 0.06);
      c(l.end, 0, -0.035, -0.08, 0.06);
    }
    const hoopY = NET_HANDLE - 0.14 + HAND_NET_R;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      c(this.net, Math.cos(a) * HAND_NET_R, hoopY + Math.sin(a) * HAND_NET_R, 0, 0.03);
    }
    c(this.net, 0, hoopY, -HAND_NET_D * 0.95, 0.08); // the bag's tip
    c(this.net, 0, hoopY - HAND_NET_R * 0.8, -HAND_NET_D * 0.5, 0.03); // the bag's belly
  }

  /** Shoulder swing `fwd` (negative raises forward), `out` (away from the body), elbow bend. */
  private arm(l: Limb, side: 1 | -1, fwd: number, out: number, elbow: number, twist = 0): void {
    // XZY: the twist turns the arm about its own length first, so it aims the elbow's bend.
    l.root.rotation.set(fwd, twist * side, out * side, 'XZY');
    l.mid.rotation.set(-elbow, 0, 0);
    l.end.rotation.set(0, 0, 0);
  }

  /** Hip swing `fwd` (negative swings the leg forward), knee bend, foot angle. */
  /** Hip swing `fwd` (negative swings the leg forward), knee bend; `flat` keeps the sole level. */
  private leg(l: Limb, fwd: number, knee: number, foot = 0, flat = 1): void {
    l.root.rotation.set(fwd, 0, 0);
    l.mid.rotation.set(knee, 0, 0);
    l.end.rotation.set(foot - (fwd + knee + this.body.rotation.x) * flat, 0, 0);
  }

  private rest(): void {
    this.root.rotation.set(0, this.root.rotation.y, 0);
    this.body.position.set(0, HIP_Y, 0);
    this.body.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.torso.position.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.arm(this.armL, 1, 0.05, 0.1, 0.25);
    this.arm(this.armR, -1, -0.25, 0.12, 0.9);
    this.leg(this.legL, 0, 0);
    this.leg(this.legR, 0, 0);
    // Net held up and a little out from the body.
    this.grip.rotation.set(1.15, 0, 0.35);
    this.net.visible = true;
    this.netBack.visible = false;
    this.hat.position.set(0, 0, 0);
    this.hat.rotation.set(0, 0, 0);
    this.hat.scale.setScalar(1);
  }

  /** The hat pulled down over the eyes by `d` (0..1); a little wider, so it clears the head. */
  private hatOver(d: number): void {
    this.hat.position.y = -0.135 * d;
    this.hat.scale.set(1 + 0.24 * d, 1, 1 + 0.24 * d);
  }

  private readonly tmp = new THREE.Vector3();

  /** Lowest point of the body and net (bottom of each contact sphere), in root space. */
  private lowest(): number {
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    let m = Infinity;
    for (const c of this.contacts) {
      let vis = c.obj.visible;
      for (let p = c.obj.parent; p && vis; p = p.parent) vis = p.visible;
      if (!vis) continue;
      this.tmp.copy(c.at).applyMatrix4(c.obj.matrixWorld).applyMatrix4(inv);
      m = Math.min(m, this.tmp.y - c.r);
    }
    return m;
  }

  /**
   * Pose the rig and return the root's height above the ground. `snap` grounds the lowest point
   * exactly (lying and getting up); otherwise the clamp only lifts, so nothing sinks into the floor.
   */
  private finish(lift: number, snap: boolean): number {
    const low = this.lowest();
    return snap ? -low : Math.max(lift, -low);
  }

  pose(p: KeeperPose, time: number): number {
    this.rest();
    let lift = 0;
    let snap = false;
    const { armL, armR, legL, legR } = this;
    switch (p.kind) {
      case 'idle': {
        this.body.position.y = HIP_Y + Math.sin(time * 2) * 0.01;
        this.torso.rotation.x = Math.sin(time * 2) * 0.015;
        this.head.rotation.y = Math.sin(time * 0.6) * 0.3;
        this.arm(armL, 1, 0.05 + Math.sin(time * 2) * 0.03, 0.1, 0.25);
        this.leg(legL, 0, 0.04);
        this.leg(legR, 0, 0.04);
        break;
      }
      case 'run': {
        const s = p.stride;
        const k = Math.min(1, p.speed / 5.5);
        this.body.position.y = HIP_Y - 0.05 * k + Math.abs(Math.cos(s)) * 0.07 * k;
        this.body.rotation.x = 0.16 * k;
        this.torso.rotation.y = Math.sin(s) * 0.12 * k;
        this.head.rotation.y = -Math.sin(s) * 0.1 * k;
        this.head.rotation.x = -0.1 * k;
        // Legs: the swinging leg folds at the knee; the planted leg stays nearly straight.
        const kneeL = k * (0.15 + 1.25 * Math.max(0, Math.cos(s)));
        const kneeR = k * (0.15 + 1.25 * Math.max(0, -Math.cos(s)));
        this.leg(legL, -Math.sin(s) * 0.85 * k, kneeL);
        this.leg(legR, Math.sin(s) * 0.85 * k, kneeR);
        // Left arm pumps opposite the left leg, elbow bent like a runner.
        this.arm(armL, 1, Math.sin(s) * 0.75 * k, 0.12, 1.25);
        // Right arm carries the net forward and up, bobbing with the stride.
        this.arm(armR, -1, -0.55 + Math.sin(s) * 0.12 * k, 0.15, 1.0);
        this.grip.rotation.set(2.45, 0, 0.3);
        break;
      }
      case 'dive': {
        // Crouch (0–.15): knees bend, arms swing back. Leap (.15–.6): spring forward off both legs,
        // arms and net thrust out ahead, body stretching out flat in the air. Fall (.6–.85): drop
        // onto the belly, net slapping the ground ahead. Settle (.85–1).
        const t = p.p;
        const crouch =
          Math.sin((Math.PI / 2) * smooth(seg(t, 0, 0.15))) * (1 - smooth(seg(t, 0.15, 0.3)));
        const reach = smooth(seg(t, 0.12, 0.4));
        const stretch = smooth(seg(t, 0.15, 0.5));
        const fall = smooth(seg(t, 0.55, 0.85));
        lift = 0.6 * Math.sin(Math.PI * seg(t, 0.17, 0.78));
        const pitch = lerp(0.4 * crouch, 1.2, stretch) + 0.24 * fall;
        this.body.rotation.x = pitch;
        this.body.position.y = HIP_Y - 0.24 * crouch - 0.7 * fall;
        // Arms: back for the crouch, then thrust forward (a little above horizontal) holding the net
        // straight out ahead as an extension of the arms.
        const world = lerp(0.7 * crouch, -1.8, reach) + 0.2 * fall;
        const elbow = lerp(0.35, 0.05, reach);
        this.arm(armR, -1, world - pitch, 0.08, elbow);
        this.arm(armL, 1, world - pitch, 0.04, elbow);
        this.grip.rotation.set(lerp(1.5, 3.05, reach), 0, lerp(0.3, 0, reach));
        this.head.rotation.x = -0.15 * crouch - 0.6 * stretch;
        // Legs: deep crouch, push off straight behind the body (one knee kicks up), feet trailing.
        const push = smooth(seg(t, 0.15, 0.35));
        this.leg(
          legL,
          lerp(-1.0 * crouch, 0.1, push),
          lerp(1.6 * crouch, 0.25, push) + 0.45 * fall,
          0,
          1 - push,
        );
        this.leg(
          legR,
          lerp(-1.0 * crouch, 0.05, push),
          lerp(1.6 * crouch, 0.7, push) + 0.2 * fall,
          0,
          1 - push,
        );
        snap = t > 0.8;
        break;
      }
      case 'getUp': {
        // From belly-down straight into getting up: hands and knees, one knee up, standing.
        // Keyframes, grounded throughout.
        const keys = [
          // g, pitch, armWorld, elbow, grip, hipL(world), kneeL, hipR(world), kneeR, head
          [0.0, 1.45, -1.58, 0.15, 3.05, 1.55, 0.35, 1.55, 0.6, -0.6],
          // Hands and knees: palms and kneecaps on the ground, shins tucked up behind.
          [0.33, 1.35, -0.25, 0.05, 1.55, 0.0, 2.0, 0.0, 2.0, -0.35],
          [0.68, 0.3, 0.2, 0.3, 1.25, -1.45, 1.5, 0.0, 1.6, -0.1],
          [1.0, 0.0, -0.25, 0.9, 1.15, 0.0, 0.0, 0.0, 0.0, 0.0],
        ] as const;
        const g = p.p;
        let i = 0;
        while (i < keys.length - 2 && g > keys[i + 1]![0]) i++;
        const a = keys[i]!;
        const b = keys[i + 1]!;
        const f = smooth(seg(g, a[0], b[0]));
        const v = (n: number) => lerp(a[n]!, b[n]!, f);
        const pitch = v(1);
        this.body.rotation.x = pitch;
        this.body.position.y = 0.2;
        this.head.rotation.x = v(9);
        // A quick head shake as they come up (dazed for a moment).
        this.head.rotation.z = Math.sin(g * 30) * 0.15 * (1 - smooth(seg(g, 0, 0.5)));
        this.arm(armR, -1, v(2) - pitch, 0.12, v(3));
        this.arm(
          armL,
          1,
          (g < 0.5 ? v(2) : lerp(v(2), 0.05, f)) - pitch,
          0.12,
          g < 0.5 ? v(3) : 0.25,
        );
        this.grip.rotation.set(v(4), 0, lerp(0, 0.35, smooth(seg(g, 0.6, 1))));
        this.leg(legL, v(5) - pitch, v(6), 0, g > 0.5 ? 1 : 0);
        this.leg(legR, v(7) - pitch, v(8), 0, g > 0.85 ? 1 : 0);
        if (p.net === false) this.net.visible = false;
        snap = true;
        break;
      }
      case 'gloat': {
        // The catcher: left foot planted on the net's handle, hands on hips, looking down at the
        // monkey and slowly shaking the head ("tsk tsk").
        this.body.position.y = HIP_Y;
        this.torso.rotation.x = 0.12;
        this.head.rotation.x = 0.42;
        this.head.rotation.y = Math.sin(p.t * 7) * 0.32;
        this.arm(armL, 1, 0.2, 0.62, 1.95, -1.5);
        this.arm(armR, -1, 0.2, 0.62, 1.95, -1.5);
        this.leg(legL, -0.5, 0.18);
        this.leg(legR, 0.02, 0.02);
        this.net.visible = false;
        snap = true;
        break;
      }
      case 'netted': {
        // The catcher: belly-down, both hands on the handle (the CatchNet draws the net).
        const pitch = 1.4;
        this.body.rotation.x = pitch;
        this.body.position.y = 0.2;
        this.head.rotation.x = -0.5;
        this.arm(armR, -1, -1.6 - pitch, 0.1, 0.15);
        this.arm(armL, 1, -1.6 - pitch, -0.05, 0.15);
        this.leg(legL, 0.15, 0.6, 0, 0);
        this.leg(legR, 0.15, 0.9, 0, 0);
        this.net.visible = false;
        snap = true;
        break;
      }
      case 'cheer': {
        // Jump for joy, both fists pumping overhead; the net is slung on the back.
        const hop = Math.abs(Math.sin(p.t * 7));
        lift = hop * 0.22;
        const pump = Math.sin(p.t * 14) * 0.25;
        this.arm(armL, 1, -2.75 + pump, 0.45, 0.5 - pump);
        this.arm(armR, -1, -2.75 - pump, 0.45, 0.5 + pump);
        this.leg(legL, -0.25 * hop, 0.5 * hop);
        this.leg(legR, -0.1 * hop, 0.3 * hop);
        this.head.rotation.x = -0.25;
        this.net.visible = false;
        this.netBack.visible = true;
        break;
      }
      case 'slump': {
        // Time up: shoulders drop, head hangs, the net droops toward the ground.
        this.body.position.y = HIP_Y - 0.04 + Math.sin(p.t * 1.5) * 0.008;
        this.torso.rotation.x = 0.32;
        this.head.rotation.x = 0.5;
        this.arm(armL, 1, -0.2, 0.05, 0.1);
        this.arm(armR, -1, -0.25, 0.08, 0.2);
        this.grip.rotation.set(2.1, 0, 0.1);
        this.leg(legL, -0.08, 0.16);
        this.leg(legR, -0.08, 0.16);
        break;
      }
      case 'hatDown': {
        // Blind: both hands on the brim, heaving up at it in bursts, knees wobbling. The hat gives a
        // little each time and snaps back.
        const t = p.t;
        const heave = Math.max(0, Math.sin(t * 4.2)) ** 2;
        const jerk = Math.sin(t * 31) * 0.03 * heave;
        this.hatOver(1 - 0.14 * heave);
        this.hat.rotation.z = Math.sin(t * 2.1) * 0.1 + jerk;
        this.body.position.y = HIP_Y - 0.05 + 0.04 * heave;
        this.torso.rotation.x = -0.1 * heave + 0.05;
        this.torso.rotation.z = Math.sin(t * 2.1) * 0.07;
        this.head.rotation.x = -0.12 * heave;
        this.arm(armL, 1, -2.52 - 0.06 * heave, 1.08 - 0.12 * heave, 1.79 - 0.2 * heave, -1.16);
        this.arm(armR, -1, -2.52 - 0.06 * heave, 1.08 - 0.12 * heave, 1.79 - 0.2 * heave, -1.16);
        const step = Math.sin(t * 2.1) * 0.12;
        this.leg(legL, -0.16 + step, 0.3);
        this.leg(legR, -0.16 - step, 0.3);
        this.net.visible = false;
        this.netBack.visible = true;
        break;
      }
      case 'hatPop': {
        // The last heave (0–.2), POP: the hat flies up, tumbling (.2–.75), and lands (.75–1).
        const t = p.p;
        const free = seg(t, 0.2, 0.75);
        const out = smooth(seg(t, 0.2, 0.34));
        const down = smooth(seg(t, 0.72, 1));
        if (free <= 0) this.hatOver(1 - 0.2 * smooth(seg(t, 0, 0.2)));
        else {
          this.hat.position.y = 0.62 * Math.sin(Math.PI * free) - 0.14 * (1 - out);
          this.hat.rotation.x = -TAU * smooth(free);
        }
        const squash = Math.sin(Math.PI * seg(t, 0.75, 1)) * 0.12;
        if (free >= 1) this.hat.scale.set(1 + squash, 1 - squash, 1 + squash);
        lift = 0.14 * Math.sin(Math.PI * seg(t, 0.2, 0.6));
        this.torso.rotation.x = -0.12 * out * (1 - down);
        this.head.rotation.x = -0.22 * out * (1 - down);
        const a = (from: number, up: number, rest: number) => lerp(lerp(from, up, out), rest, down);
        this.arm(
          armL,
          1,
          a(-2.52, -2.6, 0.05),
          a(1.08, 0.75, 0.1),
          a(1.79, 0.35, 0.25),
          a(-1.16, -0.6, 0),
        );
        this.arm(
          armR,
          -1,
          a(-2.52, -2.6, -0.25),
          a(1.08, 0.75, 0.12),
          a(1.79, 0.35, 0.9),
          a(-1.16, -0.6, 0),
        );
        this.leg(legL, -0.12 * (1 - down), 0.24 * (1 - down));
        this.leg(legR, 0.08 * (1 - down), 0.2 * (1 - down));
        this.net.visible = t > 0.85;
        this.netBack.visible = !this.net.visible;
        break;
      }
      case 'huh': {
        // Pats the empty pocket, looks one way, the other, then shrugs with both palms up.
        const t = p.t;
        const shrug = smooth(seg(t, 0.45, 0.7));
        this.head.rotation.y = Math.sin(t * 7) * 0.6 * (1 - shrug);
        this.head.rotation.z = 0.28 * shrug;
        this.head.rotation.x = 0.2 * (1 - shrug);
        this.torso.rotation.x = 0.1 * (1 - shrug);
        this.torso.position.y = 0.015 * shrug;
        this.arm(
          armL,
          1,
          lerp(0.15, -0.2, shrug),
          lerp(0.2, 0.75, shrug),
          lerp(0.9, 1.5, shrug),
          0.9 * shrug,
        );
        this.arm(
          armR,
          -1,
          lerp(0.15, -0.2, shrug),
          lerp(0.2, 0.75, shrug),
          lerp(1.1, 1.5, shrug),
          0.9 * shrug,
        );
        this.leg(legL, -0.04, 0.08);
        this.leg(legR, 0.04, 0.04);
        this.net.visible = false;
        this.netBack.visible = true;
        break;
      }
      case 'slide': {
        // Leaning back on the seat of the trousers, boots up front, then stepping off at the bottom.
        const land = smooth(seg(p.p, 0.86, 1));
        const wob = Math.sin(time * 12) * (1 - land);
        const pitch = lerp(-0.42, 0, land);
        this.body.rotation.x = pitch;
        this.body.rotation.z = wob * 0.05;
        this.body.position.y = lerp(0.2, HIP_Y, land);
        this.head.rotation.x = 0.3 * (1 - land);
        this.arm(
          armL,
          1,
          lerp(-2.6 + wob * 0.2, 0.05, land),
          lerp(0.55, 0.1, land),
          lerp(0.35, 0.25, land),
        );
        this.arm(
          armR,
          -1,
          lerp(-2.5 - wob * 0.15, -0.25, land),
          lerp(0.35, 0.12, land),
          lerp(0.3, 0.9, land),
        );
        this.grip.rotation.set(lerp(2.9, 1.15, land), 0, lerp(0.1, 0.35, land));
        this.leg(
          legL,
          lerp(-1.5 - pitch + wob * 0.06, 0, land),
          lerp(0.35, 0, land),
          lerp(-0.5, 0, land),
          land,
        );
        this.leg(
          legR,
          lerp(-1.42 - pitch - wob * 0.06, 0, land),
          lerp(0.22, 0, land),
          lerp(-0.4, 0, land),
          land,
        );
        snap = true;
        break;
      }
    }
    return this.finish(lift, snap);
  }

  /** World position of the keeper's grip (catch-net handle end). */
  handsWorld(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.armR.end.localToWorld(out.set(0, -0.03, 0));
  }
}

/**
 * Where the catcher stands for the gloat: facing the net, left foot on the handle (which lies on
 * the ground from the hoop's rim straight out toward the catcher). `dir` points from the net
 * centre toward the catcher (unit, xz).
 */
export function gloatSpot(net: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): number {
  // Left foot lands ~0.5 m along the handle; it sits 0.32 m ahead of and 0.105 m left of the root.
  const along = CATCH_R + 0.5 + 0.32;
  const yaw = Math.atan2(-dir.x, -dir.z); // face the net
  out.set(net.x + dir.x * along, 0, net.z + dir.z * along);
  // Shift right so the left foot is on the handle line (left of facing = +x in local space).
  out.x -= Math.cos(yaw) * 0.105;
  out.z += Math.sin(yaw) * 0.105;
  return yaw;
}

/** Catch sequence timing after the THWOMP (s): the catcher gets up, then gloats. */
export const CATCH_GETUP_S = 0.8;

// ─── The net over a caught monkey ──────────────────────────────────────────────────────────

/** Big enough to cover the caught monkey entirely, head, hands and tail (§6.9). */
export const CATCH_R = NET_R;
export const MONKEY_SCALE = 0.66;

export class CatchNet {
  readonly root = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly handle: THREE.Mesh;

  constructor() {
    const hoop = part((k) =>
      k.add(new THREE.TorusGeometry(CATCH_R, 0.035, 4, 16), P.white, {
        rx: Math.PI / 2,
        y: 0.05,
      }),
    );
    // The same bag as the keepers' nets, upside down over the monkey.
    this.dome = new THREE.Mesh(bagGeometry(), netMaterial());
    const hGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
    hGeo.translate(0, 0.5, 0);
    hGeo.rotateX(Math.PI / 2); // along +z, length 1
    this.handle = new THREE.Mesh(
      hGeo,
      new THREE.MeshLambertMaterial({ color: P.wood, flatShading: true }),
    );
    this.root.add(hoop, this.dome, this.handle);
    this.root.visible = false;
  }

  /**
   * `t` seconds since the THWOMP. The handle lies on the ground from the rim straight toward the
   * catcher (`toward`, a world point), the catcher having let go of it.
   */
  update(at: THREE.Vector3, t: number, toward: THREE.Vector3): void {
    this.root.visible = true;
    const drop = smooth(Math.min(1, t / 0.18));
    this.root.position.set(at.x, lerp(1.6, 0, drop), at.z);
    // THWOMP squash, then the monkey's wriggles push the mesh (never squashed below the monkey).
    const squash = t < 0.18 ? 1 : 1 - Math.exp(-(t - 0.18) * 9) * Math.cos((t - 0.18) * 30) * 0.12;
    this.dome.scale.set(
      2 - squash + Math.sin(t * 17) * 0.03,
      squash + Math.sin(t * 14) * 0.03,
      2 - squash,
    );
    // Handle on the ground from the rim outward, toward the catcher.
    const dir = new THREE.Vector3(toward.x - at.x, 0, toward.z - at.z).normalize();
    const rim = dir.clone().multiplyScalar(CATCH_R);
    rim.y = 0.04;
    this.handle.position.copy(rim);
    this.handle.scale.set(1, 1, NET_HANDLE);
    this.handle.lookAt(this.root.position.clone().add(rim).add(dir));
  }

  /** Art check: is this world point under the net (inside the bag's shape)? */
  contains(p: THREE.Vector3): boolean {
    const x = (p.x - this.root.position.x) / this.dome.scale.x;
    const z = (p.z - this.root.position.z) / this.dome.scale.z;
    const y = (p.y - this.root.position.y) / this.dome.scale.y;
    return Math.hypot(x, z) <= bagRadius(y);
  }

  /** The dome as an ellipsoid in world space. */
  bounds(): { center: THREE.Vector3; rx: number; ry: number; rz: number } {
    return {
      center: this.root.position.clone(),
      rx: CATCH_R * this.dome.scale.x,
      ry: NET_D * this.dome.scale.y,
      rz: CATCH_R * this.dome.scale.z,
    };
  }

  hide(): void {
    this.root.visible = false;
  }
}

export { lerp, smooth, seg };
