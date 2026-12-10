// The zoo, built procedurally from the map data and this round's layout (SPEC §6.5, §6.6, §6.17):
// one merged, vertex-colored mesh for everything that never moves this round, plus small rigs for
// the vine ropes. Two props come from a CC0 glTF kit to prove the loader path (RESULTS.md).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Vec2 } from '../sim/geom';
import {
  GATE_HEIGHT,
  GATE_WIDTH,
  LINE_HEIGHT,
  LINE_THICKNESS,
  gateNormal,
  lineSegments,
  type GateSlot,
  type Layout,
  type Prop,
  type VineSlot,
  type ZooMap,
  vineTrunks,
} from '../sim/map';
import { Kit, PALETTE as P } from './kit';

export interface VineRig {
  slot: VineSlot;
  /** Swing pivot (catenary middle). */
  anchor: THREE.Vector3;
  /** Rope from the anchor to the monkey's hands, shown only mid-swing. */
  rope: THREE.Mesh;
}

export interface Zoo {
  root: THREE.Group;
  /** Meshes a camera ray may be blocked by (catch cam). */
  blockers: THREE.Object3D[];
  vines: Map<string, VineRig>;
  /** Resolves when the glTF props are in (or failed, which falls back to primitives). */
  ready: Promise<{ loaded: string[]; failed: string[] }>;
}

export const VINE_POLE_H = 6.5;
export const VINE_SAG = 0.9;

function addTree(k: Kit, x: number, z: number, variant: number): void {
  k.cyl(0.18, 0.24, 1.2, P.woodDark, { x, z }, 6);
  if (variant % 2 === 0) {
    k.cone(1.25, 1.6, P.leafDark, { x, z, y: 1.0 }, 7);
    k.cone(1.0, 1.4, P.leaf, { x, z, y: 1.9 }, 7);
    k.cone(0.65, 1.1, P.leaf, { x, z, y: 2.7 }, 7);
  } else {
    k.ball(1.2, P.leaf, { x, z, y: 2.2, sy: 0.95 }, 0);
    k.ball(0.75, P.leafDark, { x: x + 0.6, z: z + 0.3, y: 1.7 }, 0);
    k.ball(0.7, P.leafDark, { x: x - 0.5, z: z - 0.4, y: 2.8 }, 0);
  }
}

function addPalm(k: Kit, x: number, z: number): void {
  for (let i = 0; i < 6; i++)
    k.cyl(
      0.17 - i * 0.012,
      0.2 - i * 0.012,
      0.6,
      i % 2 ? P.wood : P.woodDark,
      { x: x + i * 0.05, z, y: i * 0.58, rz: -0.08 },
      6,
    );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.box(0.5, 0.08, 1.9, P.leaf, {
      x: x + 0.35 + Math.sin(a) * 0.9,
      y: 3.5,
      z: z + Math.cos(a) * 0.9,
      ry: a,
      rx: 0.35,
    });
  }
  k.ball(0.18, P.woodDark, { x: x + 0.3, y: 3.4, z: z + 0.15 }, 0);
  k.ball(0.18, P.woodDark, { x: x + 0.45, y: 3.35, z: z - 0.1 }, 0);
}

function addGiftShop(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  k.box(w, 3.2, d, P.pink, { x: cx, z: cz });
  k.box(w + 0.3, 0.3, d + 0.3, P.white, { x: cx, z: cz, y: 3.2 });
  // Door and windows on the south face (toward the plaza).
  k.box(1.4, 2.2, 0.1, P.pinkDark, { x: cx, z: z1 + 0.02 });
  k.box(1.6, 1.0, 0.1, P.teal, { x: cx - 2.4, z: z1 + 0.02, y: 1.1 });
  k.box(1.6, 1.0, 0.1, P.teal, { x: cx + 2.4, z: z1 + 0.02, y: 1.1 });
  // Striped awning over the door.
  for (let i = 0; i < 6; i++)
    k.box(0.6, 0.12, 1.2, i % 2 ? P.white : P.red, {
      x: cx - 1.5 + i * 0.6,
      z: z1 + 0.6,
      y: 2.5,
      rx: 0.35,
    });
  // Silhouette: a giant gift box with a bow on the roof.
  k.box(3.6, 2.6, 3.6, P.yellow, { x: cx, z: cz, y: 3.5, ry: 0.25 });
  k.box(0.5, 2.7, 3.7, P.red, { x: cx, z: cz, y: 3.48, ry: 0.25 });
  k.box(3.7, 2.7, 0.5, P.red, { x: cx, z: cz, y: 3.48, ry: 0.25 });
  k.ball(0.55, P.red, { x: cx - 0.45, z: cz, y: 6.4, sz: 0.5 }, 0);
  k.ball(0.55, P.red, { x: cx + 0.45, z: cz, y: 6.4, sz: 0.5 }, 0);
}

