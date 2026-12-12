// Prediction spike, the monkey's phone (SPEC §2, §3, §12.5; BUILD_PLAN CTM2, checkpoint C1): joins
// the spike room, starts loading the monkey's scene chunk at once (as the real phone does on role
// reveal), and mounts `mountMonkeyScene` on every `round` the host sends. `?predict=0` turns
// prediction off for comparison; `?lag=<ms>` adds that much round trip on the phone (half each
// way); `?dpr=&shadows=&far=&fps=` are the quality knobs; `?debug=1` the numbers overlay.
import { fullscreenOnTap, tryLockLandscape } from '@pcg/controller-kit';
import { installDebug, relayUrl } from '@pcg/game-kit';
import { createControllerClient, getPlayerKey } from '@pcg/net-client';
import { loadMonkeyScene, type MonkeyClient, type MonkeyScene } from '../controller/monkey';
import { readQuality } from '../controller/monkey/quality';
import { CTM_PROTOCOL, GAME_ID, isHostMsg, type PhoneMsg } from '../shared/messages';

/** Wraps a client so every message each way waits `oneWayMs` (the `?lag=` knob). */
export function withLag(client: MonkeyClient, oneWayMs: number): MonkeyClient {
  if (oneWayMs <= 0) return client;
  return {
    send: (data) => setTimeout(() => client.send(data), oneWayMs),
    onMessage(cb) {
      let on = true;
      const off = client.onMessage((data) =>
        setTimeout(() => {
          if (on) cb(data);
        }, oneWayMs),
      );
      return () => {
        on = false;
        off();
      };
    },
    getStats: () => {
      const rtt = client.getStats?.().rttMs ?? null;
      return { rttMs: rtt === null ? null : rtt + oneWayMs * 2 };
    },
  };
}

export function startPhone(code: string): void {
  const q = new URLSearchParams(location.search);
  const predict = q.get('predict') !== '0';
  const debug = q.get('debug') === '1';
  const lagMs = Math.max(0, Math.min(2000, Number(q.get('lag')) || 0));
  const quality = readQuality(location.search);
  document.body.dataset.spike = 'phone';

  const status = document.createElement('p');
  status.className = 'spike-status';
  status.textContent = 'Connecting…';
  document.body.append(status);

  const client = createControllerClient({
    url: relayUrl(import.meta.env.VITE_RELAY_URL),
    game: GAME_ID,
    code,
    playerKey: getPlayerKey(code, undefined, GAME_ID),
  });
  const lagged = withLag(client, lagMs / 2);
  // Preload the chunk now (the real phone starts it on role reveal, SPEC §3).
  const chunk = loadMonkeyScene();
  let scene: MonkeyScene | null = null;
  let mounting = 0;

  lagged.onMessage((data) => {
    if (!isHostMsg(data) || data.t !== 'round') return;
    const setup = data.setup;
    const ticket = ++mounting;
    void chunk.then(({ mountMonkeyScene }) => {
      if (ticket !== mounting) return;
      scene?.destroy();
      status.remove();
      scene = mountMonkeyScene(document.body, { client: lagged, setup, predict, quality, debug });
    });
  });
  // (Re)join on every open socket, as the real phone does after each reconnect.
  client.onStatus((s) => {
    if (s === 'open') {
      status.textContent = 'Waiting for the zoo…';
      lagged.send({ t: 'join', name: 'Monkey', v: CTM_PROTOCOL } satisfies PhoneMsg);
    }
  });
  client.connect().catch((e: unknown) => {
    status.textContent = `Could not join ${code}: ${String(e)}`;
  });
  fullscreenOnTap(document.body);
  document.body.addEventListener('pointerup', () => void tryLockLandscape(), { once: true });
  installDebug({
    status: () => client.status,
    scene: () => scene?.stats() ?? null,
    debugText: () => scene?.debugText() ?? '',
  });
}
