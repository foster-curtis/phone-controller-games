// TV entry (index.html, SPEC §4, §5): opens a room under game ID `catch-that-monkey`, renders the
// three.js title scene (the test zoo) and shows the title / lobby over it as DOM. Wake Lock, the
// full-screen button and, in dev or with `?debug=1`, `window.__pcg` (room code, roster and the
// title scene's frame count, for e2e). Setup shell: no round flow yet (the build plan's).
import {
  createHostFullscreenButton,
  createHostWakeLock,
  debugEnabled,
  installDebug,
  relayUrl,
} from '@pcg/game-kit';
import { createHostClient } from '@pcg/net-client';
import { GAME_ID, isPhoneMsg, MAX_PLAYERS, type HostMsg } from '../shared/messages';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/tv.css';
import { createLobby } from './lobby';
import { createRoster } from './roster';
import { createTitleScene, type TitleScene } from './scene/titleScene';

const tv = document.getElementById('tv') ?? document.body;
mountVersionTag();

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
const lobby = createLobby(tv, location.origin);
const render = () =>
  lobby.update({ code: client.code, names: roster.players().map((p) => p.name) });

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
