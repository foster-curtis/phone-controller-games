// TV entry (index.html, SPEC §4, §5, §6.16, §6.20, §12.2, §12.3): opens a room under game ID
// `thieves-forum`, boots the market scene (Phaser renders only) and the TV DOM UI (`createTvUi`, TF6)
// over it, and runs the match (game.ts, TF12): lobby → Start (leader phone or the TV's keys) → rounds →
// hands up → reveal. The sim steps on a 60 Hz timer, not on render frames, and not while the tab is
// hidden. Sound (audio/) plays only from `tv` sim events and the match's own moments (audio/cues.ts), and
// its music follows the TV phase alone; the first gesture on the TV unlocks it. Wake Lock, the
// full-screen button and, in dev or with `?debug=1`, `window.__pcg` (debug.ts, hook groups in
// debugHooks/; `audio` is registered here), `?timeScale=<n>` and the dev overlay (`D` / `?overlay=1`).
// Mode routing (SPEC §12.7, TF0): `?gallery=1` → gallery/ (TF1), `?spike=tipoff` → spike/ (TF4),
// `?ui=<screen>` → ui/preview.ts (TF6), `?stress=1` → stress.ts (TF7), else the game.
import {
  createHostFullscreenButton,
  createHostWakeLock,
  debugEnabled,
  watchVisibility,
} from '@pcg/game-kit';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/tv.css';
import type * as Phaser from 'phaser';
import { CONTENT } from '../content';
import { createSfx, installUnlock } from './audio';
import { cuesBetween, cuesFor, FIREWORK_GAP_MS, panOf } from './audio/cues';
import { createRuntime } from './game';
import { createRelayClient } from './net';
import { TIP_SNAPSHOT } from './net/snapshot';
import { createMarketGame, type MarketScene } from './scene/market';
import { FIREWORK_SOUND } from './scene/podium';
import type { SceneOverlay } from './scene/types';
import { createTvUi } from './ui/tvUi';
import type { TvView } from './ui/types';

const tv = document.getElementById('tv') ?? document.body;
const params = new URLSearchParams(location.search);
const debug = debugEnabled(import.meta.env.DEV);
mountVersionTag();

async function bootGame(): Promise<void> {
  const client = createRelayClient();
  const rt = createRuntime({ client, origin: location.origin });
  const timeScale = Number(params.get('timeScale'));
  if (debug && timeScale > 0) rt.setTimeScale(timeScale);

  // Debug-only modules load only behind the debug switch (scene/__tests__/disguise.test.ts).
  let overlay: ((scene: Phaser.Scene) => SceneOverlay) | undefined;
  let dbg: { registerDebug(name: string, hook: unknown): void } | null = null;
  if (debug) {
    const [{ createDevOverlay }, { installHostDebug }] = await Promise.all([
      import('./scene/overlay'),
      import('./debug'),
    ]);
    overlay = (scene) =>
      createDevOverlay(scene, () => {
        const d = rt.debugView();
        return d ? { debug: d, names: rt.playerNames() } : null;
      });
    dbg = installHostDebug(rt);
  }

  const stage = document.createElement('div');
  stage.className = 'tv-stage';
  tv.append(stage);
  let scene: MarketScene | null = null;
  createMarketGame(stage, rt, {
    ...(overlay ? { overlay } : {}),
    onReady: (s) => {
      scene = s;
      // TF14: tip-off snapshots read the live canvas through Phaser (WebGL-safe, TF4 risk).
      TIP_SNAPSHOT.capture = () =>
        new Promise((resolve) =>
          s.game.renderer.snapshot((img) => resolve(img as HTMLImageElement)),
        );
      // Scene probe for e2e (TF12-fix-1): the last glance a stall's merchant started on the TV.
      dbg?.registerDebug('glanceProbe', (stall: number) => s.glanceProbe(stall));
    },
  });

  // Sound: TV only, from `tv` events, the match's moments and the TV phase (SPEC §6.20).
  const sfx = createSfx();
  installUnlock(document, sfx);
  dbg?.registerDebug('audio', () => sfx.state());
  const mapW = CONTENT.layout.size.w;
  rt.onTvEvents((events, view) => {
    for (const e of events)
      for (const { cue, at, ...opts } of cuesFor(e))
        sfx.play(cue, { ...opts, pan: panOf(view, at, mapW) });
  });

  const ui = createTvUi(tv);
  ui.onControl((c) => rt.control(c));
  let lastPhase = '';
  let lastAt = 0;
  let lastView: TvView | null = null;
  // The podium stage outlives its screen, so its bursts count only while the podium shows.
  let lastBurst = -Infinity;
  FIREWORK_SOUND.burst = (pan) => {
    const t = performance.now();
    if (lastPhase !== 'podium' || t - lastBurst < FIREWORK_GAP_MS) return;
    lastBurst = t;
    sfx.play('firework', { pan });
  };
  /** The DOM UI re-renders at 10 Hz, and at once when the phase changes. */
  const render = (force = false) => {
    const t = performance.now();
    const view = rt.tvView();
    if (!force && view.phase === lastPhase && t - lastAt < 100) return;
    sfx.show(view);
    for (const cue of cuesBetween(lastView, view)) sfx.play(cue);
    // Reveal cards stand above each player's head (TvAnchors, SPEC §6.14).
    if (view.phase === 'reveal' && scene)
      ui.setAnchors(scene.anchorsFor(view.reveal.entries.map((e) => e.character)));
    lastPhase = view.phase;
    lastView = view;
    lastAt = t;
    ui.render(view);
  };
  rt.onChange(() => render(true));

  let last = performance.now();
  setInterval(() => {
    const t = performance.now();
    rt.tick(t - last);
    last = t;
    render();
  }, 1000 / 60);
  watchVisibility((v) => {
    rt.setVisible(v);
    sfx.setPaused(!v);
  });

  createHostFullscreenButton({ parent: tv });
  void createHostWakeLock().request();
  render(true);
  try {
    await client.start();
  } catch (e) {
    console.error("Thieves' Forum: could not open a room", e);
  }
  render(true);
}

const ui = params.get('ui');
if (params.get('gallery') === '1') void import('./gallery/index').then((m) => m.mount(tv));
else if (params.get('spike') === 'tipoff') void import('./spike/index').then((m) => m.mount(tv));
else if (ui) void import('./ui/preview').then((m) => m.mount(tv, ui));
else if (params.get('stress') === '1')
  void import('./stress').then((m) => m.startStress(tv, debug));
else void bootGame();