function addSnackStand(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  k.box(w, 2.4, d, P.yellow, { x: cx, z: cz });
  k.box(w - 1.2, 0.9, 0.1, P.white, { x: cx, z: z1 + 0.02, y: 1.2 });
  for (let i = 0; i < 8; i++)
    k.box(w / 8, 0.15, 1.4, i % 2 ? P.white : P.red, {
      x: x0 + (i + 0.5) * (w / 8),
      z: z1 + 0.5,
      y: 2.45,
      rx: 0.3,
    });
  k.box(w + 0.2, 0.3, d + 0.2, P.red, { x: cx, z: cz, y: 2.4 });
  // Silhouette: a giant ice-cream cone.
  k.cone(0.9, 2.6, P.wood, { x: cx, z: cz, y: 5.4, rx: Math.PI });
  k.ball(1.05, P.pink, { x: cx, z: cz, y: 5.6 }, 1);
  k.ball(0.75, P.white, { x: cx, z: cz, y: 6.45 }, 1);
  k.ball(0.18, P.red, { x: cx, z: cz, y: 7.25 }, 0);
}

function addFountain(k: Kit, x: number, z: number, r: number): void {
  k.cyl(r + 3, r + 3, 0.04, P.path, { x, z }, 16);
  k.cyl(r, r + 0.1, 0.6, P.stone, { x, z }, 12);
  k.cyl(r - 0.35, r - 0.35, 0.62, P.water, { x, z }, 12);
  k.cyl(0.4, 0.55, 1.6, P.stone, { x, z }, 8);
  k.cyl(1.3, 0.5, 0.4, P.stone, { x, z, y: 1.6 }, 10);
  k.cyl(1.15, 1.15, 0.42, P.water, { x, z, y: 1.6 }, 10);
  k.cone(0.45, 1.6, P.white, { x, z, y: 1.9 }, 6);
  k.cone(0.25, 0.9, P.water, { x, z, y: 3.4, rx: Math.PI }, 6);
}

function addAviary(k: Kit, x: number, z: number, r: number): void {
  k.cyl(r, r + 0.1, 0.5, P.stone, { x, z }, 16);
  k.cyl(r - 0.2, r - 0.2, 0.52, P.grass, { x, z }, 16);
  const bars = 18;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2;
    k.cyl(
      0.06,
      0.06,
      2.6,
      P.white,
      { x: x + Math.sin(a) * (r - 0.1), z: z + Math.cos(a) * (r - 0.1), y: 0.5 },
      4,
    );
  }
  // Dome ribs.
  for (let i = 0; i < 6; i++) {
    const g = new THREE.TorusGeometry(r - 0.1, 0.07, 4, 16, Math.PI);
    k.add(g, P.white, { x, z, y: 3.1, ry: (i / 6) * Math.PI, sy: 0.75 });
  }
  k.add(new THREE.TorusGeometry(r - 0.1, 0.09, 4, 24), P.teal, { x, z, y: 3.1, rx: Math.PI / 2 });
  k.ball(0.35, P.yellow, { x, z, y: 6.3 }, 0);
  // A perch and two bright birds.
  k.cyl(0.12, 0.15, 2.2, P.woodDark, { x, z, y: 0.5 }, 5);
  k.box(2.2, 0.12, 0.12, P.woodDark, { x, z, y: 2.6 });
  for (const [dx, col] of [
    [-0.8, P.red],
    [0.7, 0x3d8bff],
  ] as const) {
    k.ball(0.25, col, { x: x + dx, z, y: 2.95 }, 0);
    k.ball(0.17, col, { x: x + dx + 0.18, z, y: 3.2 }, 0);
    k.cone(0.07, 0.2, P.yellow, { x: x + dx + 0.38, z, y: 3.15, rz: -Math.PI / 2 }, 4);
  }
}

