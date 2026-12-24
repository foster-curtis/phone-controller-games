// Camera lab `/camlab` (BUILD_PLAN CTM3, checkpoint C2; SPEC §6.12, §6.13, §12.1 known issues,
// §12.11): a local sim on the test zoo with bot opponents and one follow camera, to try the steering
// and occlusion modes by feel. `?view=tv` is one keeper's quadrant at the real split-screen aspect
// (keyboard or gamepad); `?view=phone` is the monkey's full-screen view at phone aspect with the touch
// joystick. `?steer=chase|live|frozen|fixed`, `?occlusion=` (the first of each in the HUD is the game's; the
// old steering modes bring back the lagging camera they were made for), `?keepers=2|3|4`,
// `?bots=0`, `?seed=`, `?map=<registry id>` (CTMR4: default `zoo-r4` once registered, the v2
// fixture before; the camera clamps to the terrain and blocks are culled per camera). No relay, no round machine: a round restarts a few seconds after it ends.
// `window.__camlab` exposes counters for e2e.
import { createFixedStep } from '@pcg/game-kit';
import * as THREE from 'three';
import { BALANCE, TICK_S } from '../content/balance';
import { allMaps, DEBUG_MAPS } from '../content/maps';
import { createSteering, STEER_MODES, steerYaw } from '../shared/input/steering';
import { BlockCuller } from '../shared/render/blockout';
import {
  BlockerIndex,
  FollowCam,
  LAG_FOLLOW,
  Occlusion,
  OCCLUSION_MODES,
  PHONE_RIG,
  TV_RIG,
} from '../shared/render/cameras';
import { World } from '../shared/render/world';
import { createBots, type Bots } from '../shared/sim/bots';
import { IDLE, createSim, snapshot, type Sim, type SimState } from '../shared/sim/sim';
import { toZooMap } from '../shared/sim/map';
import '../styles/brand.css';
import './camlab.css';
import {
  camlabMap,
  camlabSearch,
  parseCamlabParams,
  phoneViewSize,
  tvViewSize,
  type CamlabParams,
} from './params';
import { createKeyboardPadInput, createTouchInput, mergeInputs, type LabInput } from './input';

/** Seconds a finished round stays on screen before the lab starts another. */
const RESTART_S = 3;
/** TV far plane (m), as the title scene and the spike's TV default. */
const TV_FAR = 70;

export interface CamlabHooks {
  params: CamlabParams;
  frames: number;
  /** Last frame's renderer counters. */
  calls: number;
  triangles: number;
  /** The map in play. */
  map: string;
  /** The player's character on the ground (`y`: its height). */
  player: { x: number; z: number; y: number };
  /** Camera height over the ground under it, and the terrain clamp's lift (m). */
  camClearance: number;
  clampLift: number;
  /** Blocks drawn this frame, of all of them (per-camera culling). */
  blocksDrawn: number;
  blocks: number;
  /** Camera distance from the pivot now, and what the rig wants. */
  camDistance: number;
  rigDistance: number;
  faded: number;
  cameraYaw: number;
  basis: number;
  /** The drawn character's facing: with `steer=chase` the camera's yaw equals it. */
  facing: number;
  rounds: number;
  /** Puts the player's character somewhere and snaps the camera behind it. */
  place(x: number, z: number, facing: number): void;
}

declare global {
  interface Window {
    __camlab?: CamlabHooks;
  }
}

const params = parseCamlabParams(location.search);
const isTv = params.view === 'tv';
const root = document.getElementById('camlab') ?? document.body;
root.dataset['view'] = params.view;

const stage = document.createElement('div');
stage.className = 'camlab-stage';
const frame = document.createElement('div');
frame.className = 'camlab-frame';
stage.append(frame);
root.append(stage);

const hud = document.createElement('div');
hud.className = 'camlab-hud';
root.append(hud);

function allMapIds(): string[] {
  const ids = [...allMaps(), ...DEBUG_MAPS].map((m) => m.id);
  return [...new Set(ids)];
}

function modeLinks(label: string, key: keyof CamlabParams, options: readonly string[]): string {
  const links = options
    .map((o) => {
      const on = String(params[key]) === o;
      const href = camlabSearch(params, { [key]: key === 'keepers' ? Number(o) : o });
      return on ? `<b>${o}</b>` : `<a href="${href}">${o}</a>`;
    })
    .join(' · ');
  return `<div><span class="camlab-label">${label}</span> ${links}</div>`;
}

