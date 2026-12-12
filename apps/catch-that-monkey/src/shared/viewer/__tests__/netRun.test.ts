// Prediction over a simulated network (SPEC §2, §12.5; BUILD_PLAN CTM2 acceptance): 60 ms ± 30 ms
// each way and 5% loss, the real sim on both ends.
import { describe, expect, it } from 'vitest';
import type { StickInput } from '../../sim/types';
import { p95, runNet } from './netRun';

const NET = { latency: 60, jitter: 30, loss: 0.05 };

/** Turns every 1.5 s through a fixed list of headings (some into walls), stops now and then. */
function zigzag(t: number): StickInput {
  const headings = [0, 1.2, 2.6, -2.2, -0.7, 0.4, 3.1, -1.6, 2.0, -2.9];
  const i = Math.floor(t / 1500);
  if (i % 7 === 6) return { x: 0, z: 0, button: false };
  const a = headings[i % headings.length]!;
  return { x: Math.sin(a), z: Math.cos(a), button: false };
}

/** From the spawn (32, 18): 0.4 s north to the open lane at z ≈ 15.5, then due east. */
function straight(t: number): StickInput {
  return t < 400 ? { x: 0, z: -1, button: false } : { x: 1, z: 0, button: false };
}

describe('prediction over a simulated network (§12.5)', () => {
  it('keeps the prediction error under 0.25 m p95 over a 30 s scripted run', () => {
    const run = runNet({
      durationMs: 30_000,
      script: zigzag,
      up: { ...NET, seed: 11 },
      down: { ...NET, seed: 12 },
    });
    expect(run.frames.length).toBeGreaterThan(1700);
    const errors = run.frames.map((f) => f.error);
    expect(p95(errors)).toBeLessThan(0.25);
  });

  it('never jumps the corrected position more than 0.1 m in one frame on a straight run', () => {
    const run = runNet({
      durationMs: 5_000,
      script: straight,
      up: { ...NET, seed: 21 },
      down: { ...NET, seed: 22 },
    });
    const running = run.frames.filter((f) => f.t > 1000 && f.shown.pos.x < 60);
    expect(running.length).toBeGreaterThan(150);
    // Still in the open lane, running east at full speed.
    expect(running.every((f) => Math.abs(f.shown.pos.z - 15.46) < 0.3)).toBe(true);
    expect(Math.max(...running.map((f) => f.jump))).toBeLessThanOrEqual(0.1);
  });

  it('shows a host-decided catch within 2 snapshots, at the host position', () => {
    const run = runNet({
      durationMs: 4_000,
      script: zigzag,
      up: { ...NET, seed: 31 },
      down: { ...NET, seed: 32 },
      catchAtMs: 2_500,
    });
    expect(run.catchAt).not.toBeNull();
    expect(run.snapsToCatch).not.toBeNull();
    expect(run.snapsToCatch!).toBeLessThanOrEqual(2);
    const phone = run.phoneState()!.state;
    expect(phone.outcome).toBe('caught');
    expect(phone.caughtBy).toBe(run.host.state.caughtBy);
    const last = run.frames[run.frames.length - 1]!;
    expect(Math.abs(last.shown.pos.x - run.host.state.monkey.pos.x)).toBeLessThan(0.01);
    expect(Math.abs(last.shown.pos.z - run.host.state.monkey.pos.z)).toBeLessThan(0.01);
  });
});