function addPond(k: Kit, x: number, z: number, r: number): void {
  k.cyl(r + 0.2, r + 0.3, 0.08, P.stoneDark, { x, z }, 16);
  k.cyl(r, r, 0.1, P.water, { x, z }, 16);
  k.cyl(r * 0.5, r * 0.5, 0.11, P.waterDeep, { x, z }, 12);
  const stones = 16;
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2 + 0.2;
    k.add(new THREE.DodecahedronGeometry(0.38, 0), i % 3 ? P.stone : P.stoneDark, {
      x: x + Math.sin(a) * (r + 0.1),
      z: z + Math.cos(a) * (r + 0.1),
      y: 0.12,
      sy: 0.6,
      ry: a,
    });
  }
  k.cyl(0.5, 0.5, 0.12, P.leaf, { x: x - 1.6, z: z + 1.2 }, 7);
  k.cyl(0.4, 0.4, 0.12, P.leaf, { x: x + 1.2, z: z - 1.8 }, 7);
  // A rubber duck.
  k.ball(0.35, P.yellow, { x: x + 1.4, z: z + 1.1, y: 0.3, sy: 0.8 }, 1);
  k.ball(0.22, P.yellow, { x: x + 1.65, z: z + 1.1, y: 0.62 }, 1);
  k.cone(0.09, 0.22, 0xff8a1f, { x: x + 1.9, z: z + 1.1, y: 0.6, rz: -Math.PI / 2 }, 4);
}

function addPlanter(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  k.box(x1 - x0, 0.7, z1 - z0, P.wood, { x: cx, z: cz });
  k.box(x1 - x0 - 0.3, 0.72, z1 - z0 - 0.3, P.grassDark, { x: cx, z: cz });
  const cols = [P.red, P.yellow, P.pink, P.white, 0x3d8bff];
  for (let i = 0; i < 10; i++) {
    const fx = x0 + 0.6 + ((i * 0.53) % 1) * (x1 - x0 - 1.2);
    const fz = z0 + 0.6 + ((i * 0.37) % 1) * (z1 - z0 - 1.2);
    k.ball(0.28, cols[i % cols.length]!, { x: fx, z: fz, y: 0.95 }, 0);
  }
  k.ball(0.8, P.leaf, { x: cx, z: cz, y: 1.2 }, 0);
}

function addLine(k: Kit, kind: 'hedge' | 'wall' | 'fence', a: Vec2, b: Vec2): void {
  const horizontal = a.z === b.z;
  const length = horizontal ? Math.abs(b.x - a.x) : Math.abs(b.z - a.z);
  if (length < 0.05) return;
  const cx = (a.x + b.x) / 2;
  const cz = (a.z + b.z) / 2;
  const t = LINE_THICKNESS[kind];
  const h = LINE_HEIGHT[kind];
  const w = horizontal ? length : t;
  const d = horizontal ? t : length;
  const ux = horizontal ? 1 : 0;
  const uz = horizontal ? 0 : 1;
  const x0 = horizontal ? Math.min(a.x, b.x) : a.x;
  const z0 = horizontal ? a.z : Math.min(a.z, b.z);
  if (kind === 'hedge') {
    k.box(w, h, d, P.hedge, { x: cx, z: cz });
    const n = Math.max(1, Math.round(length / 1.6));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (length / n);
      k.ball(
        0.62,
        i % 2 ? P.hedge : P.hedgeLight,
        { x: x0 + ux * s, z: z0 + uz * s, y: h, sy: 0.7 },
        0,
      );
    }
  } else if (kind === 'wall') {
    k.box(w, h, d, P.stone, { x: cx, z: cz });
    k.box(w + 0.1, 0.18, d + 0.1, P.stoneDark, { x: cx, z: cz, y: h });
    const n = Math.max(1, Math.round(length / 2.2));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (length / n);
      k.box(0.7, 0.4, t + 0.04, P.stoneDark, {
        x: x0 + ux * s,
        z: z0 + uz * s,
        y: 0.4 + (i % 3) * 0.45,
      });
    }
  } else {
    // Wooden fence: posts and two rails. Never climbable (decision #31).
    const n = Math.max(1, Math.round(length / 1.8));
    for (let i = 0; i <= n; i++) {
      const s = i * (length / n);
      k.box(0.2, h + 0.1, 0.2, P.woodDark, { x: x0 + ux * s, z: z0 + uz * s });
    }
    k.box(horizontal ? length : 0.1, 0.16, horizontal ? 0.1 : length, P.wood, {
      x: cx,
      z: cz,
      y: h * 0.45,
    });
    k.box(horizontal ? length : 0.1, 0.16, horizontal ? 0.1 : length, P.wood, {
      x: cx,
      z: cz,
      y: h * 0.85,
    });
  }
}

