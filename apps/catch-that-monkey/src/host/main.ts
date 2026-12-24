// TV entry (index.html, SPEC §4, §5, §6.2, §6.12; BUILD_PLAN CTM10): opens the room (net.ts), runs
// the round machine and the sim through game.ts, and draws: the three.js title scene behind the
// title / lobby / results, and for each round the split-screen renderer (view3d) with CTM6's HUD
// placed by the renderer's rectangles. The intro shows the keepers on the plaza, the head start is
// covered ("Hats off in… N"), the intro, the catch and time up are full-screen shots with CTM12's
// choreography (`view3d/shots.ts`). Wake Lock, the full-screen button and, in dev or with `?debug=1`,
// `window.__pcg` from the debug hook groups. `/?gallery=1` shows every view offline (CTM6, CTM9).
import {
  createHostFullscreenButton,
  createHostWakeLock,
  debugEnabled,
  installDebug,
  rngStream,
} from '@pcg/game-kit';
import { World } from '../shared/render/world';
import { theme } from '../shared/theme';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/tv.css';
import { buildDebugApi, readDebugParams, type DebugContext } from './debugHooks';
import { createGame, type LiveRound } from './game';
import { createHostLoop, TICK_MS } from './loop';
import { createHostNet } from './net';
import type { TvView } from './round/types';
import { createTitleScene, type TitleScene } from './scene/titleScene';
import { createHostSfx } from './sfx';
import { createTvUi } from './ui/tvUi';
import type { QuadrantVM, UiContext } from './ui/types';
import {
  applyTvShot,
  createTvRenderer,
  toHudModel,
  TV_WORLD_OPTIONS,
  type TvRenderer,
} from './view3d';

const tv = document.getElementById('tv') ?? document.body;
mountVersionTag();

/** `/?gallery=1`: every TV view from fixtures, offline (BUILD_PLAN CTM6). No room, relay or WebGL. */
const gallery = new URLSearchParams(location.search).get('gallery') === '1';

/** TvView kinds whose HUD is redrawn every frame (countdowns, meters, the clock). */
const LIVE_KINDS: ReadonlySet<TvView['kind']> = new Set([
  'headStart',
  'go',
  'chase',
  'paused',
  'resume',
]);

/** Frees a canvas's WebGL context at once (a room plays many rounds; browsers cap live contexts). */
function loseContext(canvas: HTMLCanvasElement | null): void {
  const gl = canvas?.getContext('webgl2') ?? null;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
}

/** An empty lobby is the title screen (the same screen before anyone has joined, lobby.ts). */
const shown = (v: TvView): TvView =>
  v.kind === 'lobby' && v.players.length === 0 ? { kind: 'title' } : v;

const colorHex = (id: string): string =>
  theme.players[id as keyof typeof theme.players]?.fill.hex ?? theme.players.cobalt.fill.hex;

interface RoundView {
  canvas: HTMLCanvasElement;
  world: World;
  renderer: TvRenderer;
  live: LiveRound;
}

