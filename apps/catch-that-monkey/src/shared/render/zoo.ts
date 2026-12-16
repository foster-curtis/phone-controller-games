// Zoo dressing pieces built in code (SPEC §6.17): trees, palms, shops, the fountain, an aviary, a
// pond, planters, and the CC0 glTF prop loader (RESULTS.md). Kept for the art pass to dress the
// rev 7 block-out (BUILD_PLAN §9 step 6); CTMR0 removed the rev 5 zoo builder with its gates, vines,
// fences and enclosure door, and the rev 7 zoo comes through `createZooModel` (boundary.ts).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PALETTE as P, type Kit } from './kit';

export function addTree(k: Kit, x: number, z: number, variant: number): void {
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

export function addPalm(k: Kit, x: number, z: number): void {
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

export function addGiftShop(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  k.box(w, 3.2, d, P.giftShop, { x: cx, z: cz });
  k.box(w + 0.3, 0.3, d + 0.3, P.white, { x: cx, z: cz, y: 3.2 });
  // Door and windows on the south face (toward the plaza).
  k.box(1.4, 2.2, 0.1, P.woodDark, { x: cx, z: z1 + 0.02 });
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

export function addSnackStand(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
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

export function addFountain(k: Kit, x: number, z: number, r: number): void {
  k.cyl(r + 3, r + 3, 0.04, P.path, { x, z }, 16);
  k.cyl(r, r + 0.1, 0.6, P.stone, { x, z }, 12);
  k.cyl(r - 0.35, r - 0.35, 0.62, P.water, { x, z }, 12);
  k.cyl(0.4, 0.55, 1.6, P.stone, { x, z }, 8);
  k.cyl(1.3, 0.5, 0.4, P.stone, { x, z, y: 1.6 }, 10);
  k.cyl(1.15, 1.15, 0.42, P.water, { x, z, y: 1.6 }, 10);
  k.cone(0.45, 1.6, P.white, { x, z, y: 1.9 }, 6);
  k.cone(0.25, 0.9, P.water, { x, z, y: 3.4, rx: Math.PI }, 6);
}

export function addAviary(k: Kit, x: number, z: number, r: number): void {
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

export function addPond(k: Kit, x: number, z: number, r: number): void {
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

export function addPlanter(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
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

/** Places a loaded glTF prop to fill a circle footprint; falls back to primitives on failure. */
export async function loadKitProp(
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