/** Open and closed gates must read at a glance (§6.6): colour, leaf position, padlock, arch. */
function addGate(k: Kit, slot: GateSlot, state: 'open' | 'closed' | undefined): void {
  const { center: c } = slot;
  const along = slot.axis === 'x' ? { x: 1, z: 0 } : { x: 0, z: 1 };
  const n = gateNormal(slot);
  const ry = slot.axis === 'x' ? 0 : Math.PI / 2;
  const half = GATE_WIDTH / 2;
  if (!state) {
    // Unused slot: plain fence filler.
    addLine(
      k,
      'fence',
      { x: c.x - along.x * half, z: c.z - along.z * half },
      { x: c.x + along.x * half, z: c.z + along.z * half },
    );
    return;
  }
  const col = state === 'open' ? P.green : P.red;
  for (const s of [-1, 1]) {
    const px = c.x + along.x * s * (half + 0.12);
    const pz = c.z + along.z * s * (half + 0.12);
    k.box(0.36, GATE_HEIGHT + 0.5, 0.36, P.white, { x: px, z: pz });
    k.ball(0.3, col, { x: px, z: pz, y: GATE_HEIGHT + 0.65 }, 1);
  }
  const leafW = half - 0.05;
  if (state === 'closed') {
    for (const s of [-1, 1]) {
      const lx = c.x + along.x * s * (leafW / 2 + 0.03);
      const lz = c.z + along.z * s * (leafW / 2 + 0.03);
      k.box(leafW, 0.16, 0.12, col, { x: lx, z: lz, y: GATE_HEIGHT - 0.2, ry });
      k.box(leafW, 0.16, 0.12, col, { x: lx, z: lz, y: 0.25, ry });
      for (let i = 0; i < 4; i++) {
        const o = -leafW / 2 + (i + 0.5) * (leafW / 4);
        k.box(0.09, GATE_HEIGHT - 0.3, 0.09, col, {
          x: lx + along.x * o,
          z: lz + along.z * o,
          y: 0.25,
          ry,
        });
      }
      // White X brace so "closed" reads even in grayscale.
      k.box(leafW * 1.25, 0.12, 0.08, P.white, {
        x: lx,
        z: lz,
        y: 0.9,
        ry: ry,
        rz: s * 0.85 * (slot.axis === 'x' ? 1 : 1),
      });
    }
    // Padlock on both faces.
    for (const s of [-1, 1])
      k.box(0.36, 0.42, 0.14, P.yellow, {
        x: c.x + n.x * s * 0.12,
        z: c.z + n.z * s * 0.12,
        y: 1.0,
        ry,
      });
  } else {
    // Leaves swung open against the fence on one side, and a green arch overhead.
    for (const s of [-1, 1]) {
      const hx = c.x + along.x * s * half;
      const hz = c.z + along.z * s * half;
      const ox = hx + n.x * (leafW / 2);
      const oz = hz + n.z * (leafW / 2);
      k.box(leafW, 0.16, 0.12, col, { x: ox, z: oz, y: GATE_HEIGHT - 0.2, ry: ry + Math.PI / 2 });
      k.box(leafW, 0.16, 0.12, col, { x: ox, z: oz, y: 0.25, ry: ry + Math.PI / 2 });
      for (let i = 0; i < 4; i++) {
        const o = -leafW / 2 + (i + 0.5) * (leafW / 4);
        k.box(0.09, GATE_HEIGHT - 0.3, 0.09, col, { x: ox + n.x * o, z: oz + n.z * o, y: 0.25 });
      }
    }
    const arch = new THREE.TorusGeometry(half + 0.12, 0.13, 5, 12, Math.PI);
    k.add(arch, P.green, { x: c.x, z: c.z, y: GATE_HEIGHT + 0.5, ry });
  }
}