hud.innerHTML = [
  `<div class="camlab-title">Camera lab</div>`,
  modeLinks('view', 'view', ['tv', 'phone']),
  modeLinks('steer', 'steer', STEER_MODES),
  modeLinks('occlusion', 'occlusion', OCCLUSION_MODES),
  isTv ? modeLinks('keepers', 'keepers', ['2', '3', '4']) : '',
  modeLinks('map', 'map', allMapIds()),
  `<div class="camlab-help">${
    isTv
      ? 'WASD / arrows or a gamepad stick to run, Space / A to dive'
      : 'Joystick (or WASD) to run'
  }</div>`,
  `<div class="camlab-stats" data-stats></div>`,
].join('');
const statsEl = hud.querySelector<HTMLElement>('[data-stats]')!;
// Tap the title to fold the HUD away (it starts folded on a phone, over the live view).
const title = hud.querySelector<HTMLElement>('.camlab-title')!;
title.addEventListener('click', () => hud.classList.toggle('collapsed'));
if (!isTv && window.matchMedia('(pointer: coarse)').matches) hud.classList.add('collapsed');

let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  console.warn('Camera lab: no WebGL', e);
  frame.textContent = 'This browser has no WebGL, so the camera lab cannot run.';
  throw e;
}
const pixelRatio = isTv ? BALANCE.tvPixelRatio : BALANCE.phonePixelRatio;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
const shadows = isTv ? BALANCE.tvShadows : BALANCE.phoneShadows;
renderer.shadowMap.enabled = shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.domElement.className = 'camlab-gl';
frame.append(renderer.domElement);

// Input: the keyboard and a gamepad always; the touch joystick on the phone view.
let input: LabInput = createKeyboardPadInput();
if (!isTv) {
  const zone = document.createElement('div');
  zone.className = 'camlab-stick-zone';
  frame.append(zone);
  input = mergeInputs(input, createTouchInput(zone));
}

// The world: the `?map=` zoo; the player is keeper 0 (TV) or the monkey (phone).
const zooMap = toZooMap(camlabMap(params));
const keeperCount = isTv ? params.keepers : 4;
const far = isTv ? TV_FAR : BALANCE.phoneDrawDistanceM;
const world = new World(zooMap, keeperCount, { shadows, far, seed: params.seed });
const fixedCam = params.steer === 'fixed';
const rig = isTv ? TV_RIG : PHONE_RIG;
const cam = new FollowCam(rig, fixedCam, far, 0);
cam.mode = params.steer === 'chase' ? 'locked' : 'lag';
cam.lag = LAG_FOLLOW[isTv ? 'tv' : 'phone'];
cam.ground = world.ground;
cam.occlusion = new Occlusion(new BlockerIndex(world.zoo.blockers, world.ground), {
  mode: params.occlusion,
  minDist: rig.minDist,
});
const culler = new BlockCuller(world.zoo.blocks.values());
BlockCuller.setupCamera(cam.camera, 0);
const steering = createSteering(cam.yaw, { mode: params.steer });

let sim: Sim;
let bots: Bots | null;
let prev: SimState;
let rounds = 0;
let endedAt = -1;

function newRound(): void {
  sim = createSim(zooMap, keeperCount);
  // No round machine here: the chase starts at once.
  sim.startChase();
  bots = params.bots
    ? createBots(sim, {
        script: 'play',
        humanMonkey: !isTv,
        humanKeepers: isTv ? [0] : [],
        seed: params.seed + rounds,
      })
    : null;
  prev = snapshot(sim.state);
  rounds++;
  endedAt = -1;
  const me = isTv ? sim.state.keepers[0]! : sim.state.monkey;
  snapBehind(me);
}

function snapBehind(me: { pos: { x: number; z: number }; facing: number }): void {
  const target = new THREE.Vector3(me.pos.x, world.ground(me.pos.x, me.pos.z), me.pos.z);
  cam.snapTo(target, fixedCam ? Math.PI : me.facing);
  steering.reset(steerYaw(steering, me.facing, cam.yaw));
}
newRound();

