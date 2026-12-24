// The monkey's phone scene (SPEC §2, §3, §5, §6.7, §6.8, §6.13 monkey screen, §12.5, §12.8): the
// lazily loaded chunk. The whole screen is the live third-person view (the shared World, one
// PHONE_RIG follow camera), with the joystick on the left and no buttons (the monkey only steers,
// §6.8), the round timer along the top and the overview map in the top-right corner with the monkey-face icon. The monkey is predicted with the same sim the host runs
// (./predict.ts); keepers are interpolated from the snapshot stream. Inputs go out as world-space
// sticks with a `seq` (§12.6). Wake Lock, shader warm-up before the first frame, and
// `webglcontextlost` / `restored` (pause drawing, keep predicting, rebuild, resume). `debug`: the
// C1 overlay (RTT, snapshot rate and size, prediction error, FPS, frame p95, Copy).
import { createInputSender, createJoystick, createWakeLock } from '@pcg/controller-kit';
import { createFixedStep } from '@pcg/game-kit';
import * as THREE from 'three';
import { BALANCE, TICK_S } from '../../content/balance';
import { createSteering, steerYaw, wrapAngle } from '../../shared/input/steering';
import { isHostMsg, STICK_SCALE } from '../../shared/messages';
import { BlockCuller } from '../../shared/render/blockout';
import {
  BlockerIndex,
  clearFades,
  DEFAULT_OCCLUSION_MODE,
  FollowCam,
  Occlusion,
  PHONE_RIG,
} from '../../shared/render/cameras';
import { OverviewMap } from '../../shared/render/overview';
import { FrameMeter, gpuString } from '../../shared/render/perf';
import { World } from '../../shared/render/world';
import { createSim } from '../../shared/sim/sim';
import { theme, type PlayerColorId } from '../../shared/theme';
import { decodeSnapshot, wireBytes } from '../../shared/viewer/codec';
import { snapshotOf } from '../../shared/viewer/fromSim';
import { createInterpBuffer } from '../../shared/viewer/interp';
import type { InterpSample, RoundSetup, Snapshot } from '../../shared/viewer/types';
import { createDebugOverlay, p95 } from './debugOverlay';
import { displayState, formatClock, interpMonkey } from './display';
import { createMonkeyPredictor, roundWorld } from './predict';
import { createMonkeyShots } from './shots';
import { DEFAULT_QUALITY, describeQuality, type Quality } from './quality';
import './monkey.css';

/** What the scene needs of the relay client (net-client's ControllerClient fits). */
export interface MonkeyClient {
  send(data: unknown): void;
  onMessage(cb: (data: unknown) => void): () => void;
  getStats?(): { rttMs: number | null };
}

export interface MonkeySceneOptions {
  client: MonkeyClient;
  setup: RoundSetup;
  /** Client-side prediction (default on; `?predict=0` compares without it). */
  predict?: boolean;
  quality?: Quality;
  /** The `?debug=1` overlay. */
  debug?: boolean;
}

export interface MonkeySceneStats {
  /** The ending shot's label while the catch cam or dance is up (CTM12, additive), else null. */
  shot: string | null;
  frames: number;
  snapshots: number;
  snapHz: number;
  snapBytes: number;
  errorM: number;
  errorP95M: number;
  fps: number;
  frameP95Ms: number;
  rttMs: number | null;
  warmedUp: boolean;
  contextLost: boolean;
  predict: boolean;
  seq: number;
  tick: number;
  monkey: { x: number; z: number };
  /** The round's map id (§12.5 `RoundSetup.mapId`). */
  mapId: string;
  /** The drawn monkey's feet height (ground + lift) and the camera's height over the ground (m). */
  monkeyY: number;
  camClearance: number;
  /** Blocks drawn this frame / in the zoo (per-block culling). */
  blocksDrawn: number;
  blocks: number;
  /** The predicted monkey's slide id, or null. */
  slide: string | null;
}

export interface MonkeyScene {
  readonly root: HTMLElement;
  stats(): MonkeySceneStats;
  /** The debug overlay's text (Copy). */
  debugText(): string;
  destroy(): void;
}

const TICK_MS = 1000 / BALANCE.tickHz;
/** The debug overlay's snapshot rate window. */
const RATE_WINDOW_MS = 2000;
/** Inputs carry a page-wide counter, so a remounted scene (a new round) never reuses a `seq`. */
let seqCounter = 0;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

const colorHex = (id: string): string =>
  theme.players[id as PlayerColorId]?.fill.hex ?? theme.players.cobalt.fill.hex;

