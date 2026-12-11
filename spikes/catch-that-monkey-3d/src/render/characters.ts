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
  private readonly handL: THREE.Object3D;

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
        // Pushing and wriggling under the net.
        const t = p.t;
        this.hips.position.y = 0.36;
        this.root.rotation.z = Math.sin(t * 17) * 0.16;
        this.hips.rotation.y = Math.sin(t * 9) * 0.35;
        this.armL.rotation.x = -1.9 + Math.sin(t * 14) * 0.3;
        this.armR.rotation.x = -1.9 - Math.sin(t * 14) * 0.3;
        this.armL.rotation.z = 0.75;
        this.armR.rotation.z = -0.75;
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

// ─── Keeper ────────────────────────────────────────────────────────────────────────────────
// Rounded, organic body (lathe torso, capsule limbs, ball joints) with elbows and knees, so poses
// bend like a person instead of a box. The net lives in the right hand in every animation (cheer
// slings it on the back) and its handle is short (~0.85 m). A ground clamp keeps every body part,
// the net included, above the floor.

export type KeeperPose =
  | { kind: 'idle' }
  | { kind: 'run'; speed: number; stride: number }
  | { kind: 'dive'; p: number }
  | { kind: 'down'; t: number; getUp: number }
  | { kind: 'netted' }
  | { kind: 'cheer'; t: number }
  | { kind: 'slump'; t: number };

/** Hip joint height when standing. */
const HIP_Y = 0.91;
const NET_HANDLE = 0.84;
const NET_R = 0.34;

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
    k.add(new THREE.TorusGeometry(NET_R, 0.032, 4, 14), P.white, {
      y: NET_HANDLE - 0.14 + NET_R,
    });
  });
  const bagGeo = new THREE.CylinderGeometry(NET_R, 0.08, 0.5, 10, 1, true);
  bagGeo.rotateX(Math.PI / 2);
  bagGeo.translate(0, NET_HANDLE - 0.14 + NET_R, -0.25);
  g.add(handle, new THREE.Mesh(bagGeo, netMaterial()));
  return g;
}

export class KeeperRig {
  readonly root = new THREE.Group();
  readonly hatMaterial: THREE.MeshLambertMaterial;
  private readonly body: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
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