const resize = () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fill = !isTv && window.matchMedia('(pointer: coarse)').matches;
  const size = isTv ? tvViewSize(w, h, params.keepers) : phoneViewSize(w, h, fill);
  frame.style.width = `${size.w}px`;
  frame.style.height = `${size.h}px`;
  renderer.setSize(size.w, size.h);
  cam.setAspect(size.w / Math.max(1, size.h));
};
resize();
window.addEventListener('resize', resize);
// Shader warm-up (SPEC §12.8): the see-through blocker material compiles now, not at the first fade.
renderer.compile(world.scene, cam.camera);

const loop = createFixedStep({ stepMs: 1000 / BALANCE.tickHz });
let button = false;
const hooks: CamlabHooks = {
  params,
  frames: 0,
  calls: 0,
  triangles: 0,
  map: zooMap.id,
  player: { x: 0, z: 0, y: 0 },
  camClearance: 0,
  clampLift: 0,
  blocksDrawn: 0,
  blocks: culler.count,
  camDistance: 0,
  rigDistance: 0,
  faded: 0,
  cameraYaw: 0,
  basis: 0,
  facing: 0,
  rounds: 0,
  place(x, z, facing) {
    const me = isTv ? sim.state.keepers[0]! : sim.state.monkey;
    Object.assign(me, { pos: { x, z }, vel: { x: 0, z: 0 }, cmd: { x: 0, z: 0 }, facing });
    prev = snapshot(sim.state);
    snapBehind(me);
  },
};
window.__camlab = hooks;

function step(): void {
  // Steering runs with the sim's tick, as in the game, so the turn rate ignores the frame rate.
  const me = isTv ? sim.state.keepers[0]! : sim.state.monkey;
  const steered = steering.update(input.stick(), steerYaw(steering, me.facing, cam.yaw), TICK_S);
  const human = { x: steered.x, z: steered.z, button };
  const inputs = {
    monkey: isTv ? IDLE : human,
    keepers: sim.state.keepers.map((_, i) => (isTv && i === 0 ? human : IDLE)),
  };
  bots?.fill(inputs);
  prev = snapshot(sim.state);
  sim.step(inputs);
}

const start = performance.now();
let last = start;
const tmp = new THREE.Vector3();
let statsAt = 0;

function frameLoop(now: number): void {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  const t = (now - start) / 1000;

  button = input.button();
  const { alpha } = loop.advance(dt * 1000, step);

  world.update(prev, sim.state, alpha, t);
  const view = isTv ? world.keeperViews[0]! : world.monkeyView;
  tmp.copy(view.pos);
  cam.update(tmp, view.facing, view.speed, dt);
  cam.occlusion?.prepareRender(cam.camera);
  const blocksDrawn = culler.update(0, cam.camera.position, far);
  renderer.render(world.scene, cam.camera);

  if (sim.state.phase !== 'chase') {
    if (endedAt < 0) endedAt = t;
    else if (t - endedAt > RESTART_S) newRound();
  }

  const occ = cam.occlusion!;
  hooks.frames++;
  hooks.calls = renderer.info.render.calls;
  hooks.triangles = renderer.info.render.triangles;
  hooks.player = { x: view.pos.x, z: view.pos.z, y: view.pos.y };
  const cp = cam.camera.position;
  hooks.camClearance = cp.y - world.ground(cp.x, cp.z);
  hooks.clampLift = cam.clampLift;
  hooks.blocksDrawn = blocksDrawn;
  hooks.camDistance = occ.distance;
  hooks.rigDistance = occ.rigDistance;
  hooks.faded = occ.faded.size;
  hooks.cameraYaw = cam.yaw;
  hooks.facing = view.facing;
  hooks.basis = steering.state.basis;
  hooks.rounds = rounds;
  if (now - statsAt > 250) {
    statsAt = now;
    const deg = (r: number) => Math.round((r * 180) / Math.PI);
    statsEl.textContent =
      `${hooks.calls} draw calls · ${(hooks.triangles / 1000).toFixed(1)}k tris · ` +
      `blocks ${hooks.blocksDrawn}/${hooks.blocks} · ` +
      `cam ${occ.distance.toFixed(1)}/${occ.rigDistance.toFixed(1)} m · faded ${hooks.faded} · ` +
      `yaw ${deg(cam.yaw)}° basis ${deg(steering.state.basis)}°` +
      (steering.state.held ? ' (held)' : '');
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);
