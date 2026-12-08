// Host lifecycle wiring (SPEC §6.14, §6.17, §6.18; relay SPEC §3 identity and reconnect): turns the
// match's TF16 effects into round-sim commands and phone traffic. A mid-round joiner is walked on once
// play runs (entry picked away from guards, purse opened, `join` command), their phone gets the walk-on
// screen and then its play screen and "Your turn!" at the hand-off; a dropped phone's character goes
// to NPC behavior and comes back on reconnect (a late rejoin after the relay's window is matched by its
// player key and keeps its match id); a leaver walks off; the transition starts the guard rush; every
// step's events feed the per-player match stats. No Phaser, no DOM.
import type { Rng } from '@pcg/game-kit';
import type { PeerChange } from '@pcg/net-client';
import type { Content, EntryId } from '../../content/types';
import type { HostMsg } from '../../shared/messages';
import type { Effect, MatchEvent } from '../match/match';
import type { MatchPlayer, Side } from '../match/types';
import type { SimEvent } from '../sim/events';
import { beginRush, handOffInMs, pickWalkOnEntry } from '../sim/lifecycle';
import type { Ledger } from '../sim/ledger/types';
import type { Phase, PlayerId, SimCommand } from '../sim/types';
import type { Sim } from '../sim/world';

/** The phone copy when control passes to the walk-on's phone (SPEC §6.18). */
export const YOUR_TURN = 'Your turn!';

export interface SessionOptions {
  content: Content;
  sim(): Sim | null;
  ledger(): Ledger | null;
  /** The match's players now (connection state, ids). */
  players(): readonly MatchPlayer[];
  /** Queues a sim command for the next step. */
  command(cmd: SimCommand): void;
  /** Feeds the match; its effects come back through `effect`. */
  dispatch(e: MatchEvent): void;
  /** To one phone, by match id. */
  send(msg: HostMsg, to: PlayerId): void;
  /** Game ms (the match's clock). */
  now(): number;
  /** Walk-on entry draws (host side, outside the sim). */
  rng: Rng;
}

export interface Session {
  /** One match effect, after the runtime applied its own part (the round sim exists for `roundStart`). */
  effect(f: Effect): void;
  /** Before each sim step: walk on the queued joiners once play runs. */
  beforeStep(): void;
  /** After each sim step: walk-on screens, hand-offs and the match stats. */
  afterStep(events: readonly SimEvent[]): void;
  /** The world phases the host steps (the rush runs after hands up, SPEC §6.14). */
  steps(phase: Phase): boolean;
  /** Relay peer changes: remembers player keys and matches late rejoins (relay SPEC §3). */
  peer(change: PeerChange): void;
  /** A relay id → the match id it plays as. */
  inbound(relayId: PlayerId): PlayerId;
  /** A match id → the relay id to send to. */
  outbound(id: PlayerId): PlayerId;
}

const STEPPED = new Set<Phase>(['opening', 'play', 'rush']);

export function createSession(o: SessionOptions): Session {
  /** Joiners waiting for play to run, in join order. */
  let pending: { id: PlayerId; side: Side }[] = [];
  /** Walk-ons commanded but not yet reported to the match: id → entry. */
  const spawning = new Map<PlayerId, EntryId>();
  const keys = new Map<PlayerId, string>();
  /** Late rejoin: relay id → match id, and back. */
  const alias = new Map<PlayerId, PlayerId>();
  const back = new Map<PlayerId, PlayerId>();

  const unalias = (id: PlayerId) => {
    const relay = back.get(id);
    if (relay !== undefined) alias.delete(relay);
    back.delete(id);
  };

  function effect(f: Effect): void {
    const sim = o.sim();
    switch (f.k) {
      case 'walkOn':
        if (!pending.some((p) => p.id === f.id)) pending.push({ id: f.id, side: { ...f.side } });
        return;
      case 'takeover':
        if (sim) o.command({ k: 'disconnect', player: f.id });
        return;
      case 'reclaim':
        if (sim) o.command({ k: 'reconnect', player: f.id });
        return;
      case 'left':
        if (sim) o.command({ k: 'leave', player: f.id });
        pending = pending.filter((p) => p.id !== f.id);
        spawning.delete(f.id);
        unalias(f.id);
        return;
      case 'roundStart':
        pending = [];
        spawning.clear();
        // A player still disconnected at round start is NPC-driven from the first step.
        for (const p of o.players())
          if (!p.connected && f.start.players.some((q) => q.id === p.id))
            o.command({ k: 'disconnect', player: p.id });
        return;
      case 'handsUp':
        pending = [];
        spawning.clear();
        return;
      case 'transition':
        if (sim) beginRush(sim.world, f.top);
        return;
      default:
        return;
    }
  }

  function beforeStep(): void {
    const sim = o.sim();
    if (!sim || sim.world.phase !== 'play' || pending.length === 0) return;
    const start = o.content.balance.match.startPurse;
    for (const p of pending) {
      const entry = pickWalkOnEntry(sim.world, o.content, o.rng.next());
      // The starting purse, like everyone at round start (SPEC §6.18); the haul counts from here.
      const ledger = o.ledger();
      if (ledger && !ledger.account(p.side)) ledger.open(p.side, start);
      o.command({ k: 'join', player: p.id, side: p.side, entry });
      spawning.set(p.id, entry);
    }
    pending = [];
  }

  function afterStep(events: readonly SimEvent[]): void {
    const sim = o.sim();
    if (!sim) return;
    const w = sim.world;
    for (const [id, entry] of [...spawning]) {
      const c = w.characters.find((x) => x.control.k === 'walkOn' && x.control.playerId === id);
      if (!c || c.control.k !== 'walkOn') continue;
      spawning.delete(id);
      const label = o.content.layout.entries.find((e) => e.id === entry)?.label ?? '';
      o.dispatch({
        type: 'walkedOn',
        id,
        outfit: c.outfit,
        entry,
        label,
        handOffAt: o.now() + handOffInMs(w, c.control.handOffAt),
      });
    }
    o.dispatch({ type: 'events', events });
    for (const e of events) {
      if (e.ch !== 'phone' || e.e !== 'handOff') continue;
      o.dispatch({ type: 'handOff', id: e.player });
      o.send({ t: 'toast', kind: 'info', text: YOUR_TURN }, e.player);
    }
  }

  function peer(change: PeerChange): void {
    if (change.event === 'left') return;
    keys.set(change.playerId, change.playerKey);
    if (!change.playerKey || alias.has(change.playerId)) return;
    const players = o.players();
    if (players.some((p) => p.id === change.playerId)) return;
    // A late rejoin (the relay's window ran out, new relay id): the same player key, still away.
    const was = players.find(
      (p) => !p.connected && !back.has(p.id) && keys.get(p.id) === change.playerKey,
    );
    if (!was) return;
    alias.set(change.playerId, was.id);
    back.set(was.id, change.playerId);
  }

  return {
    effect,
    beforeStep,
    afterStep,
    steps: (phase) => STEPPED.has(phase),
    peer,
    inbound: (relayId) => alias.get(relayId) ?? relayId,
    outbound: (id) => back.get(id) ?? id,
  };
}