  constructor(color: string) {
    this.hatMaterial = new THREE.MeshLambertMaterial({ color, flatShading: true });
    this.body = pivot(this.root, 0, HIP_Y, 0);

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
            [0.13, -0.1],
            [0.19, -0.03],
            [0.205, 0.07],
            [0.205, 0.15],
          ],
          P.trousers,
          { sz: 0.74 },
        );
        lathe(
          k,
          [
            [0.205, 0.13],
            [0.218, 0.24],
            [0.235, 0.37],
            [0.238, 0.46],
            [0.215, 0.56],
            [0.15, 0.625],
            [0.07, 0.66],
            [0.001, 0.665],
          ],
          P.shirt,
          { sz: 0.74 },
        );
        // Belt and buckle, badge, pocket, collar.
        k.add(new THREE.TorusGeometry(0.207, 0.03, 4, 14), P.boot, {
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
        for (const s of [-1, 1]) k.ball(0.095, P.shirt, { x: s * 0.215, y: 0.545, sy: 0.85 });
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
        k.add(new THREE.TorusGeometry(0.06, 0.016, 3, 8, Math.PI), P.mouth, {
          y: 0.15,
          z: 0.18,
          rz: Math.PI,
        });
        // Hat band (the hat itself takes the player color, below).
        k.cyl(0.212, 0.212, 0.05, P.boot, { y: 0.375 }, 10);
      }),
    );
    // Player color: the safari hat (material swap; SPEC §6.0, decision #60).
    this.head.add(
      part((k) => {
        k.cyl(0.34, 0.35, 0.035, 0xffffff, { y: 0.36 }, 12);
        k.cyl(0.17, 0.21, 0.2, 0xffffff, { y: 0.37 }, 10);
        k.ball(0.17, 0xffffff, { y: 0.56, sy: 0.35 });
      }, this.hatMaterial),
    );

    const arm = (side: 1 | -1): Limb => {
      const root = pivot(this.torso, side * 0.27, 0.53, 0);
      root.add(part((k) => capsule(k, 0.068, 0.25, P.shirt)));
      const mid = pivot(root, 0, -0.27, 0);
      // Forearm and hand in one mesh (the wrist never bends; saves a draw call per arm).
      mid.add(
        part((k) => {
          capsule(k, 0.056, 0.22, P.skin);
          k.add(new THREE.TorusGeometry(0.06, 0.018, 3, 8), P.shirtDark, { y: 0.02, rx: Math.PI / 2 });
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
    const hoopY = NET_HANDLE - 0.14 + NET_R;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      c(this.net, Math.cos(a) * NET_R, hoopY + Math.sin(a) * NET_R, 0, 0.03);
    }
    c(this.net, 0, hoopY, -0.48, 0.06); // the bag's tip
  }

  /** Shoulder swing `fwd` (negative raises forward), `out` (away from the body), elbow bend. */
  private arm(l: Limb, side: 1 | -1, fwd: number, out: number, elbow: number, twist = 0): void {
    l.root.rotation.set(fwd, twist * side, out * side);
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
    this.head.rotation.set(0, 0, 0);
    this.arm(this.armL, 1, 0.05, 0.1, 0.25);
    this.arm(this.armR, -1, -0.25, 0.12, 0.9);
    this.leg(this.legL, 0, 0);
    this.leg(this.legR, 0, 0);
    // Net held up and a little out from the body.
    this.grip.rotation.set(1.15, 0, 0.35);
    this.net.visible = true;
    this.netBack.visible = false;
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
        // Load (0–.18): crouch, both hands raise the net up and back behind the head. Swing
        // (.18–.62): jump forward while the arms whip the net up and over the head in one big arc,
        // the net held as an extension of the arms. Land (.5–.85): onto the belly, net slammed flat
        // on the ground ahead. Settle (.85–1).
        const t = p.p;
        const load = smooth(seg(t, 0, 0.18));
        const swing = smooth(seg(t, 0.18, 0.62));
        const land = smooth(seg(t, 0.5, 0.85));
        lift = 0.55 * Math.sin(Math.PI * seg(t, 0.15, 0.75));
        const pitch = lerp(-0.15 * load, 1.42, land);
        this.body.rotation.x = pitch;
        this.body.position.y = HIP_Y - 0.2 * load * (1 - swing) - 0.75 * land;
        // Arm angle in the world (0 = hanging, negative = forward and up), minus the body pitch.
        const world = lerp(lerp(-0.3, -3.4, load), -1.58, swing);
        const elbow = lerp(lerp(0.3, 0.9, load), 0.05, swing);
        this.arm(armR, -1, world - pitch, 0.1, elbow);
        this.arm(armL, 1, world - pitch, 0.06, elbow);
        // The net points along the arms: behind the head at the top of the load, over the head in
        // the swing, flat on the ground ahead at the end.
        this.grip.rotation.set(lerp(lerp(1.15, 2.35, load), 3.05, swing), 0, lerp(0.35, 0, load));
        this.head.rotation.x = lerp(-0.25 * load, -0.55, land);
        const tuck = Math.sin(Math.PI * seg(t, 0.15, 0.7));
        this.leg(legL, lerp(-0.7 * load - 0.5 * tuck, 0.12, land), lerp(0.9 * load + 0.6 * tuck, 0.55, land), 0, 1 - land);
        this.leg(legR, lerp(-0.2 * load - 0.2 * tuck, 0.12, land), lerp(0.6 * load + 0.9 * tuck, 0.85, land), 0, 1 - land);
        snap = t > 0.8;
        break;
      }
      case 'down': {
        // Belly-down after a miss: head up and dizzy, legs kicking, net flat on the ground ahead.
        // Getting up: hands and knees, then one knee up, then standing (keyframes, grounded).
        const keys = [
          // g, pitch, armWorld, elbow, grip, hipL(world), kneeL, hipR(world), kneeR, head
          [0.0, 1.45, -1.58, 0.15, 3.05, 1.55, 0.35, 1.55, 0.6, -0.6],
          [0.35, 1.45, -0.05, 0.05, 1.55, 0.0, 1.57, 0.0, 1.57, -0.35],
          [0.7, 0.3, 0.2, 0.3, 1.25, -1.45, 1.5, 0.0, 1.6, -0.1],
          [1.0, 0.0, -0.25, 0.9, 1.15, 0.0, 0.0, 0.0, 0.0, 0.0],
        ] as const;
        const g = p.getUp;
        let i = 0;
        while (i < keys.length - 2 && g > keys[i + 1]![0]) i++;
        const a = keys[i]!;
        const b = keys[i + 1]!;
        const f = smooth(seg(g, a[0], b[0]));
        const v = (n: number) => lerp(a[n]!, b[n]!, f);
        const pitch = v(1);
        this.body.rotation.x = pitch;
        this.body.position.y = 0.2;
        const dizzy = 1 - smooth(seg(g, 0, 0.3));
        this.head.rotation.x = v(9);
        this.head.rotation.z = Math.sin(p.t * 5) * 0.2 * dizzy;
        const kick = Math.sin(p.t * 9) * 0.35 * dizzy;
        this.arm(armR, -1, v(2) - pitch, 0.12, v(3));
        this.arm(armL, 1, (g < 0.5 ? v(2) : lerp(v(2), 0.05, f)) - pitch, 0.12, g < 0.5 ? v(3) : 0.25);
        this.grip.rotation.set(v(4), 0, lerp(0, 0.35, smooth(seg(g, 0.6, 1))));
        // Legs in world angles too (thigh from straight down, negative = forward).
        this.leg(legL, v(5) - pitch, v(6) + kick, 0, g > 0.5 ? 1 : 0);
        this.leg(legR, v(7) - pitch, v(8) - kick, 0, g > 0.85 ? 1 : 0);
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
    }
    return this.finish(lift, snap);
  }

  /** World position of the keeper's grip (catch-net handle end). */
  handsWorld(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.armR.end.localToWorld(out.set(0, -0.03, 0));
  }
}

