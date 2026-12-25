// Host (TV) entry: creates the room, wires HostClient ↔ match ↔ sim (game.ts), and shows the scene
// for the current match phase. Phaser only renders; its Matter plugin is never enabled.
import {
  createHostWakeLock,
  hostUrl,
  installDebug,
  isLoopbackHost,
  joinUrl,
  watchVisibility,
} from '@pcg/game-kit';
import {
  createAudioEngine,
  createMusicHost,
  type AudioEngine,
  type MusicHost,
} from '@pcg/audio-kit';
import * as Phaser from 'phaser';
import { bank } from '../audio/sounds';
import { theme } from '../shared/theme';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/host.css';
import { createAudioDirector, type AudioDirector } from './audio/director';
import { AUDIO_STORAGE_KEY } from './audio/cues';
import { audioSettingsSection } from './audio/settingsSection';
import { hostSong } from './audio/song';
import { mountHostChrome } from './chrome';
import { debugEnabled, type PcgDebugApi } from './debug';
import { createGameRuntime } from './game';
import { RULES_CARD_COUNT } from './howToPlay/cards';
import {
  openRulesPreview,
  previewCardFromSearch,
  previewPlayersFromSearch,
} from './howToPlay/preview';
import { COUNTDOWN_MS, STORAGE_KEY } from './match/config';
import { RemoveArm } from './render/remove';
import { BootScene } from './scenes/Boot';
import { LobbyScene } from './scenes/Lobby';
import { ResultsScene } from './scenes/Results';
import { RulesScene } from './scenes/Rules';
import { RoundScene } from './scenes/Round';
import { mountSettingsMenu, type SettingsMenu } from './settings';
import { SIM_CONFIG } from './sim/config';
import { WinnerScene } from './scenes/Winner';
import {
  HEIGHT,
  SCENE,
  SCENE_FOR_PHASE,
  WIDTH,
  setHostContext,
  type HostContext,
  type SceneKey,
} from './scenes/ui';

const debug = debugEnabled();
mountVersionTag();

const runtime = createGameRuntime({
  debug,
  // The old room expired while we were away: start over cleanly in a fresh room.
  onNewRoom: () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    location.reload();
  },
});

// Audio (SPEC §6.10): the kit owns the one AudioContext, so Phaser's sound manager stays off. Any
// construction failure leaves the game silent, never broken.
let engine: AudioEngine | null = null;
let music: MusicHost | null = null;
let director: AudioDirector | null = null;
const lastCues: string[] = [];
try {
  engine = createAudioEngine({ bank, storageKey: AUDIO_STORAGE_KEY });
  music = createMusicHost(engine);
  director = createAudioDirector({
    engine,
    music,
    song: hostSong,
    countdownMs: COUNTDOWN_MS,
    holdMs: SIM_CONFIG.arena.holdMs,
    countdownNominalMs: bank.tuning.countdown.nominalMs,
    onCue: (id) => {
      lastCues.push(id);
      if (lastCues.length > 32) lastCues.shift();
    },
  });
} catch (e) {
  console.warn('host: audio unavailable', e);
  engine = music = director = null;
}

let booted = false;
const game = new Phaser.Game({
  type: Phaser.AUTO,
  audio: { noAudio: true },
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: theme.color.background.hex,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [
    new BootScene(() => {
      booted = true;
      showPhase();
    }),
    LobbyScene,
    RulesScene,
    RoundScene,
    ResultsScene,
    WinnerScene,
  ],
});

// DOM chrome over the canvas: full-screen button (menus only) and the TV's own "Reconnecting…" pill.
const chrome = mountHostChrome();
let chromeVersion = -1;
const syncChrome = () => {
  if (runtime.version === chromeVersion) return;
  chromeVersion = runtime.version;
  const v = runtime.view();
  chrome.update(v.phase, v.paused, runtime.status);
};
syncChrome();

const lanHost = (import.meta.env.VITE_LAN_HOST as string | undefined) || null;
const ctx: HostContext = {
  runtime,
  origin: location.origin,
  loopback: isLoopbackHost(location.hostname),
  lanUrl: lanHost
    ? hostUrl(lanHost, Number(location.port) || 80, location.protocol.slice(0, -1))
    : null,
  qr: null,
  removeArm: new RemoveArm(),
  removeButtons: [],
};
setHostContext(game, ctx);

const PHASE_SCENES: readonly SceneKey[] = [
  SCENE.lobby,
  SCENE.rules,
  SCENE.round,
  SCENE.results,
  SCENE.winner,
];

