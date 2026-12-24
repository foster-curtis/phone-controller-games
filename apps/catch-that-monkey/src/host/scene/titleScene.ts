// TV title / lobby backdrop (SPEC §6.12, §6.17, §6.5): the plaza of `zoo-r3` rendered live in
// three.js behind the DOM lobby (through the art boundary's `createZooModel`, inside `World`), with a
// slow orbiting camera, the monkey idling on the plaza south of the fountain and two keepers idling
// nearby. A staged sim snapshot, never stepped: no game logic runs here. Until CTMR1 lands the
// registry has no `zoo-r3`, so the fixture stands in (grey blocks until CTMR4's block-out).
import * as THREE from 'three';
import { FIXTURE_MAP, mapById } from '../../content/maps';
import { yawOf } from '../../shared/sim/geom';
import { toZooMap } from '../../shared/sim/map';
import { createSim, snapshot, type SimState } from '../../shared/sim/sim';
import { World } from '../../shared/render/world';

/** Orbit: one lap in this many seconds, around the characters on the plaza. */
const ORBIT_S = 120;
const ORBIT_RADIUS = 13;
const ORBIT_HEIGHT = 4.5;
/** The camera aims this high above the characters, so they sit in the lower band of the TV, below
 * the lobby cards (tv.css). */
const AIM_HEIGHT = 4.6;
/** Far plane (m), as the spike's TV default. */
const FAR = 70;
/** Pixel-ratio cap, as the spike's TV default (couch distance; §12.1). */
const MAX_DPR = 1.5;
/** Fixed seed: the keepers' looks are the same every time. */
const SEED = 1;

export interface TitleScene {
  /** Frames rendered so far (e2e and `window.__pcg`). */
  stats(): { frames: number; calls: number; triangles: number };
  /** Stops drawing while something opaque covers the scene (the title art). */
  setCovered(covered: boolean): void;
  destroy(): void;
}

/** The title map: `zoo-r3`'s plaza (§6.5), the fixture until the generated maps are registered. */
const TITLE_MAP_ID = 'zoo-r3';
const ZOO = toZooMap(mapById(TITLE_MAP_ID) ?? FIXTURE_MAP);

const PLAZA_Y = ZOO.def.plaza.height;

/** The plaza point the scene centres on: just south of the fountain. */
const SPOT = {
  x: ZOO.def.plaza.center.x,
  z: ZOO.def.plaza.center.z + ZOO.def.plaza.fountainRadius + 1,
};

/** The monkey on the plaza, two keepers a few meters off, all facing it. */
function stage(): SimState {
  const state = snapshot(createSim(ZOO, 2).state);
  const monkey = { x: SPOT.x, z: SPOT.z + 1.6 };
  state.monkey.pos = monkey;
  state.monkey.facing = yawOf({ x: 0, z: 1 });
  const spots = [
    { x: SPOT.x - 3.4, z: SPOT.z + 4.4 },
    { x: SPOT.x + 3.8, z: SPOT.z + 4 },
  ];
  state.keepers.forEach((k, i) => {
    k.pos = spots[i]!;
    k.facing = yawOf({ x: monkey.x - k.pos.x, z: monkey.z - k.pos.z });
  });
  return state;
}

/** Mounts the canvas into `parent`. Throws if WebGL is unavailable (the caller falls back). */
export function createTitleScene(parent: HTMLElement): TitleScene {
  const canvas = document.createElement('canvas');
  canvas.className = 'tv-gl';
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  parent.append(canvas);

  const world = new World(ZOO, 2, { shadows: true, far: FAR, seed: SEED });
  const state = stage();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.2, FAR);
  const center = new THREE.Vector3(SPOT.x, PLAZA_Y, SPOT.z + 2.8);
  const aim = center.clone().setY(PLAZA_Y + AIM_HEIGHT);

  let frames = 0;
  let raf = 0;
  const start = performance.now();
  const resize = () => {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  let covered = false;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // A few frames are always drawn, so there is a picture before the title art has loaded.
    if (covered && frames >= 3) return;
    const t = (now - start) / 1000;
    // Start south-east of the spot so the first frame shows the monkey's face.
    const a = Math.PI * 0.3 + (t / ORBIT_S) * Math.PI * 2;
    camera.position.set(
      center.x + Math.cos(a) * ORBIT_RADIUS,
      PLAZA_Y + ORBIT_HEIGHT,
      center.z + Math.sin(a) * ORBIT_RADIUS,
    );
    camera.lookAt(aim);
    world.update(state, state, 1, t);
    renderer.render(world.scene, camera);
    frames++;
  };
  raf = requestAnimationFrame(frame);

  return {
    setCovered(c) {
      covered = c;
    },
    stats: () => ({
      frames,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      renderer.dispose();
      canvas.remove();
    },
  };
}
