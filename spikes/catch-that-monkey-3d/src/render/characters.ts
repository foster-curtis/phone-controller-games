// Character rigs (SPEC §6.17): hierarchical low-poly rigs, parts on pivots, animated in code.
// The monkey is the star (big eyes, cheeky grin, long curled tail that reads from behind); one
// keeper design whose hat takes the player color by a material swap; a long-handled net with a
// see-through mesh bag.
import * as THREE from 'three';
import { Kit, PALETTE as P, flatMaterial, netMaterial } from './kit';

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
  | { kind: 'dance'; t: number };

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

  constructor() {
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
        // Hair tuft.
        k.cone(0.09, 0.22, P.furDark, { y: 0.52, rz: 0.3 }, 5);
        k.cone(0.08, 0.2, P.furDark, { y: 0.52, x: 0.08, rz: -0.4 }, 5);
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
      k.box(0.09, 0.03, 0.02, P.gold, { x: 0.1, y: -0.25, rz: 0.3 });
    });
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
        this.armL.rotation.x = lerp(-0.3, -3.0, hold * smooth(seg(t, 0, 0.12)));
        this.armR.rotation.x = this.armL.rotation.x;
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
        // Pushing and wriggling under the net.
        const t = p.t;
        this.hips.position.y = 0.36;
        this.root.rotation.z = Math.sin(t * 17) * 0.16;
        this.hips.rotation.y = Math.sin(t * 9) * 0.35;
        this.armL.rotation.x = -2.6 + Math.sin(t * 14) * 0.35;
        this.armR.rotation.x = -2.6 - Math.sin(t * 14) * 0.35;
        this.armL.rotation.z = 0.5;
        this.armR.rotation.z = -0.5;
        this.legL.rotation.x = -1.2 + Math.sin(t * 16) * 0.5;
        this.legR.rotation.x = -1.2 - Math.sin(t * 16) * 0.5;
        this.head.rotation.y = Math.sin(t * 11) * 0.5;
        this.head.rotation.x = -0.35;
        this.tailPose(-1.0, 0.3, 0.9, t * 6);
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
    }
    this.root.updateMatrixWorld(true);
    this.handR.getWorldPosition(this.handsWorld);
    this.handsWorld.y += 0.05;
    return lift;
  }
}

// Climb and swing arc heights (zoo.ts builds the scenery to clear them).
export const GATE_TOP = 2.35;
export const VINE_GRAB = 2.8;
export const VINE_DIP = 0.5;

// ─── Keeper ────────────────────────────────────────────────────────────────────────────────

export type KeeperPose =
  | { kind: 'idle' }
  | { kind: 'run'; speed: number; stride: number }
  | { kind: 'dive'; p: number }
  | { kind: 'down'; t: number; getUp: number }
  | { kind: 'netted' }
  | { kind: 'cheer'; t: number }
  | { kind: 'slump'; t: number };

export class KeeperRig {
  readonly root = new THREE.Group();
  readonly hatMaterial: THREE.MeshLambertMaterial;
  private readonly body: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  readonly net: THREE.Group;

