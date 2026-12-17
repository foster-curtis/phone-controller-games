// The TV's relay side (SPEC §2, §12.4; relay SPEC §3): opens the room under GAME_ID with the cap
// from game.meta.ts, shape-checks every phone message with `isPhoneMsg` (anything else is dropped
// and counted) and sends each host message to one phone with the relay's `to`. Who may send what
// is the round machine's call, not this file's.
import { relayUrl } from '@pcg/game-kit';
import { createHostClient, type HostClient, type HostRoom, type PeerChange } from '@pcg/net-client';
import {
  GAME_ID,
  isPhoneMsg,
  MAX_PLAYERS,
  type HostMsg,
  type PhoneMsg,
  type PhoneScreen,
} from '../shared/messages';
import type { RoundSetup, SnapshotWire } from '../shared/viewer/types';

/** The parts of net-client's `HostClient` the wiring uses (tests pass a fake). */
export type HostClientLike = Pick<
  HostClient,
  'code' | 'status' | 'start' | 'send' | 'kick' | 'onMessage' | 'onPeer' | 'onRoom' | 'getStats'
>;

export interface HostNet {
  readonly client: HostClientLike;
  readonly code: string | null;
  /** Messages dropped by the shape guard. */
  readonly dropped: number;
  start(): Promise<HostRoom>;
  onMsg(cb: (from: string, msg: PhoneMsg) => void): () => void;
  onPeer(cb: (change: PeerChange) => void): () => void;
  onRoom(cb: (room: HostRoom) => void): () => void;
  joined(to: string, name: string): void;
  screen(to: string, screen: PhoneScreen): void;
  /** The round setup, to the monkey only (§12.5). */
  round(to: string, setup: RoundSetup): void;
  /** One encoded snapshot, to the monkey only (§12.5). */
  snap(to: string, wire: SnapshotWire): void;
  kick(to: string): void;
  rttMs(): number | null;
}

export function createHostNet(
  client: HostClientLike = createHostClient({
    url: relayUrl(import.meta.env.VITE_RELAY_URL),
    game: GAME_ID,
    maxPlayers: MAX_PLAYERS,
  }),
): HostNet {
  let dropped = 0;
  const send = (to: string, msg: HostMsg) => client.send(msg, to);
  return {
    client,
    get code() {
      return client.code;
    },
    get dropped() {
      return dropped;
    },
    start: () => client.start(),
    onMsg(cb) {
      return client.onMessage((from, data) => {
        if (isPhoneMsg(data)) cb(from, data);
        else dropped++;
      });
    },
    onPeer: (cb) => client.onPeer(cb),
    onRoom: (cb) => client.onRoom(cb),
    joined: (to, name) => send(to, { t: 'joined', name }),
    screen: (to, screen) => send(to, { t: 'screen', screen }),
    round: (to, setup) => send(to, { t: 'round', setup }),
    snap: (to, s) => send(to, { t: 'snap', s }),
    kick: (to) => client.kick(to),
    rttMs: () => client.getStats().rttMs,
  };
}
