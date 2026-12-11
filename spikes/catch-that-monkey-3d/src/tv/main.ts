// tv.html (laptop/TV): one WebGLRenderer, split screen by keeper count (SPEC §6.12) with
// setViewport/setScissor, one follow camera per keeper, name tags, distance meters, the round
// timer, the panel quadrant with 3 keepers, and the overview map in the center (never the monkey).
// On a catch or time up, the split screen drops for one full-screen shot (§6.9, §6.10).
import * as THREE from 'three';
import '../common/style.css';
import { createGame, formatClock, timeLeft, type Game } from '../common/game';
import { describeSettings, readParams } from '../common/params';
import { FollowCam, TV_RIG, pickShot, stickToWorld, type Shot } from '../render/cameras';
import { PLAYER_COLORS, PLAYER_NAMES } from '../render/kit';
import { OverviewMap } from '../render/overview';
import { FrameMeter, Hud, gpuString, showBenchCard } from '../render/perf';
import { SLAM_S, World } from '../render/world';
import { BALANCE } from '../sim/balance';
import { BENCH } from '../sim/bots';
import { generateLayout } from '../sim/layout';
import type { Inputs } from '../sim/sim';
import { TEST_ZOO } from '../sim/zoo';

const params = readParams('tv');
const map = TEST_ZOO;
const layout = generateLayout(map, params.seed);
const humanKeeper = !params.bench && !params.monkeyKeys;

// ── Renderer ──
const canvas = document.createElement('canvas');
canvas.className = 'gl';
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: params.aa,
  powerPreference: 'high-performance',
});
const dpr = Math.min(window.devicePixelRatio || 1, params.dpr);
renderer.setPixelRatio(dpr);
renderer.setScissorTest(true);
renderer.info.autoReset = false;
if (params.shadows) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Render the shadow map once per frame, not once per viewport.
  renderer.shadowMap.autoUpdate = false;
}

const world = new World(map, layout, params.keepers, {
  shadows: params.shadows,
  far: params.far,
  base: import.meta.env.BASE_URL,
});
const kitReady = world.zoo.ready;
let game: Game = newGame();
const cams = Array.from(
  { length: params.keepers },
  () => new FollowCam(TV_RIG, params.cam === 'fixed', params.far),
);
// `?monkey=keys`: quadrant 1 follows the monkey so you can watch your own moves.
const monkeyCam = new FollowCam(TV_RIG, params.cam === 'fixed', params.far);
const shotCam = new THREE.PerspectiveCamera(50, 1, 0.2, params.far);
let shot: Shot | null = null;

function newGame(): Game {
  return createGame(
    {
      map,
      seed: params.seed,
      keepers: params.keepers,
      script: params.bench ? 'bench' : 'play',
      humanMonkey: params.monkeyKeys,
      humanKeepers: humanKeeper ? [0] : [], roundS: params.roundS,
    },
    layout,
  );
}

// ── Overlays ──
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const layer = document.createElement('div');
layer.className = 'layer';
document.body.appendChild(layer);
const quads = Array.from({ length: params.keepers }, (_, i) => {
  const el = document.createElement('div');
  el.className = 'quad';
  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.style.background = PLAYER_COLORS[i]!;
  tag.textContent = params.monkeyKeys && i === 0 ? 'Monkey (keys test)' : PLAYER_NAMES[i]!;
  if (params.monkeyKeys && i === 0) tag.style.background = '#9a5a2c';
  // Outer corner: the center map sits on the inner corners (§6.7).
  if (params.keepers > 2 ? i % 2 === 1 : i === 1)
    Object.assign(tag.style, { left: 'auto', right: '14px' });
  const meter = document.createElement('div');
  meter.className = 'meter';
  el.append(tag, meter);
  layer.appendChild(el);
  return { el, meter };
});
const timer = document.createElement('div');
timer.className = 'timer';
const panel = document.createElement('div');
panel.className = 'panel';
panel.innerHTML = `<div class="logo">Catch That<br>Monkey!<small>placeholder logo</small></div><div class="big-timer">1:30</div><div class="room">ROOM ZOO7</div>`;
const bigTimer = panel.querySelector<HTMLDivElement>('.big-timer')!;
if (params.keepers === 3) layer.appendChild(panel);
else layer.appendChild(timer);
const mapWrap = document.createElement('div');
mapWrap.className = 'overview-wrap';
layer.appendChild(mapWrap);
let overview: OverviewMap | null = null;
const banner = document.createElement('div');
const help = document.createElement('div');
help.className = 'help';
help.textContent = params.monkeyKeys
  ? 'Monkey: arrows + Enter (climb) · R restart'
  : humanKeeper
    ? `${PLAYER_NAMES[0]}: WASD/stick + Space/A (dive) · R restart`
    : 'R restart';
document.body.appendChild(help);

