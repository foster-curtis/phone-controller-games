// The phone's relay side (SPEC §2, §12.4, §12.5): the controller client under GAME_ID for the
// room in `?code=`, and the round store. The host sends the monkey its `round` setup during the
// escape intro, before the monkey screen (and so the lazy scene) is up, so the store listens from
// boot and keeps the newest setup for the scene to pick up. Keeper phones never get one. No
// three.js here: the monkey's chunk imports this file, not the other way round.
import { relayUrl } from '@pcg/game-kit';
import {
  createControllerClient,
  getPlayerKey,
  type ConnectionStats,
  type ControllerClient,
} from '@pcg/net-client';
import { GAME_ID, isHostMsg } from '../shared/messages';
import type { RoundSetup } from '../shared/viewer/types';

/** What the round store needs of a client (net-client's `ControllerClient` and controller-kit's shell client fit). */
export interface MessageSource {
  onMessage(cb: (data: unknown) => void): () => void;
}

export interface RoundStore {
  /** The newest round setup the host sent this phone, or null. */
  latest(): RoundSetup | null;
  /** Called with each new setup; returns an unsubscribe. */
  on(cb: (setup: RoundSetup) => void): () => void;
}

const stores = new WeakMap<object, RoundStore>();
const stats = new WeakMap<object, () => ConnectionStats>();

function createRoundStore(client: MessageSource): RoundStore {
  let latest: RoundSetup | null = null;
  const subs = new Set<(s: RoundSetup) => void>();
  client.onMessage((d) => {
    if (!isHostMsg(d) || d.t !== 'round') return;
    latest = d.setup;
    for (const cb of subs) cb(d.setup);
  });
  return {
    latest: () => latest,
    on(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}

/** The round store for `client` (created on first use; call it at boot so no `round` is missed). */
export function roundsFor(client: MessageSource): RoundStore {
  let s = stores.get(client);
  if (!s) {
    s = createRoundStore(client);
    stores.set(client, s);
  }
  return s;
}

/** The relay round trip for `client`, when it is a real relay client (the debug overlay's RTT). */
export function rttOf(client: object): number | null {
  return stats.get(client)?.().rttMs ?? null;
}

/** True once `connectPhone` has made a relay client (false in offline dev, `?dev=1`). */
export function hasRelay(): boolean {
  return relayUp;
}
let relayUp = false;

/** The room's controller client, with its round store already listening. */
export function connectPhone(code: string): ControllerClient {
  const client = createControllerClient({
    url: relayUrl(import.meta.env.VITE_RELAY_URL),
    game: GAME_ID,
    code,
    playerKey: getPlayerKey(code, undefined, GAME_ID),
  });
  stats.set(client, () => client.getStats());
  roundsFor(client);
  relayUp = true;
  return client;
}