export function mountMonkeyScene(parent: HTMLElement, opts: MonkeySceneOptions): MonkeyScene {
  const { client, setup } = opts;
  const q = opts.quality ?? DEFAULT_QUALITY;
  const predict = opts.predict ?? true;
  const rw = roundWorld(setup);
  const keeperCount = setup.keepers.length;

  // ── DOM ──
  const root = h('div', 'monkey-scene');
  root.dataset.screen = 'monkey';
  const canvas = h('canvas', 'm-gl');
  const timer = h('div', 'm-timer');
  const mapEl = h('div', 'm-map');
  const zone = h('div', 'm-stick-zone');
  const banner = h('div', 'm-banner');
  banner.hidden = true;
  const lostEl = h('div', 'm-lost');
  lostEl.textContent = 'Reloading the zoo…';
  lostEl.hidden = true;
  root.append(canvas, timer, mapEl, zone, banner, lostEl);
  parent.append(root);

  // ── three.js ──
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
  renderer.setPixelRatio(dpr);
  if (q.shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const world = new World(rw.map, keeperCount, {
    shadows: q.shadows,
    far: q.far,
    keepers: setup.keepers.map((k) => ({ color: colorHex(k.color), look: k.look })),
    scripted: true,
  });
  const cam = new FollowCam(PHONE_RIG, false, q.far);
  // Terrain (CTMR4): the camera never dips under a ramp or a raised ring behind the monkey. Occlusion
  // and per-block culling as on the TV and in /camlab's phone view (§12.8).
  cam.ground = world.ground;
  cam.occlusion = new Occlusion(new BlockerIndex(world.zoo.blockers, world.ground), {
    mode: DEFAULT_OCCLUSION_MODE,
    minDist: PHONE_RIG.minDist,
  });
  const culler = new BlockCuller(world.zoo.blocks.values());
  BlockCuller.setupCamera(cam.camera, 0);
  const shots = createMonkeyShots(
    world,
    cam.camera,
    banner,
    setup.keepers.map((k) => k.color),
  );

  // The scene as it stands before the first snapshot: everyone on their spawn.
  const initial: Snapshot = snapshotOf(
    createSim(rw.map, keeperCount, { roundS: setup.roundTicks / BALANCE.tickHz }).state,
    { roundId: setup.roundId, ack: 0, tickMs: TICK_MS },
  );

  let overview: OverviewMap | null = null;
  function resize(): void {
    const w = root.clientWidth || window.innerWidth;
    const hgt = root.clientHeight || window.innerHeight;
    renderer.setSize(w, hgt, false);
    cam.setAspect(w / hgt);
    // About a quarter of the short side, top-right, clear of the controls (§6.7).
    overview = new OverviewMap(rw.map, {
      showMonkey: true,
      height: Math.round(Math.min(w, hgt) * BALANCE.overviewPhoneSize),
      translucent: false,
    });
    mapEl.replaceChildren(overview.canvas);
  }
  resize();
  window.addEventListener('resize', resize);

  /** Compiles every material in the scene, hidden objects too, so first sights don't hitch (§5). */
  let warmedUp = false;
  function warmUp(): void {
    const hidden: THREE.Object3D[] = [];
    world.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    renderer.compile(world.scene, cam.camera);
    for (const o of hidden) o.visible = false;
    warmedUp = true;
  }

  // ── Context loss (§12.8): stop drawing, keep predicting; three.js rebuilds its GPU state. ──
  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    lostEl.hidden = false;
  };
  const onRestored = () => {
    lost = false;
    lostEl.hidden = true;
    warmUp();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  // ── Input: joystick, keyboard (desktop and e2e); world-space sticks with a seq (§12.6) ──
  const sender = createInputSender(
    {
      layout: ['x', 'y', 'buttons', 'seq'] as const,
      analog: ['x', 'y', 'seq'] as const,
      buttons: { slot: 'buttons' },
      mode: { kind: 'onChange' },
    },
    (s) => client.send({ t: 'in', s }),
  );
  const joystick = createJoystick(zone, { onChange: () => undefined });
  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown') keys.add(e.code);
    else keys.delete(e.code);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  const wake = createWakeLock();
  void wake.request();

  // ── Viewer ──
  const predictor = predict ? createMonkeyPredictor(setup, rw) : null;
  const interp = createInterpBuffer({ delayMs: BALANCE.interpDelayMs, tickMs: TICK_MS });
  let snapshots = 0;
  let snapBytes = 0;
  let newestAt = 0;
  let goUntil = 0;
  /** Arrival times over the last RATE_WINDOW_MS, and the first ever (the rate's warm-up). */
  const arrivals: number[] = [];
  let firstArrival = -1;
  const unsubscribe = client.onMessage((data) => {
    if (!isHostMsg(data) || data.t !== 'snap') return;
    const s = decodeSnapshot(data.s);
    if (!s || s.roundId !== setup.roundId) return;
    const before = interp.newest();
    interp.push(s);
    if (interp.newest() !== s) return; // stale: older than the newest
    const now = performance.now();
    snapshots++;
    snapBytes = wireBytes(data.s);
    newestAt = now;
    arrivals.push(now);
    if (firstArrival < 0) firstArrival = now;
    predictor?.reconcile(s);
    if (before?.phase === 'headStart' && s.phase === 'chase') goUntil = now + 1000;
  });

  let seq = 0;
  const steering = createSteering(initial.monkey.facing);
  /** The monkey's last predicted tick (what it moved and turned), to draw between ticks. */
  const lastTick = { x: 0, z: 0, turn: 0 };

  /** Where the monkey faces, for steering: predicted, so the turn never waits for the relay. */
  function monkeyFacing(): number {
    const own = predictor?.sim()?.state.monkey.facing;
    if (own !== undefined) return own;
    // No prediction (`?predict=0`): snapshots lag, so a held stick turns on from its own heading.
    const host = interp.newest()?.monkey;
    return host && (host.move || !steering.state.held) ? host.facing : steering.state.basis;
  }

  function tickOnce(): void {
    const [jx, jy] = joystick.value();
    let sx = jx / STICK_SCALE;
    let sy = jy / STICK_SCALE; // screen y grows down, as `ScreenStick`
    const kx =
      (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
      (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const ky =
      (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) -
      (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
    if (kx || ky) {
      const l = Math.hypot(kx, ky);
      sx = kx / l;
      sy = ky / l;
    }
    // The keepers' steering, run here because the monkey's camera is here (§12.6).
    const yaw = steerYaw(steering, monkeyFacing(), cam.yaw);
    const w = steering.update({ x: sx, y: sy }, yaw, TICK_S);
    seq = ++seqCounter;
    const was = predictor?.sim()?.state.monkey;
    const from = was ? { ...was.pos, facing: was.facing } : null;
    predictor?.input({ x: w.x, z: w.z, button: false }, seq);
    const is = predictor?.sim()?.state.monkey;
    if (from && is) {
      lastTick.x = is.pos.x - from.x;
      lastTick.z = is.pos.z - from.z;
      lastTick.turn = wrapAngle(is.facing - from.facing);
    }
    const wire = (v: number) =>
      Math.max(-STICK_SCALE, Math.min(STICK_SCALE, Math.round(v * STICK_SCALE))) || 0;
    sender.update({ x: wire(w.x), y: wire(w.z), seq });
  }
  sender.start();

  // ── Frame ──
  const meter = new FrameMeter(180);
  const errors: number[] = [];
  const debug = opts.debug ? createDebugOverlay(root) : null;
  let frames = 0;
  let lastFrame = -1;
  let lastRender = -Infinity;
  let nextDebug = 0;
  let primed = false;
  let shotLabel: string | null = null;
  let blocksDrawn = 0;
  const loop = createFixedStep({ stepMs: TICK_MS, maxSteps: 8 });
  /** How far this frame is past the last tick, in ticks (0..1). */
  let alpha = 0;
  let raf = 0;

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const elapsed = lastFrame < 0 ? 0 : now - lastFrame;
    lastFrame = now;
    alpha = loop.advance(elapsed, tickOnce).alpha;
    if (lost) return;
    if (q.fps > 0 && now - lastRender < 1000 / q.fps - 2) return;
    const dt = Math.min(0.1, (now - lastRender) / 1000);
    lastRender = now;
    render(now, Number.isFinite(dt) ? dt : 0);
  }

  function render(now: number, dt: number): void {
    const newest = interp.newest() ?? initial;
    const sample: InterpSample = interp.sample(now) ?? { a: initial, b: initial, alpha: 0 };
    const renderTick = interp.newest() ? interp.renderTick(now) : initial.tick;
    const predicted = predictor?.sim() ? predictor.sample(now) : null;
    // Draw between the last two ticks: the camera is locked to the monkey, so whole ticks would
    // shake the zoo whenever a frame runs none or two of them.
    const behind = 1 - alpha;
    if (predicted) {
      predicted.pos.x -= lastTick.x * behind;
      predicted.pos.z -= lastTick.z * behind;
      predicted.facing -= lastTick.turn * behind;
    }
    const tick = predicted ? predictor!.tick() - behind : renderTick;
    const state = displayState({
      monkey: predicted ?? interpMonkey(sample),
      tick,
      sample,
      renderTick,
      newest,
      roundTicks: setup.roundTicks,
      map: rw.map,
    });
    world.update(state, state, 1, now / 1000);
    const mv = world.monkeyView;
    // After a catch or at time up, the whole screen is the shared full-screen shot (CTM12).
    shotLabel = shots.apply(state) ? (world.ending(state)?.shot.label ?? null) : null;
    if (!shotLabel) {
      if (!primed) {
        primed = true;
        cam.snapTo(mv.pos, mv.facing);
      } else cam.update(mv.pos, mv.facing, mv.speed, dt);
      cam.occlusion?.prepareRender(cam.camera);
    } else clearFades(); // the ending shot picks a clear angle: nothing is see-through
    blocksDrawn = culler.update(0, cam.camera.position, q.far);
    renderer.render(world.scene, cam.camera);
    frames++;
    root.dataset.frames = String(frames);
    meter.frame(now, renderer.info.render.calls, renderer.info.render.triangles);
    if (predictor) {
      errors.push(predictor.error());
      if (errors.length > 600) errors.shift();
    }

    // Timer strip: the snapshot's clock, run down locally since it arrived.
    const ended = newest.outcome !== null;
    const left = newest.clockMs - (ended || !interp.newest() ? 0 : now - newestAt);
    timer.textContent =
      now < goUntil
        ? 'GO!'
        : newest.phase === 'headStart'
          ? `Head start ${formatClock(left)}`
          : formatClock(left);
    timer.classList.toggle('low', !ended && newest.phase === 'chase' && left < 10_000);
    banner.hidden = !ended;
    if (ended) banner.textContent = newest.outcome === 'caught' ? 'Caught!' : "Time's up!";

    const m = state.monkey;
    overview?.draw(
      state.keepers.map((k, i) => ({ pos: k.pos, color: colorHex(setup.keepers[i]?.color ?? '') })),
      m.pos,
    );

    if (debug && now >= nextDebug) {
      nextDebug = now + 250;
      const s = stats();
      debug.update({
        rttMs: s.rttMs,
        snapHz: s.snapHz,
        snapBytes: s.snapBytes,
        errorM: s.errorM,
        errorP95M: s.errorP95M,
        fps: s.fps,
        frameP95Ms: s.frameP95Ms,
        extra: [
          predict
            ? `predict on · resyncs ${predictor!.snaps} · unacked ${predictor!.pending()}`
            : 'predict off',
          describeQuality(q, dpr),
          `${renderer.info.render.calls} draw calls · ${(renderer.info.render.triangles / 1000).toFixed(1)}k tris · blocks ${blocksDrawn}/${culler.count}`,
          `GPU ${gpuString(renderer)}`,
        ],
      });
    }
  }

  function stats(): MonkeySceneStats {
    const fs = meter.stats();
    // Snapshots per second over a fixed window (counting, not spacing: bursts after a slow frame
    // average out).
    const t = performance.now();
    while (arrivals.length && t - arrivals[0]! > RATE_WINDOW_MS) arrivals.shift();
    const span = firstArrival < 0 ? 0 : Math.min(RATE_WINDOW_MS, t - firstArrival);
    const newest = interp.newest();
    const pos = predictor?.sim()
      ? predictor.sim()!.state.monkey.pos
      : (newest ?? initial).monkey.pos;
    return {
      shot: shotLabel,
      frames,
      snapshots,
      snapHz: span >= 250 ? (arrivals.length * 1000) / span : 0,
      snapBytes,
      errorM: predictor?.error() ?? 0,
      errorP95M: p95(errors),
      fps: fs.fps,
      frameP95Ms: fs.p95,
      rttMs: client.getStats?.().rttMs ?? null,
      warmedUp,
      contextLost: lost,
      predict,
      seq,
      tick: predictor?.tick() ?? newest?.tick ?? 0,
      monkey: { x: pos.x, z: pos.z },
      mapId: setup.mapId,
      monkeyY: world.monkeyView.pos.y,
      camClearance:
        cam.camera.position.y - world.ground(cam.camera.position.x, cam.camera.position.z),
      blocksDrawn,
      blocks: culler.count,
      slide: predictor?.sim()?.state.monkey.move?.id ?? null,
    };
  }

  // Warm up before the first frame (and again once loaded props are in), then run.
  let destroyed = false;
  warmUp();
  void world.zoo.ready.then(() => {
    if (!destroyed) warmUp();
  });
  raf = requestAnimationFrame(frame);

  return {
    root,
    stats,
    debugText: () => debug?.text() ?? '',
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      unsubscribe();
      sender.stop();
      joystick.destroy();
      wake.release();
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      debug?.destroy();
      renderer.dispose();
      root.remove();
    },
  };
}