  constructor(color: string) {
    this.hatMaterial = new THREE.MeshLambertMaterial({ color, flatShading: true });
    this.body = pivot(this.root, 0, 0.85, 0);
    const leg = () =>
      part((k) => {
        k.cyl(0.09, 0.1, 0.74, P.trousers, { y: -0.74 }, 6);
        k.box(0.2, 0.14, 0.3, P.boot, { y: -0.85, z: 0.05 });
      });
    this.legL = pivot(this.body, 0.13, 0, 0, leg());
    this.legR = pivot(this.body, -0.13, 0, 0, leg());
    this.torso = pivot(
      this.body,
      0,
      0,
      0,
      part((k) => {
        k.box(0.54, 0.62, 0.32, P.shirt, { y: 0.02 });
        k.box(0.56, 0.1, 0.34, P.boot, { y: 0.02 });
        k.box(0.08, 0.08, 0.02, P.gold, { y: 0.06, z: 0.17 });
        k.box(0.16, 0.14, 0.02, P.shirt, { x: 0.13, y: 0.38, z: 0.165 });
        k.box(0.08, 0.1, 0.02, P.gold, { x: -0.13, y: 0.44, z: 0.17 });
        k.box(0.3, 0.08, 0.3, P.shirt, { y: 0.62 });
      }),
    );
    this.head = pivot(
      this.torso,
      0,
      0.66,
      0,
      part((k) => {
        k.ball(0.21, P.skin, { y: 0.2 });
        k.ball(0.045, P.skin, { y: 0.17, z: 0.21 }, 0);
        k.ball(0.032, P.black, { x: 0.075, y: 0.24, z: 0.18 }, 0);
        k.ball(0.032, P.black, { x: -0.075, y: 0.24, z: 0.18 }, 0);
        k.box(0.1, 0.02, 0.02, P.mouth, { y: 0.1, z: 0.19 });
        k.ball(0.05, P.skin, { x: 0.21, y: 0.2 }, 0);
        k.ball(0.05, P.skin, { x: -0.21, y: 0.2 }, 0);
      }),
    );
    // Player color: the safari hat (one garment, material swap; SPEC §6.0).
    this.head.add(
      part((k) => {
        k.cyl(0.36, 0.36, 0.04, 0xffffff, { y: 0.32 }, 10);
        k.cyl(0.19, 0.23, 0.2, 0xffffff, { y: 0.33 }, 8);
      }, this.hatMaterial),
    );
    const arm = (s: number) =>
      part((k) => {
        k.cyl(0.075, 0.075, 0.3, P.shirt, { y: -0.3 }, 6);
        k.cyl(0.06, 0.06, 0.3, P.skin, { y: -0.58 }, 6);
        k.ball(0.075, P.skin, { y: -0.62, x: 0.01 * s }, 0);
      });
    this.armL = pivot(this.torso, 0.33, 0.56, 0, arm(1));
    this.armR = pivot(this.torso, -0.33, 0.56, 0, arm(-1));
    // The net: long handle, hoop, see-through bag. Opening faces local +z.
    this.net = pivot(this.torso, -0.4, 0.25, 0.25);
    const handle = part((k) => {
      k.cyl(0.035, 0.035, 1.75, P.wood, { y: -0.35 }, 5);
      k.add(new THREE.TorusGeometry(0.36, 0.035, 4, 14), P.white, { y: 1.75 });
    });
    const bagGeo = new THREE.CylinderGeometry(0.36, 0.08, 0.6, 10, 1, true);
    bagGeo.rotateX(Math.PI / 2);
    bagGeo.translate(0, 1.75, -0.3);
    const bag = new THREE.Mesh(bagGeo, netMaterial());
    this.net.add(handle, bag);
  }

  private rest(): void {
    this.root.rotation.set(0, this.root.rotation.y, 0);
    this.body.position.set(0, 0.85, 0);
    this.body.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.set(0, 0, 0.1);
    this.armR.rotation.set(-0.5, 0, -0.1);
    this.legL.rotation.set(0, 0, 0);
    this.legR.rotation.set(0, 0, 0);
    this.net.visible = true;
    this.net.rotation.set(-0.25, 0, 0.15);
  }

  /** Lying face-down: body pitched forward and lowered. */
  private lie(amount: number): void {
    this.body.rotation.x = 1.4 * amount;
    this.body.position.y = 0.85 - 0.6 * amount;
    this.legL.rotation.x = -0.2 * amount;
    this.legR.rotation.x = -0.2 * amount;
  }

