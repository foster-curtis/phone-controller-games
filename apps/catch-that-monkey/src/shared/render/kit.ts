// Low-poly kit: primitives with a flat color baked into vertex colors, merged into one geometry per
// object so the whole static zoo is a handful of draw calls. One shared flat-shaded Lambert
// material renders all of it (the toy look, SPEC §6.0: faceted shapes, flat bright colors).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLAYER_COLOR_IDS, theme } from '../theme';

// Scene colors. Named zoo, monkey and keeper colors come from the brand kit's tokens (theme.ts mirrors
// brand.css, SPEC §6.0); the rest are the spike's generic accents, kept as the art passes left them.
const { zoo, monkey, keeper } = theme;
export const PALETTE = {
  sky: zoo.sky.num,
  sand: zoo.sand.num,
  path: zoo.path.num,
  pathEdge: zoo.pathEdge.num,
  grass: zoo.grass.num,
  grassDark: zoo.grassDark.num,
  hedge: zoo.hedge.num,
  hedgeLight: zoo.hedgeLight.num,
  wood: zoo.wood.num,
  woodDark: zoo.woodDark.num,
  stone: zoo.stone.num,
  stoneDark: zoo.stoneDark.num,
  water: zoo.water.num,
  waterDeep: zoo.waterDeep.num,
  white: 0xffffff,
  black: 0x222222,
  red: 0xe8423a,
  green: 0x3fbf4f,
  yellow: 0xffd23f,
  pink: 0xff8fb8,
  pinkDark: 0xe8638f,
  teal: 0x3cc7c0,
  roof: zoo.roof.num,
  leaf: zoo.foliage.num,
  leafDark: zoo.foliageDark.num,
  vine: zoo.vine.num,
  vineLight: zoo.vineLight.num,
  // Monkey
  fur: monkey.fur.num,
  furDark: monkey.furDark.num,
  face: monkey.face.num,
  mouth: monkey.mouth.num,
  gold: 0xffc83a,
  // Keeper
  shirt: keeper.shirt.num,
  trousers: keeper.trousers.num,
  skin: keeper.skin.num,
  boot: keeper.boot.num,
  shirtDark: keeper.shirtDark.num,
  hair: 0x5a3a24,
  lips: 0xd27a6e,
  net: keeper.net.num,
  // Gates (brand kit: slate with a brass padlock)
  gate: zoo.gate.num,
  gateLight: zoo.gateLight.num,
  padlock: zoo.padlock.num,
  // Landmarks (brand kit)
  giftShop: zoo.giftShop.num,
} as const;

/** Player colors from the brand kit (SPEC §6.0, decision #60): cobalt, crimson, berry, sky, rose. */
export const PLAYER_COLORS = PLAYER_COLOR_IDS.map((id) => theme.players[id].fill.hex);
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

function placeMatrix(at: Place): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YXZ')),
    new THREE.Vector3(
      (at.sx ?? 1) * (at.s ?? 1),
      (at.sy ?? 1) * (at.s ?? 1),
      (at.sz ?? 1) * (at.s ?? 1),
    ),
  );
}

/** Collects colored primitives, then merges them into one geometry. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, at: Place = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    g.applyMatrix4(placeMatrix(at));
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

  /** An already colored geometry (another kit's, or a GeoBuilder's), placed as one piece. */
  raw(geo: THREE.BufferGeometry, at: Place = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes))
      if (name !== 'position' && name !== 'color') g.deleteAttribute(name);
    g.applyMatrix4(placeMatrix(at));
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
    netTexture.repeat.set(9, 4);
    netTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshLambertMaterial({
    map: netTexture,
    color: PALETTE.net,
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
