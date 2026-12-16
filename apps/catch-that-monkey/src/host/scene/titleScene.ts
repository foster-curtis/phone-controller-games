// TV title / lobby backdrop (SPEC §6.12, §6.17): the v2 fixture map rendered live in three.js
// behind the DOM lobby, with a slow orbiting camera, the monkey idling on the plaza south of the
// fountain and two keepers idling nearby. A staged sim snapshot, never stepped: no game logic runs
// here. CTMR0 placeholder; the rev 7 build swaps in the real maps and adds the escape intro.
import * as THREE from 'three';
import { yawOf } from '../../shared/sim/geom';
import { createSim, snapshot, type SimState } from '../../shared/sim/sim';
import { FIXTURE_ZOO } from '../../shared/sim/zoo';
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
  destroy(): void;
}

/** The plaza point the scene centres on: south of the fountain. */
const SPOT = { x: FIXTURE_ZOO.def.plaza.center.x, z: FIXTURE_ZOO.def.plaza.center.z + 2.5 };

/** The monkey on the plaza, two keepers a few meters off, all facing it. */
function stage(): SimState {
  const state = snapshot(createSim(FIXTURE_ZOO, 2).state);
  const monkey = { x: SPOT.x, z: SPOT.z + 2.2 };
  state.monkey.pos = monkey;
  state.monkey.facing = yawOf({ x: 0, z: 1 });
  const spots = [
    { x: SPOT.x - 3.4, z: SPOT.z + 5.6 },
    { x: SPOT.x + 3.8, z: SPOT.z + 5.2 },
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

  const world = new World(FIXTURE_ZOO, 2, { shadows: true, far: FAR, seed: SEED });
  const state = stage();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.2, FAR);
  const center = new THREE.Vector3(SPOT.x, 0, SPOT.z + 3.6);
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
    // Start south-east of the spot so the first frame shows the monkey's face.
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