function showPhase(): void {
  if (!booted) return;
  const want = SCENE_FOR_PHASE[runtime.view().phase];
  for (const key of PHASE_SCENES) {
    if (key !== want && game.scene.isActive(key)) game.scene.stop(key);
  }
  if (!game.scene.isActive(want)) game.scene.start(want);
  if (game.scene.isActive(SCENE.boot)) game.scene.stop(SCENE.boot);
}

runtime.match.onEvent((e) => {
  if (e.type === 'phase') showPhase();
  director?.onMatchEvent(e, runtime.view());
  if (e.type === 'phase') menu?.setAvailable(MENU_PHASES.has(e.phase));
});
runtime.onSimStep((events, snapshot) => director?.onSimEvents(events, snapshot));

// Unlock on the first real gesture (a click or key; Start counts). The music host waits for that
// unlock before it loads Tone.js. Before that the game is silent and never errors.
if (engine && music) {
  const unlock = () => {
    engine?.unlock();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  game.events.once(Phaser.Core.Events.READY, () => {
    void music
      ?.load()
      .then(() => director?.startMusic(runtime.view()))
      .catch(() => {});
  });
}

// Settings menu (SPEC §6.10.5): Sound first; opens from the menu phases. `M` mutes everything.
const MENU_PHASES: ReadonlySet<string> = new Set(['lobby', 'results', 'matchEnd']);
let menu: SettingsMenu | null = null;
if (engine) {
  const eng = engine;
  let menuOpen = false;
  menu = mountSettingsMenu({
    sections: [audioSettingsSection(eng)],
    onOpenChange: (open) => {
      menuOpen = open;
    },
  });
  menu.setAvailable(MENU_PHASES.has(runtime.view().phase));
  eng.onChange(() => menu?.refresh());
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'm' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    )
      return;
    if (menuOpen) return;
    eng.setMuted('master', !eng.isMuted('master'));
  });
}

// Fixed-step loop: one call per Phaser frame, before the scenes' update/render.
let lastTime: number | null = null;
game.events.on(Phaser.Core.Events.STEP, (time: number) => {
  if (lastTime !== null) runtime.frame(time - lastTime);
  lastTime = time;
  syncChrome();
});

watchVisibility((visible) => {
  lastTime = null;
  runtime.setHostVisible(visible);
  director?.setPaused(!visible);
});
const wake = createHostWakeLock();
void wake.request();

runtime.start().catch((e: unknown) => {
  console.error('host: could not create a room', e);
});

if (debug) {
  installDebug<PcgDebugApi>({
    phase: () => runtime.view().phase,
    players: () => runtime.view().players,
    view: () => runtime.view(),
    rules: () => runtime.view().rules ?? null,
    code: () => runtime.code,
    joinUrl: () => (runtime.code ? joinUrl(ctx.origin, runtime.code) : null),
    qr: () => (ctx.qr ? { size: ctx.qr.size, modules: ctx.qr.modules } : null),
    texts: () =>
      game.scene
        .getScenes(true)
        .flatMap((s) => s.children.list)
        .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text)
        .map((t) => t.text)
        .filter((t) => t !== ''),
    removeButtons: () => {
      const b = game.canvas.getBoundingClientRect();
      const k = b.width / WIDTH;
      return ctx.removeButtons.map(({ playerId, rect }) => ({
        playerId,
        x: b.left + rect.x * k,
        y: b.top + rect.y * k,
        w: rect.w * k,
        h: rect.h * k,
      }));
    },
    audio: {
      get unlocked() {
        return engine?.unlocked ?? false;
      },
      get settings() {
        return engine?.settings ?? null;
      },
      lastCues,
    },
    debug: {
      eliminate: (id) => runtime.debugSim?.forceOut(id) ?? false,
      knockOut: (victim, attacker) => runtime.debugSim?.knockOut(victim, attacker) ?? false,
      holdSlam: (id, on) => runtime.debugSim?.holdSlam(id, on) ?? false,
      remove: (id) => runtime.removePlayer(id),
    },
  });
}

// How to play preview (SPEC §6.9): `?debug=1&howto=<1-6>` jumps straight to a card, no room needed.
if (debug) {
  const card = previewCardFromSearch(location.search, RULES_CARD_COUNT);
  if (card !== null) openRulesPreview(game, card, previewPlayersFromSearch(location.search));
}
