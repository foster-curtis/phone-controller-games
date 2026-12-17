// Phone entry (play.html, SPEC §3, §4). With `?code=` the app joins that room through the relay;
// without one it shows the join screen and reloads under the typed code. `?dev=1` runs offline: the
// controller-kit dev harness, a fake client that answers the join and a switcher with a sample of
// every screen (`./dev`, loaded lazily). In dev or with `?debug=1`, `window.__pcg` exposes the client,
// a raw `send` (e2e guard tests) and the monkey scene's stats once it is mounted (CTM10). Never
// imports three.js or host code (lint, check:bundle): the monkey's chunk is a dynamic import.
import { createLocalClient, isDevMode } from '@pcg/controller-kit';
import { debugEnabled, installDebug } from '@pcg/game-kit';
import { mountVersionTag } from '../shared/version';
import '../styles/brand.css';
import '../styles/controller.css';
import { createApp } from './app';
import { connectPhone } from './net';
import { loadedMonkeyChunk } from './screens/monkey';

const root = document.getElementById('app') ?? document.body;
mountVersionTag();

const goToRoom = (code: string) => location.assign(`/play?code=${encodeURIComponent(code)}`);

function boot(): void {
  const code = new URLSearchParams(location.search).get('code')?.trim().toUpperCase() || null;
  if (!code) {
    createApp({ root, client: createLocalClient(), code: null, goToRoom });
    return;
  }
  const client = connectPhone(code);
  createApp({ root, client, code, goToRoom });
  if (debugEnabled(import.meta.env.DEV)) {
    installDebug({
      playerId: () => client.playerId,
      status: () => client.status,
      send: (msg: unknown) => client.send(msg),
      // Only after the monkey's chunk has loaded (it is never loaded for keepers).
      monkey: () => {
        const scene = loadedMonkeyChunk()?.currentMonkeyScene() ?? null;
        return scene ? { stats: scene.stats(), debugText: scene.debugText() } : null;
      },
    });
  }
  client.connect().then(
    ({ playerId }) => (root.dataset.playerId = playerId),
    (e: unknown) => console.warn('Catch That Monkey!: could not join', e),
  );
}

/** Offline (AGENTS.md): the dev harness and sample screens load lazily, so they never weigh on phones. */
function bootDev(): void {
  void import('./dev').then((m) => m.startDev(root));
}

if (isDevMode()) bootDev();
else boot();
