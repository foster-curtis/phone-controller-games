// dev/card.html (dev only; catalog/README in packages/catalog): renders the catalog card art from the
// game's own 3D art. A staged chase on the 4-keeper zoo's plaza (the monkey bolting away from the
// fountain, one keeper mid-dive, one running), the wordmark composited on top, 1200×630. Publishes JPEG and WebP data URLs
// on `window.__card`; `node scripts/render-card.mjs` saves them as catalog/card.jpg and share.webp.
// Params (for framing tweaks): `cam=x,y,z`, `look=x,y,z`, `t=seconds` (animation phase).
import * as THREE from 'three';
import wordmarkUrl from '../../brand/wordmark.svg?url';
import { BALANCE, ticks } from '../content/balance';
import { mapById } from '../content/maps';
import { World } from '../shared/render/world';
import { heightAt, yawOf } from '../shared/sim/geom';
import { toZooMap } from '../shared/sim/map';
import { createSim, snapshot, type SimState } from '../shared/sim/sim';
import { theme } from '../shared/theme';

const W = 1200;
const H = 630;
const q = new URLSearchParams(location.search);
const vec = (key: string, fallback: [number, number, number]) => {
  const v = q.get(key)?.split(',').map(Number);
  return v?.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : fallback;
};

const ZOO = toZooMap(mapById('zoo-r4')!);
/** The chase spot on the plaza, just south of the fountain; the staging below is relative to it. */
const ORIGIN = { x: ZOO.def.plaza.center.x, z: ZOO.def.plaza.center.z + 5.6 };

function stage(): SimState {
  const s = snapshot(createSim(ZOO, 2).state);
  s.tick = ticks(10);
  const run = BALANCE.runSpeed;
  const at = (x: number, z: number) => ({ x: ORIGIN.x + x, z: ORIGIN.z + z });
  const head = (from: { x: number; z: number }, to: { x: number; z: number }) =>
    yawOf({ x: to.x - from.x, z: to.z - from.z });
  // The monkey bolts south-east, away from the fountain, toward the camera.
  s.monkey.pos = at(0, 0);
  s.monkey.vel = { x: run * 0.45, z: run * 0.9 };
  s.monkey.facing = yawOf(s.monkey.vel);
  // Keeper 1 leaps after it with the net out ahead; keeper 2 cuts in from the east.
  const [k1, k2] = s.keepers;
  k1!.pos = at(-0.4, -3.1);
  k1!.facing = head(k1!.pos, s.monkey.pos);
  k1!.mode = 'dive';
  k1!.modeStart = s.tick - Math.round(ticks(BALANCE.diveS) * 0.42);
  k2!.pos = at(3.3, -1.3);
  k2!.vel = { x: -run * 0.7, z: run * 0.6 };
  k2!.facing = head(k2!.pos, s.monkey.pos);
  return s;
}

async function main(): Promise<void> {
  document.body.style.margin = '0';
  document.body.style.background = theme.color.background.hex;
  const gl = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas: gl,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const seed = Number(q.get('seed') ?? 1);
  const world = new World(ZOO, 2, { shadows: true, far: 90, seed });
  await world.zoo.ready;
  const state = stage();
  // Advance the run cycles to a stride where legs are apart.
  const t = Number(q.get('t') ?? 0.42);
  for (let i = 0; i <= 30; i++) world.update(state, state, 1, (t * i) / 30);

  const camera = new THREE.PerspectiveCamera(42, W / H, 0.2, 90);
  const floor = heightAt(ZOO, ORIGIN.x, ORIGIN.z);
  camera.position.set(...vec('cam', [ORIGIN.x + 1.6, floor + 2.2, ORIGIN.z + 4.9]));
  camera.lookAt(new THREE.Vector3(...vec('look', [ORIGIN.x - 0.2, floor + 1, ORIGIN.z - 1.1])));
  renderer.render(world.scene, camera);

  // Composite: the render, a soft ink wash on the left for contrast, then the wordmark.
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const g = out.getContext('2d')!;
  g.drawImage(gl, 0, 0);
  const wash = g.createLinearGradient(0, 0, W * 0.6, 0);
  const ink = theme.translucent.scrim;
  wash.addColorStop(0, `rgba(10, 11, 13, ${ink.alpha * 0.75})`);
  wash.addColorStop(1, 'rgba(10, 11, 13, 0)');
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
  const mark = new Image();
  mark.src = wordmarkUrl;
  await mark.decode();
  const mw = 560;
  const mh = (mw * 92) / 340;
  g.drawImage(mark, 48, 48, mw, mh);

  out.style.display = 'block';
  document.body.append(out);
  (window as unknown as { __card: unknown }).__card = {
    jpg: out.toDataURL('image/jpeg', 0.88),
    webp: out.toDataURL('image/webp', 0.8),
  };
  document.body.dataset.ready = '1';
}

void main();