  pose(p: KeeperPose, time: number): number {
    this.rest();
    let lift = 0;
    switch (p.kind) {
      case 'idle':
        this.body.position.y = 0.85 + Math.sin(time * 2) * 0.012;
        this.head.rotation.y = Math.sin(time * 0.6) * 0.3;
        break;
      case 'run': {
        const s = p.stride;
        const k = Math.min(1, p.speed / 5.5);
        this.body.position.y = 0.85 + Math.abs(Math.sin(s)) * 0.08 * k;
        this.body.rotation.x = 0.18 * k;
        this.legL.rotation.x = Math.sin(s) * 0.9 * k;
        this.legR.rotation.x = -Math.sin(s) * 0.9 * k;
        this.armL.rotation.x = -Math.sin(s) * 0.8 * k;
        this.armR.rotation.x = -0.9 + Math.sin(s) * 0.2 * k;
        this.net.rotation.x = -0.45 + Math.sin(s * 2) * 0.05;
        break;
      }
      case 'dive': {
        // Jump forward, swing the net over the head, land on the belly (§6.9). Angles are world
        // pitch minus the body's pitch (arms and net hang off the pitched torso).
        const t = p.p;
        lift = 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.1));
        this.lie(smooth(seg(t, 0.15, 0.95)));
        const pitch = this.body.rotation.x;
        const swing = smooth(seg(t, 0.08, 0.7));
        const arms = lerp(-3.0, -1.55, swing) - pitch;
        this.armL.rotation.x = arms;
        this.armR.rotation.x = arms;
        this.net.rotation.x = lerp(-0.7, 1.62, swing) - pitch;
        this.net.position.set(-0.15, 0.7, 0.05);
        this.legL.rotation.x = -0.6 * Math.sin(Math.PI * t);
        this.legR.rotation.x = -0.4 * Math.sin(Math.PI * t);
        break;
      }
      case 'down': {
        const up = smooth(p.getUp);
        this.lie(1 - up);
        const pitch = this.body.rotation.x;
        this.legL.rotation.x = -0.2 + Math.sin(p.t * 9) * 0.3 * (1 - up);
        this.legR.rotation.x = -0.2 - Math.sin(p.t * 9) * 0.3 * (1 - up);
        this.head.rotation.z = Math.sin(p.t * 5) * 0.2 * (1 - up); // dizzy
        this.head.rotation.x = -0.5 * (1 - up); // looks up from the ground
        this.armL.rotation.x = lerp(-1.3, 0, up) - pitch * (1 - up);
        this.armR.rotation.x = lerp(-1.4, -0.5, up) - pitch * (1 - up);
        // The net lies on the ground ahead, then comes back up to the shoulder.
        this.net.rotation.x = lerp(1.62 - pitch, -0.25, up);
        this.net.position.set(lerp(-0.15, -0.4, up), lerp(0.7, 0.25, up), lerp(0.05, 0.25, up));
        break;
      }
      case 'netted':
        // The catcher: down on the belly, the net is over the monkey (CatchNet).
        this.lie(1);
        this.armL.rotation.x = -1.55 - this.body.rotation.x;
        this.armR.rotation.x = -1.55 - this.body.rotation.x;
        this.net.visible = false;
        this.head.rotation.x = -0.4;
        break;
      case 'cheer':
        lift = Math.abs(Math.sin(p.t * 7)) * 0.2;
        this.armL.rotation.set(-2.9, 0, 0.4 + Math.sin(p.t * 10) * 0.2);
        this.armR.rotation.set(-2.9, 0, -0.4 - Math.sin(p.t * 10) * 0.2);
        this.net.rotation.x = -0.1;
        break;
      case 'slump':
        this.body.rotation.x = 0.3;
        this.head.rotation.x = 0.55;
        this.armL.rotation.x = 0.2;
        this.armR.rotation.x = 0.1;
        this.net.rotation.x = 0.9;
        this.body.position.y = 0.8 + Math.sin(p.t * 1.5) * 0.01;
        break;
    }
    return lift;
  }

  /** World position of the keeper's hands (catch-net handle end). */
  handsWorld(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.armR.localToWorld(out.set(0, -0.62, 0));
  }
}

// ─── The net over a caught monkey ──────────────────────────────────────────────────────────

export class CatchNet {
  readonly root = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly handle: THREE.Mesh;

  constructor() {
    const hoop = part((k) =>
      k.add(new THREE.TorusGeometry(0.8, 0.05, 4, 18), P.white, { rx: Math.PI / 2, y: 0.05 }),
    );
    const domeGeo = new THREE.SphereGeometry(0.8, 12, 6, 0, TAU, 0, Math.PI / 2);
    domeGeo.scale(1, 1.35, 1);
    this.dome = new THREE.Mesh(domeGeo, netMaterial());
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

  /** `t` seconds since the THWOMP; `hands` is the catcher's grip, in world space. */
  update(at: THREE.Vector3, t: number, hands: THREE.Vector3): void {
    this.root.visible = true;
    const drop = smooth(Math.min(1, t / 0.18));
    this.root.position.set(at.x, lerp(1.6, 0, drop), at.z);
    // THWOMP squash, then the monkey's wriggles push the mesh.
    const squash = t < 0.18 ? 1 : 1 - Math.exp(-(t - 0.18) * 9) * Math.cos((t - 0.18) * 30) * 0.25;
    this.dome.scale.set(
      2 - squash + Math.sin(t * 17) * 0.04,
      squash + Math.sin(t * 14) * 0.05,
      2 - squash,
    );
    // Handle from the hoop's rim to the catcher's hands.
    const rim = new THREE.Vector3(hands.x - at.x, 0, hands.z - at.z)
      .setLength(0.8)
      .add(this.root.position);
    rim.y = this.root.position.y + 0.05;
    const len = rim.distanceTo(hands);
    this.handle.position.copy(rim).sub(this.root.position);
    this.handle.scale.set(1, 1, len);
    this.handle.lookAt(hands);
  }

  hide(): void {
    this.root.visible = false;
  }
}

export { lerp, smooth, seg };
