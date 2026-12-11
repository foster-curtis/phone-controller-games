// The lifecycle wiring (net/session.ts; SPEC §6.18): through the runtime, a mid-round joiner walks on
// (joining → walk-on screen → "Your turn!" and play), a dropped phone's character keeps moving and is
// reclaimed by a rejoin, a late rejoin under a new relay id gets its old player back by key, and Leave
// game walks the character off the map.
import type { PeerChange } from '@pcg/net-client';
import { describe, expect, it } from 'vitest';
import { createRuntime } from '../../game';
import { YOUR_TURN } from '../session';
import { fakeHostClient } from './fakeClient';

function setup() {
  let t = 0;
  const fake = fakeHostClient();
  const peers: ((c: PeerChange) => void)[] = [];
  const client = {
    ...fake.client,
    onPeer: (cb: (c: PeerChange) => void) => (peers.push(cb), () => {}),
  };
  const rt = createRuntime({
    client: client as typeof fake.client,
    origin: 'http://tv',
    seed: 5,
    now: () => t,
  });
  const run = (ms: number) => {
    for (let i = 0; i < ms / 16; i++) {
      t += 16;
      rt.tick(16);
    }
  };
  const peer = (event: PeerChange['event'], playerId: string, playerKey: string) => {
    for (const cb of peers) cb({ event, playerId, playerKey } as PeerChange);
  };
  const toPlay = () => {
    for (const [id, name] of [
      ['p1', 'Livia'],
      ['p2', 'Marcus'],
    ] as const) {
      peer('joined', id, `key-${id}`);
      fake.join(id, name);
      fake.msg(id, { t: 'ready', ready: true });
    }
    fake.msg('p1', { t: 'leader', action: 'start' });
    fake.msg('p1', { t: 'leader', action: 'skip' });
    run(4200);
    expect(rt.phase()).toBe('play');
  };
  const sentTo = (to: string) =>
    fake.sent.filter((s) => s.to === to).map((s) => s.data as Record<string, unknown>);
  const screens = (to: string) =>
    sentTo(to)
      .filter((d) => d.t === 'screen')
      .map((d) => d.screen as { s: string } & Record<string, unknown>);
  const charAt = (id: number) => rt.world()!.characters.find((c) => c.id === id);
  return { fake, rt, run, peer, toPlay, sentTo, screens, charAt };
}

describe('lifecycle wiring (SPEC §6.18)', () => {
  it('walks a mid-round joiner on, then hands the phone control with "Your turn!"', () => {
    const s = setup();
    s.toPlay();
    s.peer('joined', 'p3', 'key-p3');
    s.fake.join('p3', 'Late');
    expect(s.screens('p3').at(-1)).toEqual({ s: 'joining' });
    s.run(100);
    const walk = s.screens('p3').at(-1)!;
    expect(walk).toMatchObject({ s: 'walkOn' });
    expect(String(walk.label).length).toBeGreaterThan(0);
    expect(walk.endsInMs).toBeGreaterThan(1500);
    const id = s.rt.characterOf('p3');
    expect(id).not.toBeNull();
    s.run(Number(walk.endsInMs) + 500);
    expect(s.sentTo('p3')).toContainEqual({ t: 'toast', kind: 'info', text: YOUR_TURN });
    expect(s.screens('p3').at(-1)).toMatchObject({ s: 'play' });
    // The TV only ever saw a citizen arrive.
    expect(JSON.stringify(s.rt.world())).not.toContain('p3');
  });

  it('keeps a dropped phone’s character moving, and a rejoin reclaims it', () => {
    const s = setup();
    s.toPlay();
    const id = s.rt.characterOf('p1')!;
    s.peer('left', 'p1', 'key-p1');
    const at = { ...s.charAt(id)! };
    let moved = 0;
    for (let i = 0; i < 20; i++) {
      s.run(1000);
      const c = s.charAt(id)!;
      moved = Math.max(moved, Math.hypot(c.x - at.x, c.y - at.y));
    }
    expect(moved).toBeGreaterThan(1);
    expect(s.rt.characterOf('p1')).toBe(id);
    s.peer('rejoined', 'p1', 'key-p1');
    s.fake.join('p1', 'Livia');
    expect(s.screens('p1').at(-1)).toMatchObject({ s: 'play' });
    // The stick drives it again (either way along the lane; a stall may block one side).
    let far = 0;
    for (const dir of [70, -70]) {
      const from = s.charAt(id)!.x;
      for (let i = 0; i < 30; i++) {
        s.fake.msg('p1', { t: 'input', x: dir, y: 0, bits: 0 });
        s.run(32);
      }
      far = Math.max(far, Math.sign(dir) * (s.charAt(id)!.x - from));
    }
    expect(far).toBeGreaterThan(0.5);
  });

  it('a late rejoin under a new relay id plays as the old player (same key)', () => {
    const s = setup();
    s.toPlay();
    const id = s.rt.characterOf('p2')!;
    s.peer('left', 'p2', 'key-p2');
    s.run(500);
    s.peer('joined', 'p9', 'key-p2');
    s.fake.join('p9', 'Marcus');
    expect(s.screens('p9').at(-1)).toMatchObject({ s: 'play', name: 'Marcus' });
    expect(s.rt.characterOf('p2')).toBe(id);
    expect(s.rt.characterOf('p9')).toBeNull();
  });

  it('Leave game walks the character off the map', () => {
    const s = setup();
    s.toPlay();
    const id = s.rt.characterOf('p2')!;
    s.fake.msg('p2', { t: 'leave' });
    expect(s.charAt(id)).toBeDefined();
    s.run(60_000);
    expect(s.charAt(id)).toBeUndefined();
  });
});
