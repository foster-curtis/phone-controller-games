// phone.html lazy chunk: the monkey's live third-person view (SPEC §6.13, decision #33). The same
// scene and sim as the TV, one follow camera behind the monkey, a floating joystick on the left, a
// CLIMB button on the right (lit beside a closed gate or a vine, with its cooldown), the round
// timer on top and the overview map in a top corner with the monkey-face icon.
import * as THREE from 'three';
import '../common/phone.css';
import { createGame, formatClock, timeLeft, type Game } from '../common/game';
import { describeSettings, readParams } from '../common/params';
import { FollowCam, PHONE_RIG, pickShot, stickToWorld, type Shot } from '../render/cameras';
import { PLAYER_COLORS, PLAYER_NAMES } from '../render/kit';
import { OverviewMap } from '../render/overview';
import { FrameMeter, Hud, gpuString, showBenchCard } from '../render/perf';
import { SLAM_S, World } from '../render/world';
import { BALANCE, ticks } from '../sim/balance';
import { BENCH } from '../sim/bots';
import { generateLayout } from '../sim/layout';
import type { Inputs } from '../sim/sim';
import { TEST_ZOO } from '../sim/zoo';

export function start(chunkLoadMs: number): void {
  const params = readParams('phone');
  const map = TEST_ZOO;
  const layout = generateLayout(map, params.seed);
  const humanMonkey = !params.bench;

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
  renderer.info.autoReset = false;
  if (params.shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const world = new World(map, layout, params.keepers, {
    shadows: params.shadows,
    far: params.far,
    base: import.meta.env.BASE_URL,
  });
  const cam = new FollowCam(PHONE_RIG, params.cam === 'fixed', params.far);
  const shotCam = new THREE.PerspectiveCamera(50, 1, 0.2, params.far);
  let shot: Shot | null = null;

  const newGame = (): Game =>
    createGame(
      {
        map,
        seed: params.seed,
        keepers: params.keepers,
        script: params.bench ? 'bench' : 'play',
        humanMonkey,
        humanKeepers: [], roundS: params.roundS,
      },
      layout,
    );
  let game = newGame();

  // ── Overlay: timer, corner map, joystick, CLIMB ──
  const ui = document.createElement('div');
  ui.className = 'phone-ui';
  ui.innerHTML = `
    <div class="p-timer">1:30</div>
    <div class="p-map"></div>
    <div class="p-stick-zone"><div class="p-stick-base"><div class="p-stick-knob"></div></div></div>
    <button class="p-climb" type="button"><span>CLIMB</span><i></i></button>`;
  document.body.appendChild(ui);
  const timerEl = ui.querySelector<HTMLDivElement>('.p-timer')!;
  const mapEl = ui.querySelector<HTMLDivElement>('.p-map')!;
  const zone = ui.querySelector<HTMLDivElement>('.p-stick-zone')!;
  const base = ui.querySelector<HTMLDivElement>('.p-stick-base')!;
  const knob = ui.querySelector<HTMLDivElement>('.p-stick-knob')!;
  const climbBtn = ui.querySelector<HTMLButtonElement>('.p-climb')!;
  const ring = climbBtn.querySelector('i')!;
  const banner = document.createElement('div');

  let overview: OverviewMap | null = null;
  let W = 0;
  let H = 0;
  function resize(): void {
    W = window.innerWidth;
    H = window.innerHeight;
    renderer.setSize(W, H, false);
    cam.setAspect(W / H);
    shotCam.aspect = W / H;
    shotCam.updateProjectionMatrix();
    // ~¼ of the short side, top corner, clear of the controls (§6.7, §7).
    overview = new OverviewMap(map, layout, {
      showMonkey: true,
      height: Math.round(Math.min(W, H) * 0.27),
      translucent: false,
    });
    mapEl.replaceChildren(overview.canvas);
  }
  resize();
  window.addEventListener('resize', resize);

  // Floating joystick: it appears where the left thumb lands.
  const RADIUS = 56;
  let stickId: number | null = null;
  let origin = { x: 0, y: 0 };
  const stick = { x: 0, y: 0 };
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    origin = { x: e.clientX, y: e.clientY };
    base.style.left = `${origin.x}px`;
    base.style.top = `${origin.y}px`;
    base.classList.add('on');
    knob.style.transform = 'translate(-50%, -50%)';
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const l = Math.hypot(dx, dy);
    if (l > RADIUS) {
      dx *= RADIUS / l;
      dy *= RADIUS / l;
    }
    stick.x = dx / RADIUS;
    stick.y = -dy / RADIUS;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stick.x = stick.y = 0;
    base.classList.remove('on');
  };
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);
  let climbHeld = false;
  climbBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    climbHeld = true;
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const)
    climbBtn.addEventListener(ev, () => (climbHeld = false));
  // Keyboard fallback for desktop testing.
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyR') restart();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function human(inputs: Inputs): void {
    if (!humanMonkey) return;
    let sx = stick.x;
    let sy = stick.y;
    const kx =
      (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
      (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const ky =
      (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) -
      (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);
    if (kx || ky) {
      sx = kx;
      sy = ky;
    }
    const w = stickToWorld(sx, sy, cam.forward());
    inputs.monkey = { x: w.x, z: w.z, button: climbHeld || keys.has('Space') || keys.has('Enter') };
  }

  let started = performance.now();
  let catchFired = false;
  function restart(): void {
    game = newGame();
    shot = null;
    world.endFacing = null;
    banner.remove();
    started = performance.now();
    catchFired = false;
    world.update(game.prev, game.cur, 0, 0);
    cam.snapTo(world.monkeyView.pos, world.monkeyView.facing);
  }

  const hud = params.hud
    ? new Hud(() => [
        describeSettings(params, dpr),
        `${W}×${H} css → ${Math.round(W * dpr)}×${Math.round(H * dpr)} px`,
        `GPU ${gpuString(renderer)}`,
        `scene chunk load ${chunkLoadMs.toFixed(0)} ms · seed ${params.seed}`,
      ])
    : null;
  const bench = params.bench ? new FrameMeter() : null;
  let benchDone = false;
  const cooldownTicks = ticks(BALANCE.climbCooldownS);

  let last = performance.now();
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
    renderer.info.reset();
    const endSince = (cur.tick - cur.endTick) / BALANCE.tickHz;
    if (cur.phase === 'chase' || (cur.phase === 'caught' && endSince < SLAM_S)) {
      cam.update(
        world.monkeyView.pos,
        world.monkeyView.facing,
        world.monkeyView.speed,
        Math.min(0.1, elapsed / 1000),
      );
      renderer.render(world.scene, cam.camera);
      ui.style.display = '';
    } else {
      // The same full-screen shot as the TV (§6.9, §6.13).
      const since = endSince - (cur.phase === 'caught' ? SLAM_S : 0);
      if (!shot) {
        shot = pickShot(world.monkeyView.pos, world.shotYaw(cur), world.blockers(), world.catchSubject(cur));
        world.endFacing = Math.atan2(
          shot.position.x - shot.target.x,
          shot.position.z - shot.target.z,
        );
      }
      const zoom = Math.min(1, since / BALANCE.catchCamS);
      shotCam.position.copy(shot.position.clone().lerp(shot.target, 0.08 * zoom));
      shotCam.lookAt(shot.target);
      renderer.render(world.scene, shotCam);
      ui.style.display = 'none';
      if (!banner.isConnected && (cur.phase === 'timeup' || since > 0.2)) {
        banner.className = 'banner';
        const caught = cur.phase === 'caught';
        banner.style.color = caught ? (PLAYER_COLORS[cur.caughtBy] ?? '#fff') : '#ffd23f';
        banner.innerHTML = caught
          ? `Caught!<small>${PLAYER_NAMES[cur.caughtBy] ?? ''} netted you · tap to restart</small>`
          : `Time's up!<small>You escaped! · tap to restart</small>`;
        banner.style.pointerEvents = 'auto';
        banner.onclick = restart;
        document.body.appendChild(banner);
      }
    }
    // Overlays.
    timerEl.textContent = formatClock(timeLeft(cur, params.roundS));
    const m = cur.monkey;
    const cooling = m.cooldownEnd > cur.tick;
    const lit = !!m.reach && cur.phase === 'chase' && !m.move;
    climbBtn.classList.toggle('lit', lit && !cooling);
    climbBtn.classList.toggle('cooling', cooling);
    const left = cooling ? (m.cooldownEnd - cur.tick) / cooldownTicks : 0;
    ring.style.background = cooling
      ? `conic-gradient(rgba(0,0,0,0.45) ${left * 360}deg, transparent 0)`
      : 'none';
    overview?.draw(
      cur.keepers.map((k, i) => ({ pos: k.pos, color: PLAYER_COLORS[i]! })),
      m.pos,
    );

    const calls = renderer.info.render.calls;
    const tris = renderer.info.render.triangles;
    hud?.frame(now, calls, tris);
    if (bench && !benchDone) {
      bench.frame(now, calls, tris);
      if (t >= BENCH.endS) {
        benchDone = true;
        void world.zoo.ready.then((kit) =>
          showBenchCard(bench.stats(), {
            page: 'phone.html · monkey view (1 view)',
            settings: describeSettings(params, dpr),
            viewport: `${W}×${H} css → ${Math.round(W * dpr)}×${Math.round(H * dpr)} px`,
            gpu: gpuString(renderer),
            extra: [
              `scene chunk load ${chunkLoadMs.toFixed(0)} ms`,
              `chase: ${m.gatesClimbed} gate climb(s), ${m.vinesSwung} vine swing(s), ${cur.keepers.reduce((a, k) => a + k.dives, 0)} dive(s), ${cur.phase}`,
              `glTF props loaded: ${kit.loaded.join(', ') || 'none'}`,
              navigator.userAgent,
            ],
          }),
        );
      }
    }
  }

  world.update(game.prev, game.cur, 0, 0);
  cam.snapTo(world.monkeyView.pos, world.monkeyView.facing);
  if (params.bench) {
    const b = document.createElement('div');
    b.className = 'bench-badge';
    b.textContent = 'BENCH 30 s';
    document.body.appendChild(b);
  }
  requestAnimationFrame((now) => {
    last = now;
    started = now;
    frame(now);
  });
  (window as unknown as { __ctm: unknown }).__ctm = {
    get state() {
      return game.cur;
    },
    renderer,
    params,
    layout,
  };
}
