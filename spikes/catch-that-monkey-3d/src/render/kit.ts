// Low-poly kit: primitives with a flat color baked into vertex colors, merged into one geometry per
// object so the whole static zoo is a handful of draw calls. One shared flat-shaded Lambert
// material renders all of it (the toy look, SPEC §6.0: faceted shapes, flat bright colors).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PALETTE = {
  sky: 0xbfe6ff,
  sand: 0xf3dca6,
  path: 0xe9c98a,
  grass: 0x8fd16a,
  grassDark: 0x6fbf4f,
  hedge: 0x4f9f3c,
  hedgeLight: 0x62b84b,
  wood: 0xb9783f,
  woodDark: 0x8a5428,
  stone: 0xc9b9a0,
  stoneDark: 0xa8957a,
  water: 0x4fb7e8,
  waterDeep: 0x2f8fd0,
  white: 0xffffff,
  black: 0x222222,
  red: 0xe8423a,
  green: 0x3fbf4f,
  yellow: 0xffd23f,
  pink: 0xff8fb8,
  pinkDark: 0xe8638f,
  teal: 0x3cc7c0,
  roof: 0xff6b5b,
  leaf: 0x5cc04a,
  leafDark: 0x3f9a35,
  vine: 0x3fae3a,
  vineLight: 0x8be05a,
  // Monkey
  fur: 0x9a5a2c,
  furDark: 0x7a4220,
  face: 0xf5c99a,
  mouth: 0x5a1e14,
  gold: 0xffc83a,
  // Keeper
  shirt: 0xd8c08a,
  trousers: 0x3a4f6e,
  skin: 0xf2c29a,
  boot: 0x5a3a22,
  shirtDark: 0xb9a06a,
  hair: 0x5a3a24,
  lips: 0xd27a6e,
  // Gates (brand kit: slate with a brass padlock)
  gate: 0x4a5563,
  gateLight: 0x6b7787,
  padlock: 0xffc83a,
  // Landmarks (brand kit)
  giftShop: 0x8e6cc8,
} as const;

/** Player colors from the brand kit (SPEC §6.0, decision #60): cobalt, crimson, berry, sky, rose. */
export const PLAYER_COLORS = ['#2f63c4', '#c23b3b', '#a8327f', '#7cc4f2', '#f2a0b8'] as const;
export const PLAYER_NAMES = ['Sam', 'Robin', 'Jo', 'Kai', 'Ava'] as const;

export const flatMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  flatShading: true,
});

const tmpColor = new THREE.Color();

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  s?: number;
}

/** Collects colored primitives, then merges them into one geometry. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, at: Place = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YXZ'),
      ),
      new THREE.Vector3(
        (at.sx ?? 1) * (at.s ?? 1),
        (at.sy ?? 1) * (at.s ?? 1),
        (at.sz ?? 1) * (at.s ?? 1),
      ),
    );
    g.applyMatrix4(m);
    tmpColor.setHex(color);
    const n = g.attributes.position!.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  /** Box sitting on y = 0 (handy for buildings). */
  box(w: number, h: number, d: number, color: number, at: Place = {}): this {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, color, at);
  }

  /** Cylinder sitting on y = 0. */
  cyl(rTop: number, rBottom: number, h: number, color: number, at: Place = {}, segs = 8): this {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, segs);
    g.translate(0, h / 2, 0);
    return this.add(g, color, at);
  }

  /** Cone sitting on y = 0. */
  cone(r: number, h: number, color: number, at: Place = {}, segs = 8): this {
    const g = new THREE.ConeGeometry(r, h, segs);
    g.translate(0, h / 2, 0);
    return this.add(g, color, at);
  }

  ball(r: number, color: number, at: Place = {}, detail = 1): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, at);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!merged) throw new Error('Kit.build: nothing to merge');
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return merged;
  }

  mesh(material: THREE.Material = flatMaterial): THREE.Mesh {
    return new THREE.Mesh(this.build(), material);
  }
}

/** A see-through open-mesh net texture (SPEC §6.9: the monkey must show through the net). */
let netTexture: THREE.CanvasTexture | null = null;
export function netMaterial(): THREE.MeshLambertMaterial {
  if (!netTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(64, 64);
    g.moveTo(64, 0);
    g.lineTo(0, 64);
    g.stroke();
    netTexture = new THREE.CanvasTexture(c);
    netTexture.wrapS = netTexture.wrapT = THREE.RepeatWrapping;
    netTexture.repeat.set(6, 3);
    netTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshLambertMaterial({
    map: netTexture,
    color: 0xfff6e0,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
}

/** Soft dark disc under a character when real shadows are off. */
let blobTexture: THREE.CanvasTexture | null = null;
export function blobShadow(radius: number): THREE.Mesh {
  if (!blobTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blobTexture = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2.4, radius * 2.4),
    new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}
