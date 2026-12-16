// The viewer on the rev 7 zoo (SPEC §2, §6.5, §12.5; BUILD_PLAN CTMR3 acceptance), the real sim on
// both ends: a 4-keeper `zoo-r4` snapshot with every keeper mid-slide fits the budget and the relay
// envelope; a 30 s scripted run through plaza slides and plaza ramps at 60 ± 30 ms and 5% loss keeps
// the prediction error under 0.25 m p95 with no jump over 0.1 m in one frame outside slide starts;
// a slide the phone starts but the host doesn't snaps back within 2 snapshots.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { ZOO_R4 } from '../../../content/maps';
import { heightAt } from '../../sim/geom';
import { toZooMap } from '../../sim/map';
import { createSim } from '../../sim/sim';
import { slideDir } from '../../sim/slides';
import type { Sim, StickInput } from '../../sim/types';
import { decodeSnapshot, encodeSnapshot, wireBytes } from '../codec';
import { snapshotOf } from '../fromSim';
import { SNAPSHOT_BUDGET_BYTES, type Snapshot } from '../types';
import { p95, runNet, TICK_MS } from './netRun';
import { plazaLoopRoute, routeScript } from './zooRoute';

const NET = { latency: 60, jitter: 30, loss: 0.05 };
const MAP = toZooMap(ZOO_R4);
const PLAZA_SLIDES = ZOO_R4.slides.filter((s) => s.kind === 'plaza');

/** Each keeper runs from its plaza spawn into the nearest plaza slide (one each). */
function keepersIntoSlides(host: Sim): StickInput[] {
  return host.state.keepers.map((k) => {
    if (k.mode === 'slide') return { x: 0, z: 0, button: false };
    const s = PLAZA_SLIDES.reduce((a, b) =>
      Math.hypot(a.top.x - k.pos.x, a.top.z - k.pos.z) <=
      Math.hypot(b.top.x - k.pos.x, b.top.z - k.pos.z)
        ? a
        : b,
    );
    const d = slideDir(s);
    // Line up behind the top first, then run straight in.
    const behind = { x: s.top.x - d.x * 1.5, z: s.top.z - d.z * 1.5 };
    const lined = Math.hypot(behind.x - k.pos.x, behind.z - k.pos.z) < 0.6;
    const to = lined ? { x: s.top.x + d.x, z: s.top.z + d.z } : behind;
    const dx = to.x - k.pos.x;
    const dz = to.z - k.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l, button: false };
  });
}

