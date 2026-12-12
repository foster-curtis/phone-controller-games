// TV entry (index.html, SPEC §4, §5): opens a room under game ID `catch-that-monkey`, renders the
// three.js title scene (the test zoo) and shows the title / lobby over it as DOM. Wake Lock, the
// full-screen button and, in dev or with `?debug=1`, `window.__pcg` (room code, roster and the
// title scene's frame count, for e2e). Setup shell: no round flow yet (the build plan's). The DOM is
// `ui/tvUi.ts` rendering `TvView`s; `/?gallery=1` shows every view offline from fixtures (CTM6),
// without a room or WebGL. CTM10 replaces the roster-derived lobby view with the round machine's.
import {
  createHostFullscreenButton,
  createHostWakeLock,
  debugEnabled,
  installDebug,
  relayUrl,
} from '@pcg/game-kit';
import { createHostClient } from '@pcg/net-client';
import { GAME_ID, isPhoneMsg, MAX_PLAYERS, MIN_PLAYERS, type HostMsg } from '../shared/messages';
import { PLAYER_COLOR_IDS } from '../shared/theme';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/tv.css';
import { createRoster } from './roster';
import type { TvView } from './round/types';
import { createTitleScene, type TitleScene } from './scene/titleScene';
import { createTvUi } from './ui/tvUi';

const tv = document.getElementById('tv') ?? document.body;
mountVersionTag();

/** `/?gallery=1`: every TV view from fixtures, offline (BUILD_PLAN CTM6). No room, relay or WebGL. */
const gallery = new URLSearchParams(location.search).get('gallery') === '1';

function startHost(): void {
  const stage = document.createElement('div');
  stage.className = 'tv-stage';
  tv.append(stage);
  let scene: TitleScene | null = null;
  try {
    scene = createTitleScene(stage);
  } catch (e) {
    // No WebGL (an old TV browser, a blocklisted GPU): the lobby still works over the plain background.
    console.warn('Catch That Monkey!: no WebGL, title scene off', e);
  }

  const client = createHostClient({
    url: relayUrl(import.meta.env.VITE_RELAY_URL),
    game: GAME_ID,
    maxPlayers: MAX_PLAYERS,
  });
  const roster = createRoster();
  const ui = createTvUi(tv, location.origin);
  /** The title until the room has a code, then the lobby with a row per joined phone (interim: the
   * round machine's rows replace these in CTM10, so color and look are only placeholders here). */
  const view = (): TvView => {
    if (client.code === null) return { kind: 'title' };
    const players = roster.players();
    return {
      kind: 'lobby',
      players: players.map((p, i) => ({
        id: p.id,
        name: p.name,
        color: PLAYER_COLOR_IDS[i % PLAYER_COLOR_IDS.length]!,
        look: 'man',
        ready: false,
        monkeyToggle: false,
        beenMonkey: false,
        connected: true,
        leader: i === 0,
      })),
      canStart: players.length >= MIN_PLAYERS,
      minPlayers: MIN_PLAYERS,
    };
  };
  const render = () => ui.show(view(), { code: client.code });

  client.onMessage((from, data) => {
    if (!isPhoneMsg(data) || data.t !== 'join') return;
    const name = roster.join(from, data.name);
    if (name === null) return;
    client.send({ t: 'joined', name } satisfies HostMsg, from);
    render();
  });
  client.onPeer((change) => {
    roster.peer(change);
    render();
  });
  client.onRoom(() => render());

  createHostFullscreenButton({ parent: tv });
  void createHostWakeLock().request();
  if (debugEnabled(import.meta.env.DEV)) {
    installDebug({
      code: () => client.code,
      players: () => roster.players(),
      scene: () => scene?.stats() ?? null,
    });
  }

  render();
  void client.start().then(render, (e: unknown) => {
    console.error('Catch That Monkey!: could not open a room', e);
  });
}

if (gallery) {
  void import('./gallery').then(({ startGallery }) => startGallery(tv));
} else {
  startHost();
}