function addVine(k: Kit, slot: VineSlot): VineRig {
  const [pa, pb] = vineTrunks(slot);
  // Two tall trunks with leafy tops.
  for (const p of [pa, pb]) {
    k.cyl(0.22, 0.3, VINE_POLE_H, P.woodDark, { x: p.x, z: p.z }, 6);
    k.ball(1.0, P.leafDark, { x: p.x, z: p.z, y: VINE_POLE_H + 0.3 }, 0);
    k.ball(0.7, P.leaf, { x: p.x + 0.5, z: p.z + 0.3, y: VINE_POLE_H }, 0);
  }
  // Sagging vine between the tops, with leaves.
  const pts: THREE.Vector3[] = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = VINE_POLE_H - 0.2 - VINE_SAG * 4 * t * (1 - t);
    pts.push(new THREE.Vector3(pa.x + (pb.x - pa.x) * t, y, pa.z + (pb.z - pa.z) * t));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  k.add(new THREE.TubeGeometry(curve, 16, 0.11, 5, false), P.vine);
  for (let i = 1; i < N; i++) {
    const p = pts[i]!;
    k.box(0.35, 0.08, 0.22, i % 2 ? P.vineLight : P.leaf, {
      x: p.x,
      y: p.y - 0.12,
      z: p.z,
      ry: i * 1.3,
      rz: 0.4,
    });
  }
  // A tendril hanging by each end: the "grab here" cue.
  for (const [t, end] of [
    [0.12, slot.a],
    [0.88, slot.b],
  ] as const) {
    const top = curve.getPoint(t);
    const bottom = new THREE.Vector3(end.x, 1.9, end.z);
    const mid = top
      .clone()
      .lerp(bottom, 0.5)
      .add(new THREE.Vector3(0.15, 0, 0.15));
    const tendril = new THREE.CatmullRomCurve3([top, mid, bottom]);
    k.add(new THREE.TubeGeometry(tendril, 8, 0.07, 4, false), P.vine);
    k.box(0.3, 0.07, 0.2, P.vineLight, { x: bottom.x, y: bottom.y + 0.1, z: bottom.z, rz: 0.5 });
    k.box(0.3, 0.07, 0.2, P.leaf, { x: mid.x, y: mid.y, z: mid.z, rz: -0.5, ry: 1 });
  }
  const anchor = curve.getPoint(0.5);
  const ropeGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 5);
  ropeGeo.translate(0, -0.5, 0); // hangs down from its origin; scale.y = length
  const rope = new THREE.Mesh(
    ropeGeo,
    new THREE.MeshLambertMaterial({ color: P.vine, flatShading: true }),
  );
  rope.visible = false;
  return { slot, anchor, rope };
}

function addEnclosure(k: Kit, map: ZooMap): void {
  const a = map.enclosure.area;
  const cx = (a.x0 + a.x1) / 2;
  const cz = (a.z0 + a.z1) / 2;
  k.box(a.x1 - a.x0, 0.05, a.z1 - a.z0, 0xc7a66b, { x: cx, z: cz });
  addPalm(k, a.x1 - 1.6, a.z0 + 1.6);
  // Tire swing on a frame.
  k.box(0.15, 2.6, 0.15, P.woodDark, { x: cx - 1, z: a.z0 + 1.5 });
  k.box(0.15, 2.6, 0.15, P.woodDark, { x: cx + 1, z: a.z0 + 1.5 });
  k.box(2.2, 0.15, 0.15, P.woodDark, { x: cx, z: a.z0 + 1.5, y: 2.6 });
  k.add(new THREE.TorusGeometry(0.35, 0.13, 5, 10), P.black, { x: cx, z: a.z0 + 1.5, y: 1.1 });
  k.box(0.04, 1.2, 0.04, P.black, { x: cx, z: a.z0 + 1.5, y: 1.45 });
  // The door stands open (the spike has no escape intro), with a banana-yellow sign over it.
  const d = map.enclosure.door;
  k.box(2.4, 2.0, 0.14, P.wood, { x: d.x - 1.3, z: d.z + 1.25, ry: Math.PI / 2 });
  k.box(0.3, 2.9, 0.3, P.stoneDark, { x: d.x - 1.45, z: d.z });
  k.box(0.3, 2.9, 0.3, P.stoneDark, { x: d.x + 1.45, z: d.z });
  k.box(3.4, 0.7, 0.2, P.yellow, { x: d.x, z: d.z, y: 2.7 });
  k.ball(0.25, P.fur, { x: d.x, z: d.z + 0.12, y: 3.05 }, 1);
}