describe('viewer on zoo-r4 (§12.5, CTMR3)', () => {
  it('encodes 4 keepers mid-slide under the budget and round-trips the slides', () => {
    const sim = createSim(MAP, 4);
    sim.startChase();
    let snap: Snapshot | null = null;
    for (let i = 0; i < 600 && !snap; i++) {
      sim.step({ monkey: { x: 0, z: 0, button: false }, keepers: keepersIntoSlides(sim) });
      if (sim.state.keepers.every((k) => k.mode === 'slide'))
        snap = snapshotOf(sim.state, { roundId: 3, ack: 1234, tickMs: TICK_MS });
    }
    expect(snap).not.toBeNull();
    const s = snap!;
    expect(new Set(s.keepers.map((k) => k.slide!.id)).size).toBe(4);
    const wire = encodeSnapshot(s);
    expect(wireBytes(wire)).toBeLessThan(SNAPSHOT_BUDGET_BYTES);
    const envelope = JSON.stringify({ t: 'send', to: 'p1', data: { t: 'snap', s: wire } });
    expect(envelope.length).toBeLessThan(16384);
    const back = decodeSnapshot(JSON.parse(JSON.stringify(wire)))!;
    back.keepers.forEach((k, i) => {
      const o = s.keepers[i]!;
      expect(k.mode).toBe('slide');
      expect(k.slide!.id).toBe(o.slide!.id);
      expect([k.slide!.start, k.slide!.end]).toEqual([o.slide!.start, o.slide!.end]);
      for (const [p, q] of [
        [k.pos, o.pos],
        [k.slide!.from, o.slide!.from],
        [k.slide!.to, o.slide!.to],
      ] as const) {
        expect(Math.abs(p.x - q.x)).toBeLessThanOrEqual(0.005);
        expect(Math.abs(p.z - q.z)).toBeLessThanOrEqual(0.005);
      }
    });
  });

  it('predicts a 30 s run through plaza slides and ramps: error < 0.25 m p95, no jumps', () => {
    const route = routeScript(plazaLoopRoute(ZOO_R4));
    const run = runNet({
      durationMs: 30_000,
      map: ZOO_R4,
      script: (t, me) => route.stick(t, me),
      up: { ...NET, seed: 41 },
      down: { ...NET, seed: 42 },
    });
    expect(run.frames.length).toBeGreaterThan(1700);

    // The run took at least one plaza slide and climbed at least one ramp, on the host.
    const slid = new Set(run.frames.map((f) => f.slide).filter((id) => id !== null));
    expect([...slid].some((id) => id!.startsWith('slide-plaza'))).toBe(true);
    const onRamp = run.frames.filter((f) => {
      const h = heightAt(MAP, f.shown.pos.x, f.shown.pos.z);
      return f.slide === null && h > 0.2 && h < 0.8;
    });
    expect(onRamp.length).toBeGreaterThan(20);
    expect(route.index).toBeGreaterThan(20);

    expect(p95(run.frames.map((f) => f.error))).toBeLessThan(0.25);
    // Jumps, leaving out the frames around each slide start (entry on one side a tick before the
    // other is a snap by design: the lane is committed).
    const nearStart = new Set<number>();
    run.frames.forEach((f, i) => {
      const prev = run.frames[i - 1];
      if (f.slide && prev?.slide !== f.slide) for (let j = i - 3; j <= i + 3; j++) nearStart.add(j);
    });
    const jumps = run.frames.filter((_, i) => i > 0 && !nearStart.has(i)).map((f) => f.jump);
    expect(Math.max(...jumps)).toBeLessThanOrEqual(0.1);
  });

  it('snaps a slide the host never took back to the top within 2 snapshots', () => {
    const route = routeScript(plazaLoopRoute(ZOO_R4, 1));
    const slideId = PLAZA_SLIDES.reduce((a, b) =>
      Math.hypot(a.top.x - ZOO_R4.monkeySpawn.x, a.top.z - ZOO_R4.monkeySpawn.z) <=
      Math.hypot(b.top.x - ZOO_R4.monkeySpawn.x, b.top.z - ZOO_R4.monkeySpawn.z)
        ? a
        : b,
    ).id;
    const slide = PLAZA_SLIDES.find((s) => s.id === slideId)!;
    const d = slideDir(slide);
    let blockedAt = -1;
    let afterBlock = 0;
    let fixedAfter: number | null = null;
    let phoneSlid = false;
    let fixedClean = false;
    const run = runNet({
      durationMs: 3_000,
      map: ZOO_R4,
      // Once blocked the player lets go (so neither side slips round the keeper later).
      script: (t, me) => (blockedAt >= 0 ? { x: 0, z: 0, button: false } : route.stick(t, me)),
      up: { ...NET, seed: 51 },
      down: { ...NET, seed: 52 },
      afterFrame(_t, host, phone) {
        // The phone has just started the slide; the host's monkey is still short of the top. A
        // keeper steps in front of it there (on the host only): the host's monkey never gets in.
        if (blockedAt >= 0 || !phone?.state.monkey.move || host.state.monkey.move) return;
        phoneSlid = true;
        const m = host.state.monkey.pos;
        const r = BALANCE.monkeyRadius + BALANCE.keeperRadius - 0.05;
        host.state.keepers[0]!.pos = { x: m.x + d.x * r, z: m.z + d.z * r };
        blockedAt = host.state.tick;
      },
      onSnapshot(s, phone) {
        if (blockedAt < 0 || s.tick < blockedAt || fixedAfter !== null) return;
        afterBlock++;
        if (phone.state.monkey.move === null) {
          fixedAfter = afterBlock;
          // Clean: snapped (no easing across the lane), standing uphill of the top.
          const p = phone.state.monkey.pos;
          const along = (p.x - slide.top.x) * d.x + (p.z - slide.top.z) * d.z;
          fixedClean = along < 0 && Math.hypot(p.x - s.monkey.pos.x, p.z - s.monkey.pos.z) < 0.5;
        }
      },
    });
    expect(phoneSlid).toBe(true);
    expect(blockedAt).toBeGreaterThan(0);
    // The host never slid there.
    expect(run.host.state.monkey.move).toBeNull();
    expect(fixedAfter).not.toBeNull();
    expect(fixedAfter!).toBeLessThanOrEqual(2);
    expect(fixedClean).toBe(true);
    // From then on the phone agrees with the host: off the slide, and the correction was a snap.
    const after = run.frames.filter((f) => f.hostTick > blockedAt + 30);
    expect(after.length).toBeGreaterThan(30);
    expect(after.every((f) => f.slide === null)).toBe(true);
    expect(after[0]!.snaps).toBeGreaterThan(0);
    // The frame the phone gave the slide up shows the monkey back at the top at once (a snap, no
    // correction easing it up the lane).
    const back = run.frames.findIndex((f, i) => i > 0 && run.frames[i - 1]!.slide && !f.slide);
    expect(back).toBeGreaterThan(0);
    const f = run.frames[back]!;
    expect(f.error).toBe(0);
    const along = (f.shown.pos.x - slide.top.x) * d.x + (f.shown.pos.z - slide.top.z) * d.z;
    expect(along).toBeLessThan(0);
  });
});