function startHost(): void {
  const debug = debugEnabled(import.meta.env.DEV);
  const params = readDebugParams(location.search, debug);
  const stage = document.createElement('div');
  stage.className = 'tv-stage';
  // `?e2e=1` (debug only): a small 640×360 stage and no round shadows, so software GL keeps up in
  // e2e (BUILD_PLAN §8).
  const e2e = debug && new URLSearchParams(location.search).get('e2e') === '1';
  if (e2e) {
    Object.assign(stage.style, { width: '640px', height: '360px' });
  }
  tv.append(stage);
  const titleBox = document.createElement('div');
  titleBox.style.cssText = 'position:absolute;inset:0';
  stage.append(titleBox);

  let title: TitleScene | null = null;
  function showTitle(): void {
    if (title) return;
    titleBox.hidden = false;
    try {
      title = createTitleScene(titleBox);
    } catch (e) {
      // No WebGL (an old TV browser, a blocklisted GPU): the lobby still works over the plain background.
      console.warn('Catch That Monkey!: no WebGL, title scene off', e);
    }
  }
  function hideTitle(): void {
    if (!title) return;
    const canvas = titleBox.querySelector('canvas');
    title.destroy();
    loseContext(canvas);
    title = null;
    titleBox.hidden = true;
  }
  showTitle();

  const ui = createTvUi(tv, location.origin);
  const net = createHostNet();
  const seed = params.seed ?? Math.floor(Math.random() * 0x7fffffff);
  let round: RoundView | null = null;
  let view: TvView = { kind: 'title' };

  const uiCtx = (): UiContext => {
    const colors: UiContext['colors'] = {};
    for (const p of game.room.state.players) colors[p.id] = p.color;
    return { code: net.code, colors };
  };

  const game = createGame({
    net,
    sfx: createHostSfx(),
    rng: rngStream(seed, 'room'),
    now: () => performance.now(),
    timeScale: params.timeScale,
    mapId: params.map,
    bots: params.bots,
    view: {
      tv(v) {
        view = v;
        if (round) {
          // The intro shows everyone on the plaza; from the head start the sim's phase decides (#78).
          round.renderer.setCovered(v.kind === 'intro' ? false : null);
          // Intro, catch cam and dance are full-screen shots (CTM12).
          applyTvShot(v, round.renderer, round.world, round.live.sim.state);
        }
        if ((v.kind === 'lobby' || v.kind === 'title') && !round) showTitle();
        ui.show(shown(v), uiCtx());
        // The title screen shows the title art over the live scene: stop drawing what's hidden.
        title?.setCovered(shown(v).kind === 'title');
      },
      roundStarted(live) {
        hideTitle();
        const canvas = document.createElement('canvas');
        canvas.className = 'tv-gl';
        stage.append(canvas);
        const world = new World(live.map, live.keeperIds.length, {
          ...TV_WORLD_OPTIONS,
          ...(e2e && { shadows: false }),
          scripted: true,
          seed: live.setup.seed,
          keepers: live.colors.map((c, i) => ({ color: colorHex(c), look: live.looks[i]! })),
        });
        const renderer = createTvRenderer(canvas, {
          world,
          map: live.map,
          keepers: live.colors.map((c) => ({ color: colorHex(c) })),
          overlayParent: stage,
          ...(e2e && { shadows: false }),
        });
        const s = live.sim.state;
        world.update(s, s, 1, 0);
        renderer.snapCameras();
        // Shader warm-up during the escape intro, before the round clock starts (§5, §12.8).
        renderer.warmUp();
        round = { canvas, world, renderer, live };
        // The view may already be the intro (it is sent with the round's start).
        applyTvShot(view, renderer, world, s);
      },
      roundEnded() {
        if (!round) return;
        const { canvas, renderer } = round;
        round = null;
        renderer.dispose();
        loseContext(canvas);
        canvas.remove();
        showTitle();
      },
      cameraYaw: (keeper) => round?.renderer.cameraYaw(keeper) ?? 0,
    },
  });

  const start = performance.now();
  const loop = createHostLoop({
    step: () => game.tick(),
    frame(now, alpha, dt) {
      const r = round;
      if (r) {
        const cur = r.live.sim.state;
        r.renderer.render(game.prev() ?? cur, cur, alpha, (now - start) / 1000, dt);
      }
      if (!LIVE_KINDS.has(view.kind)) return;
      // Countdowns and meters move every frame; the round machine sends a view only on change.
      const v = game.room.tvView();
      const ctx = uiCtx();
      if (r) {
        const s = r.live.sim.state;
        const players = game.room.state.players;
        const vms: QuadrantVM[] = s.keepers.map((k, i) => {
          const id = r.live.keeperIds[i] ?? '';
          const p = players.find((q) => q.id === id);
          return {
            playerId: id,
            name: p?.name ?? '',
            color: p?.color ?? r.live.colors[i] ?? 'cobalt',
            // The meter is a straight-line distance on purpose (§6.9, #58).
            distanceM: Math.hypot(k.pos.x - s.monkey.pos.x, k.pos.z - s.monkey.pos.z),
            reconnecting: p ? !p.connected : false,
          };
        });
        const leftTicks =
          s.chaseStartTick < 0
            ? s.roundTicks
            : Math.max(0, s.chaseStartTick + s.roundTicks - (s.endTick >= 0 ? s.endTick : s.tick));
        ctx.hud = toHudModel(r.renderer.hudRects(), vms, leftTicks * TICK_MS, net.code);
      }
      ui.show(v, ctx);
    },
  });

  net.onRoom(() => {
    if (view.kind !== 'title' && view.kind !== 'lobby') return;
    const v = shown(game.room.tvView());
    ui.show(v, uiCtx());
    title?.setCovered(v.kind === 'title');
  });

  createHostFullscreenButton({ parent: tv });
  void createHostWakeLock().request();
  if (debug) {
    const ctx: DebugContext = {
      params,
      game: {
        game,
        code: () => net.code,
        scene: () => title?.stats() ?? null,
        tv: () =>
          round
            ? {
                frames: round.renderer.stats.frames,
                views: round.renderer.stats.views,
                covered: round.renderer.covered,
                shot: round.renderer.hudRects().quadrants.length === 0,
              }
            : null,
      },
    };
    installDebug(buildDebugApi(ctx));
  }

  ui.show(view, uiCtx());
  loop.start();
  void net.start().then(
    () => {
      const v = shown(game.room.tvView());
      ui.show(v, uiCtx());
      title?.setCovered(v.kind === 'title');
    },
    (e: unknown) => console.error('Catch That Monkey!: could not open a room', e),
  );
}

if (gallery) {
  void import('./gallery').then(({ startGallery }) => startGallery(tv));
} else {
  startHost();
}