// ─── The net over a caught monkey ──────────────────────────────────────────────────────────

/** Big enough to cover the caught monkey entirely, head, hands and tail (§6.9). */
export const CATCH_R = 1.2;
const CATCH_H = 1.45;

export class CatchNet {
  readonly root = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly handle: THREE.Mesh;

  constructor() {
    const hoop = part((k) =>
      k.add(new THREE.TorusGeometry(CATCH_R, 0.055, 4, 22), P.white, {
        rx: Math.PI / 2,
        y: 0.05,
      }),
    );
    const domeGeo = new THREE.SphereGeometry(CATCH_R, 14, 7, 0, TAU, 0, Math.PI / 2);
    domeGeo.scale(1, CATCH_H, 1);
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
    // THWOMP squash, then the monkey's wriggles push the mesh (never squashed below the monkey).
    const squash = t < 0.18 ? 1 : 1 - Math.exp(-(t - 0.18) * 9) * Math.cos((t - 0.18) * 30) * 0.12;
    this.dome.scale.set(
      2 - squash + Math.sin(t * 17) * 0.03,
      squash + Math.sin(t * 14) * 0.03,
      2 - squash,
    );
    // Handle from the hoop's rim to the catcher's hands.
    const rim = new THREE.Vector3(hands.x - at.x, 0, hands.z - at.z)
      .setLength(CATCH_R)
      .add(this.root.position);
    rim.y = this.root.position.y + 0.05;
    const len = rim.distanceTo(hands);
    this.handle.position.copy(rim).sub(this.root.position);
    this.handle.scale.set(1, 1, len);
    this.handle.lookAt(hands);
  }

  /** The dome as an ellipsoid in world space (art check: the monkey must be inside). */
  bounds(): { center: THREE.Vector3; rx: number; ry: number; rz: number } {
    return {
      center: this.root.position.clone(),
      rx: CATCH_R * this.dome.scale.x,
      ry: CATCH_R * CATCH_H * this.dome.scale.y,
      rz: CATCH_R * this.dome.scale.z,
    };
  }

  hide(): void {
    this.root.visible = false;
  }
}


export { lerp, smooth, seg };