let W = 0;
let H = 0;
let rects: Rect[] = [];
function layout2(): void {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setSize(W, H, false);
  const hw = W / 2;
  const hh = H / 2;
  rects =
    params.keepers === 2
      ? [
          { x: 0, y: 0, w: hw, h: H },
          { x: hw, y: 0, w: W - hw, h: H },
        ]
      : [
          { x: 0, y: 0, w: hw, h: hh },
          { x: hw, y: 0, w: W - hw, h: hh },
          { x: 0, y: hh, w: hw, h: H - hh },
          { x: hw, y: hh, w: W - hw, h: H - hh },
        ];
  quads.forEach((q, i) => {
    const r = rects[i]!;
    Object.assign(q.el.style, {
      left: `${r.x}px`,
      top: `${r.y}px`,
      width: `${r.w}px`,
      height: `${r.h}px`,
    });
    cams[i]!.setAspect(r.w / r.h);
  });
  monkeyCam.setAspect(rects[0]!.w / rects[0]!.h);
  if (params.keepers === 3) {
    const r = rects[3]!;
    Object.assign(panel.style, {
      left: `${r.x}px`,
      top: `${r.y}px`,
      width: `${r.w}px`,
      height: `${r.h}px`,
    });
  }
  // Overview map: ~18% of TV height, where the views meet (§6.7, §7).
  const mapH = Math.round(H * 0.18);
  overview = new OverviewMap(map, layout, { showMonkey: false, height: mapH, translucent: true });
  mapWrap.replaceChildren(overview.canvas);
  Object.assign(mapWrap.style, { left: `${W / 2}px`, top: `${H / 2}px` });
  timer.style.top = params.keepers === 4 ? `${H / 2 - mapH / 2 - 56}px` : '10px';
  shotCam.aspect = W / H;
  shotCam.updateProjectionMatrix();
}
layout2();
window.addEventListener('resize', layout2);

// ── Input: keyboard + gamepad for keeper 1, arrows + Enter for the monkey ──
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyR') restart();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
    e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function axis(neg: string[], pos: string[]): number {
  return (pos.some((k) => keys.has(k)) ? 1 : 0) - (neg.some((k) => keys.has(k)) ? 1 : 0);
}

function human(inputs: Inputs): void {
  if (params.monkeyKeys) {
    const sx = axis(['ArrowLeft'], ['ArrowRight']);
    const sy = axis(['ArrowDown'], ['ArrowUp']);
    const w = stickToWorld(sx, sy, monkeyCam.forward());
    inputs.monkey = { x: w.x, z: w.z, button: keys.has('Enter') || keys.has('NumpadEnter') };
    return;
  }
  if (!humanKeeper) return;
  let sx = axis(['KeyA'], ['KeyD']);
  let sy = axis(['KeyS'], ['KeyW']);
  let button = keys.has('Space');
  const pad = navigator.getGamepads?.().find((p) => p && p.connected);
  if (pad) {
    const gx = pad.axes[0] ?? 0;
    const gy = -(pad.axes[1] ?? 0);
    if (Math.hypot(gx, gy) > 0.15) {
      sx = gx;
      sy = gy;
    }
    button ||= !!pad.buttons[0]?.pressed;
  }
  const w = stickToWorld(sx, sy, cams[0]!.forward());
  inputs.keepers[0] = { x: w.x, z: w.z, button };
}

function restart(): void {
  game = newGame();
  shot = null;
  world.endFacing = null;
  banner.remove();
  started = performance.now();
  catchFired = false;
  snapCams();
}

function snapCams(): void {
  world.update(game.prev, game.cur, 0, 0);
  world.keeperViews.forEach((v, i) => cams[i]!.snapTo(v.pos, v.facing));
  monkeyCam.snapTo(world.monkeyView.pos, world.monkeyView.facing);
}

// ── Measuring ──
const hud = params.hud
  ? new Hud(() => [
      `${describeSettings(params, dpr)}`,
      `${W}×${H} css → ${Math.round(W * dpr)}×${Math.round(H * dpr)} px · ${params.keepers} views`,
      `GPU ${gpuString(renderer)}`,
      `seed ${params.seed} · layout re-rolls ${layout.attempts}`,
    ])
  : null;
const bench = params.bench ? new FrameMeter() : null;
if (bench) {
  const b = document.createElement('div');
  b.className = 'bench-badge';
  b.textContent = 'BENCH 30 s';
  document.body.appendChild(b);
}
let benchDone = false;
let started = performance.now();
let catchFired = false;
let last = performance.now();

function setBanner(text: string, color: string, sub: string): void {
  if (banner.isConnected) return;
  banner.className = 'banner';
  banner.style.color = color;
  banner.innerHTML = `${text}<small>${sub}</small>`;
  document.body.appendChild(banner);
}

