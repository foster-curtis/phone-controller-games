// The 3D gallery (`/?gallery=1&view3d=1[&keepers=2|3|4][&seed=n]`; SPEC §6.12, §12.8; BUILD_PLAN CTM9,
// checkpoint C3): the real split-screen renderer on the test zoo, driven by a local sim with the
// spike's bots (no relay, no round machine; a round restarts a few seconds after it ends), with
// CTM6's HUD overlays placed by the renderer's rectangles. `window.__view3d` exposes counters for e2e.
import { createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../../content/balance';
import { PLAYER_COLORS, PLAYER_NAMES } from '../../shared/render/kit';
import { World } from '../../shared/render/world';
import { createBots, type Bots } from '../../shared/sim/bots';
import { generateLayout } from '../../shared/sim/layout';
import { IDLE, createSim, snapshot, type Sim, type SimState } from '../../shared/sim/sim';
import { TEST_ZOO } from '../../shared/sim/zoo';
import { PLAYER_COLOR_IDS } from '../../shared/theme';
import { FIXTURE_CODE } from '../ui/fixtures';
import { createTvUi } from '../ui/tvUi';
import type { QuadrantVM } from '../ui/types';
import { toHudModel } from './hud';
import { isKeeperCount, type TvKeeperCount } from './layout';
import { createTvRenderer, TV_WORLD_OPTIONS, type TvRenderer } from './renderer';

/** Seconds a finished round stays on screen before the gallery starts another. */
const RESTART_S = 3;

export interface View3dHooks {
  keepers: number;
  frames: number;
  calls: number;
  triangles: number;
  rounds: number;
  contextLosses: number;
  contextRestores: number;
  lost: boolean;
  /** Overview canvas on screen (the TV's map where the views meet). */
  overview: DOMRect | null;
}

declare global {
  interface Window {
    __view3d?: View3dHooks;
  }
}

export interface View3dHandle {
  renderer: TvRenderer;
  stop(): void;
}

export function parseView3dParams(search: string): { keepers: TvKeeperCount; seed: number } {
  const p = new URLSearchParams(search);
  const k = Number(p.get('keepers'));
  const seed = Number(p.get('seed'));
  return { keepers: isKeeperCount(k) ? k : 3, seed: Number.isFinite(seed) && seed > 0 ? seed : 1 };
}

export function startView3dGallery(parent: HTMLElement, search = location.search): View3dHandle {
  const { keepers, seed } = parseView3dParams(search);
  const stage = document.createElement('div');
  stage.className = 'tv-stage';
  const canvas = document.createElement('canvas');
  canvas.className = 'tv-gl';
  stage.append(canvas);
  parent.append(stage);
  const ui = createTvUi(parent, location.origin);

  const layout = generateLayout(TEST_ZOO, seed);
  const world = new World(TEST_ZOO, layout, keepers, TV_WORLD_OPTIONS);
  const tv = createTvRenderer(canvas, {
    world,
    map: TEST_ZOO,
    layout,
    keepers: PLAYER_COLORS.slice(0, keepers).map((color) => ({ color })),
    overlayParent: stage,
  });
  tv.warmUp();

  let sim: Sim;
  let bots: Bots;
  let prev: SimState;
  let rounds = 0;
  let endedAt = -1;
  function newRound(): void {
    sim = createSim(TEST_ZOO, layout, keepers);
    sim.openDoor(); // no round machine here: the bots' own wait stands in for the head start
    bots = createBots(sim, { script: 'play', humanMonkey: false, humanKeepers: [] });
    prev = snapshot(sim.state);
    rounds++;
    endedAt = -1;
    world.update(prev, sim.state, 0, 0);
    tv.snapCameras();
  }
  newRound();

  const hooks: View3dHooks = {
    keepers,
    frames: 0,
    calls: 0,
    triangles: 0,
    rounds: 0,
    contextLosses: 0,
    contextRestores: 0,
    lost: false,
    overview: null,
  };
  window.__view3d = hooks;

  const loop = createFixedStep({ stepMs: 1000 / BALANCE.tickHz });
  const step = (): void => {
    const inputs = {
      monkey: IDLE,
      keepers: sim.state.keepers.map(() => IDLE),
    };
    bots.fill(inputs);
    prev = snapshot(sim.state);
    sim.step(inputs);
  };

  const start = performance.now();
  let last = start;
  let raf = 0;
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    const t = (now - start) / 1000;
    const { alpha } = loop.advance(dt * 1000, step);
    tv.render(prev, sim.state, alpha, t, dt);

    const cur = sim.state;
    const monkey = cur.monkey.pos;
    const vms: QuadrantVM[] = cur.keepers.map((k, i) => ({
      playerId: `p${i + 1}`,
      name: PLAYER_NAMES[i]!,
      color: PLAYER_COLOR_IDS[i]!,
      // HUD meters show a straight-line distance on purpose (§6.9).
      distanceM: Math.hypot(k.pos.x - monkey.x, k.pos.z - monkey.z),
      reconnecting: false,
    }));
    const left =
      cur.chaseStartTick < 0
        ? cur.roundTicks
        : Math.max(0, cur.chaseStartTick + cur.roundTicks - cur.tick);
    const hud = toHudModel(tv.hudRects(), vms, (left / BALANCE.tickHz) * 1000, FIXTURE_CODE);
    ui.show({ kind: 'chase' }, { code: FIXTURE_CODE, hud });

    if (cur.phase !== 'chase') {
      if (endedAt < 0) endedAt = t;
      else if (t - endedAt > RESTART_S) newRound();
    }
    hooks.frames = tv.stats.frames;
    hooks.calls = tv.stats.calls;
    hooks.triangles = tv.stats.triangles;
    hooks.rounds = rounds;
    hooks.contextLosses = tv.stats.contextLosses;
    hooks.contextRestores = tv.stats.contextRestores;
    hooks.lost = tv.lost;
    hooks.overview = tv.overviewCanvas.getBoundingClientRect();
  }
  raf = requestAnimationFrame(frame);

  return {
    renderer: tv,
    stop() {
      cancelAnimationFrame(raf);
      tv.dispose();
    },
  };
}
