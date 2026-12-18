// TV title / lobby backdrop (SPEC §6.12, §6.17): the spike's test zoo rendered live in three.js
// behind the DOM lobby, with a slow orbiting camera, the monkey idling outside its enclosure door
// and two keepers idling nearby. A staged sim snapshot, never stepped: no game logic runs here.
// Setup shell; the build replaces the test zoo with the real maps and adds the escape intro.
import * as THREE from 'three';
import { generateLayout } from '../../shared/sim/layout';
import { yawOf } from '../../shared/sim/geom';
import { createSim, snapshot, type SimState } from '../../shared/sim/sim';
import { TEST_ZOO } from '../../shared/sim/zoo';
import { World } from '../../shared/render/world';

/** Orbit: one lap in this many seconds, around the characters by the enclosure door. */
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
/** Fixed seed: the title zoo's gates and vines are the same every time. */
const SEED = 1;

export interface TitleScene {
  /** Frames rendered so far (e2e and `window.__pcg`). */
  stats(): { frames: number; calls: number; triangles: number };
  destroy(): void;
}

/** The monkey just outside the enclosure door, two keepers a few meters off, all facing it. */
function stage(): SimState {
  const layout = generateLayout(TEST_ZOO, SEED);
  const state = snapshot(createSim(TEST_ZOO, layout, 2).state);
  const door = TEST_ZOO.enclosure.door;
  const monkey = { x: door.x, z: door.z + 2.2 };
  state.monkey.pos = monkey;
  state.monkey.facing = yawOf({ x: 0, z: 1 });
  const spots = [
    { x: door.x - 3.4, z: door.z + 5.6 },
    { x: door.x + 3.8, z: door.z + 5.2 },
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

  const layout = generateLayout(TEST_ZOO, SEED);
  const world = new World(TEST_ZOO, layout, 2, { shadows: true, far: FAR });
  const state = stage();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.2, FAR);
  const door = TEST_ZOO.enclosure.door;
  const center = new THREE.Vector3(door.x, 0, door.z + 3.6);
  const aim = center.clone().setY(AIM_HEIGHT);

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

  const frame = (now: number) => {
    const t = (now - start) / 1000;
    // Start south-east of the door so the first frame shows the monkey's face.
    const a = Math.PI * 0.3 + (t / ORBIT_S) * Math.PI * 2;
    camera.position.set(
      center.x + Math.cos(a) * ORBIT_RADIUS,
      ORBIT_HEIGHT,
      center.z + Math.sin(a) * ORBIT_RADIUS,
    );
    camera.lookAt(aim);
    world.update(state, state, 1, t);
    renderer.render(world.scene, camera);
    frames++;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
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