function meterColor(d: number): string {
  // Blue at ≥ 25 m to red at ≤ 5 m (§7), linear blend.
  const t = Math.min(
    1,
    Math.max(0, (BALANCE.meterFar - d) / (BALANCE.meterFar - BALANCE.meterNear)),
  );
  const r = Math.round(58 + (255 - 58) * t);
  const g = Math.round(141 + (59 - 141) * t);
  const b = Math.round(255 + (48 - 255) * t);
  return `rgb(${r},${g},${b})`;
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = now - last;
  last = now;
  const t = (now - started) / 1000;
  if (params.catchDemo && !catchFired && t > 3) {
    catchFired = true;
    game.sim.forceCatch();
  }
  const alpha = game.frame(elapsed, human);
  const cur = game.cur;
  world.update(game.prev, cur, alpha, now / 1000);
  const dt = Math.min(0.1, elapsed / 1000);

  renderer.info.reset();
  if (params.shadows) renderer.shadowMap.needsUpdate = true;

  const endSince = (cur.tick - cur.endTick) / BALANCE.tickHz;
  const ended = cur.phase === 'timeup' || (cur.phase === 'caught' && endSince >= SLAM_S);
  if (ended) {
    // One full-screen shot (§6.9 catch cam / §6.10 victory dance).
    const since = endSince - (cur.phase === 'caught' ? SLAM_S : 0);
    if (!shot) {
      shot = pickShot(world.monkeyView.pos, world.shotYaw(cur), world.blockers(), world.catchSubject(cur));
      world.endFacing = Math.atan2(
        shot.position.x - shot.target.x,
        shot.position.z - shot.target.z,
      );
    }
    const zoom = Math.min(1, since / BALANCE.catchCamS);
    const pos = shot.position.clone().lerp(shot.target, 0.08 * zoom);
    shotCam.position.copy(pos);
    shotCam.lookAt(shot.target);
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.render(world.scene, shotCam);
    for (const q of quads) q.el.style.display = 'none';
    mapWrap.style.display = 'none';
    timer.style.display = 'none';
    panel.style.display = 'none';
    if (cur.phase === 'caught' && since > 0.2) {
      setBanner(
        'Caught!',
        PLAYER_COLORS[cur.caughtBy] ?? '#fff',
        `${PLAYER_NAMES[cur.caughtBy] ?? ''} nets the monkey · R to restart`,
      );
    } else if (cur.phase === 'timeup')
      setBanner("Time's up!", '#ffd23f', 'The monkey escapes! · R to restart');
  } else {
    for (const q of quads) q.el.style.display = '';
    mapWrap.style.display = '';
    timer.style.display = '';
    panel.style.display = '';
    for (let i = 0; i < params.keepers; i++) {
      const r = rects[i]!;
      const useMonkey = params.monkeyKeys && i === 0;
      const view = useMonkey ? world.monkeyView : world.keeperViews[i]!;
      const cam = useMonkey ? monkeyCam : cams[i]!;
      cam.update(view.pos, view.facing, view.speed, dt);
      const glY = H - r.y - r.h;
      renderer.setViewport(r.x, glY, r.w, r.h);
      renderer.setScissor(r.x, glY, r.w, r.h);
      renderer.render(world.scene, cam.camera);
      const d = world.keeperViews[i]!.pos.distanceTo(world.monkeyView.pos.clone().setY(0));
      const q = quads[i]!;
      q.meter.textContent = useMonkey ? 'you are the monkey' : `${Math.round(d)} m`;
      q.meter.style.color = useMonkey ? '#9a5a2c' : meterColor(d);
    }
    const clock = formatClock(timeLeft(cur, params.roundS));
    timer.textContent = clock;
    bigTimer.textContent = clock;
    overview?.draw(
      cur.keepers.map((k, i) => ({ pos: k.pos, color: PLAYER_COLORS[i]! })),
      null, // never the monkey on the TV (§6.7)
    );
  }

  const calls = renderer.info.render.calls;
  const tris = renderer.info.render.triangles;
  hud?.frame(now, calls, tris);
  if (bench && !benchDone) {
    bench.frame(now, calls, tris);
    if (t >= BENCH.endS) {
      benchDone = true;
      const s = cur.monkey;
      void kitReady.then((kit) =>
        showBenchCard(bench.stats(), {
          page: `tv.html · ${params.keepers} keepers (${params.keepers} views${params.keepers === 3 ? ' + panel' : ''})`,
          settings: describeSettings(params, dpr),
          viewport: `${W}×${H} css → ${Math.round(W * dpr)}×${Math.round(H * dpr)} px`,
          gpu: gpuString(renderer),
          extra: [
            `chase: ${s.gatesClimbed} gate climb(s), ${s.vinesSwung} vine swing(s), ${cur.keepers.reduce((a, k) => a + k.dives, 0)} dive(s), ${cur.phase === 'caught' ? 'caught' : cur.phase}`,
            `glTF props loaded: ${kit.loaded.join(', ') || 'none'}${kit.failed.length ? ` · failed: ${kit.failed.join(', ')}` : ''}`,
          ],
        }),
      );
    }
  }
}

void kitReady.then(() => undefined);
snapCams();
requestAnimationFrame((now) => {
  last = now;
  started = now;
  frame(now);
});

// Debug hook for the smoke test and the console.
(window as unknown as { __ctm: unknown }).__ctm = {
  get state() {
    return game.cur;
  },
  renderer,
  params,
  layout,
};
