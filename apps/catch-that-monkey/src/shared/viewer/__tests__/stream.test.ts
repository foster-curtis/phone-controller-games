// Snapshot stream (SPEC §12.5): latest-only at the snapshot rate, skips while busy, never queues.
import { describe, expect, it } from 'vitest';
import { decodeSnapshot } from '../codec';
import { createSnapshotStream } from '../stream';
import type { Snapshot, SnapshotWire } from '../types';

const snap = (tick: number): Snapshot => ({
  roundId: 1,
  tick,
  phase: 'chase',
  door: 'open',
  clockMs: 0,
  ack: 0,
  monkey: {
    pos: { x: 0, z: 0 },
    vel: { x: 0, z: 0 },
    cmd: { x: 0, z: 0 },
    facing: 0,
    move: null,
    cooldownEnd: 0,
    reach: null,
    prevButton: false,
    gatesClimbed: 0,
    vinesSwung: 0,
    distance: 0,
  },
  keepers: [],
  outcome: null,
  endTick: -1,
  caughtBy: -1,
  netPos: null,
});

describe('snapshot stream (§12.5)', () => {
  it('sends 20 per second from a 60 Hz caller, each the newest state', () => {
    const sent: SnapshotWire[] = [];
    const stream = createSnapshotStream({ send: (w) => sent.push(w), hz: 20 });
    let builds = 0;
    for (let tick = 0; tick < 600; tick++)
      stream.offer((tick * 1000) / 60, () => {
        builds++;
        return snap(tick);
      });
    expect(sent.length).toBeGreaterThanOrEqual(199);
    expect(sent.length).toBeLessThanOrEqual(201);
    expect(builds).toBe(sent.length);
    const ticks = sent.map((w) => decodeSnapshot(w)!.tick);
    expect(ticks.slice(0, 4)).toEqual([0, 3, 6, 9]);
  });

  it('skips while busy and sends the newest state once free (no queue)', () => {
    const sent: number[] = [];
    let busy = false;
    const stream = createSnapshotStream({
      send: (w) => sent.push(decodeSnapshot(w)!.tick),
      hz: 20,
      busy: () => busy,
    });
    stream.offer(0, () => snap(0));
    busy = true;
    for (let tick = 1; tick <= 30; tick++) stream.offer((tick * 1000) / 60, () => snap(tick));
    busy = false;
    stream.offer((31 * 1000) / 60, () => snap(31));
    expect(sent).toEqual([0, 31]);
    expect(stream.skipped).toBeGreaterThan(0);
  });

  it('restarts the cadence after reset', () => {
    const sent: number[] = [];
    const stream = createSnapshotStream({
      send: (w) => sent.push(decodeSnapshot(w)!.tick),
      hz: 20,
    });
    stream.offer(0, () => snap(0));
    stream.offer(10, () => snap(1));
    stream.reset();
    stream.offer(20, () => snap(2));
    expect(sent).toEqual([0, 2]);
  });
});