function addProp(k: Kit, p: Prop, i: number): void {
  const s = p.shape;
  if (p.kind === 'tree' && s.type === 'circle') addTree(k, s.x, s.z, i);
  else if (p.kind === 'giftShop' && s.type === 'rect') addGiftShop(k, s.x0, s.z0, s.x1, s.z1);
  else if (p.kind === 'snackStand' && s.type === 'rect') addSnackStand(k, s.x0, s.z0, s.x1, s.z1);
  else if (p.kind === 'fountain' && s.type === 'circle') addFountain(k, s.x, s.z, s.r);
  else if (p.kind === 'aviary' && s.type === 'circle') addAviary(k, s.x, s.z, s.r);
  else if (p.kind === 'pond' && s.type === 'circle') addPond(k, s.x, s.z, s.r);
  else if (p.kind === 'planter' && s.type === 'rect') addPlanter(k, s.x0, s.z0, s.x1, s.z1);
  // rock and barrels: glTF (below).
}

function addGround(k: Kit, map: ZooMap): void {
  const W = map.width;
  const D = map.depth;
  k.box(W, 0.2, D, P.sand, { x: W / 2, z: D / 2, y: -0.2 });
  k.box(W + 120, 0.2, D + 120, P.grassDark, { x: W / 2, z: D / 2, y: -0.25 });
  // Lawns (decoration): the two wings and patches.
  k.box(19.4, 0.04, 29.4, P.grass, { x: 10, z: 33 });
  k.box(19.4, 0.04, 25.4, P.grass, { x: 54, z: 35 });
  k.box(6, 0.04, 4, P.grass, { x: 6, z: 2.5 });
  k.box(5, 0.04, 6, P.grass, { x: 60, z: 16 });
  // A path loop across the plaza.
  k.box(W - 4, 0.03, 2.6, P.path, { x: W / 2, z: 16.5 });
  k.box(2.6, 0.03, 26, P.path, { x: 32, z: 33 });
  // Scenery outside the boundary so the world doesn't end in a void.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    addTree(
      k,
      W / 2 + Math.cos(a) * (W / 2 + 6 + (i % 3) * 2),
      D / 2 + Math.sin(a) * (D / 2 + 8 + (i % 2) * 3),
      i,
    );
  }
}

/** Places a loaded glTF prop to fill a circle footprint; falls back to primitives on failure. */
async function loadKitProp(
  url: string,
  target: { x: number; z: number; r: number },
  root: THREE.Group,
): Promise<void> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const obj = gltf.scene;
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const s = (target.r * 2.2) / Math.max(size.x, size.z, 0.01);
  obj.scale.setScalar(s);
  obj.position.set(target.x, -box.min.y * s, target.z);
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      // Match the toy look: flat-shaded Lambert in the kit's own colors.
      const src = m.material as THREE.MeshStandardMaterial;
      m.material = new THREE.MeshLambertMaterial({ color: src.color, flatShading: true });
    }
  });
  root.add(obj);
}

export function buildZoo(map: ZooMap, layout: Layout, kitBase: string): Zoo {
  const k = new Kit();
  addGround(k, map);
  map.props.forEach((p, i) => addProp(k, p, i));
  for (const line of map.lines)
    for (const seg of lineSegments(map, line)) addLine(k, line.kind, seg.a, seg.b);
  for (const slot of map.gateSlots) addGate(k, slot, layout.gates[slot.id]);
  addEnclosure(k, map);
  const vines = new Map<string, VineRig>();
  for (const id of layout.vines) {
    const slot = map.vineSlots.find((s) => s.id === id);
    if (slot) vines.set(id, addVine(k, slot));
  }
  const root = new THREE.Group();
  const mesh = k.mesh();
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'zoo-static';
  root.add(mesh);
  for (const v of vines.values()) root.add(v.rope);

  const loaded: string[] = [];
  const failed: string[] = [];
  const jobs = map.props
    .filter((p) => (p.kind === 'rock' || p.kind === 'barrels') && p.shape.type === 'circle')
    .map(async (p) => {
      const s = p.shape as { x: number; z: number; r: number };
      const file = p.kind === 'rock' ? 'rock_largeA.glb' : 'barrel.glb';
      try {
        await loadKitProp(`${kitBase}kit/${file}`, s, root);
        loaded.push(file);
      } catch {
        failed.push(file);
        const f = new Kit();
        f.ball(s.r, p.kind === 'rock' ? P.stoneDark : P.wood, { x: s.x, z: s.z, y: s.r * 0.6 }, 0);
        root.add(f.mesh());
      }
    });
  const ready = Promise.all(jobs).then(() => ({ loaded, failed }));
  return { root, blockers: [mesh], vines, ready };
}
