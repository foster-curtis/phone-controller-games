// TF1-fix-2 (user C1 follow-up; SPEC §6.6, §6.8, §12.2): glances aimed at the theft, sampled
// headless over every body facing × 8 target directions for the merchant and the citizen. Wind-up:
// the body keeps its facing and only the head turns a quarter (side head toward the target's side on
// a front/back body, front head on a side body). Look: body and head face the target. Caught →
// point at it from there; clear → body and head back to the original facing.
// TF1-fix-3 (user C2 notes, merchants and NPCs alike): the wind-up freezes for a beat, then the head
// snaps over the shoulder on the target's side (a side body turns its side head back for a target
// behind it), the arm on that side lifts, and the swoosh arc ends on the target's screen direction.
// Stage durations are the balance values.
import { describe, expect, it } from 'vitest';
import { balance } from '../../../content/balance';
import { MANIFEST, RIGS } from '../assets';
import { GROUND_FACTOR } from '../camera';
import { CLIPS_BY_RIG } from '../clips/index';
import { sampleFrame } from '../drawn';
import {
  facingOf,
  facingToward,
  facingView,
  GLANCE_FREEZE_MS,
  glanceSteps,
  glanceTiming,
  planGlance,
  resolveGlance,
} from '../glance';
import { apply, type Mat } from '../rigMath';
import { swooshArc } from '../swoosh';
import {
  FACINGS,
  type Clip,
  type Facing4,
  type GlanceRig,
  type GlanceStep,
  type ViewId,
} from '../types';

const RIGS_GLANCING: GlanceRig[] = ['merchant', 'citizen'];

/** 8 target directions in world tiles (y down), with the facing that looks at each. */
const DIRS: { name: string; x: number; y: number; toward: Facing4 }[] = [
  { name: 'E', x: 1, y: 0, toward: 'right' },
  { name: 'SE', x: 1, y: 1, toward: 'right' },
  { name: 'S', x: 0, y: 1, toward: 'front' },
  { name: 'SW', x: -1, y: 1, toward: 'left' },
  { name: 'W', x: -1, y: 0, toward: 'left' },
  { name: 'NW', x: -1, y: -1, toward: 'left' },
  { name: 'N', x: 0, y: -1, toward: 'back' },
  { name: 'NE', x: 1, y: -1, toward: 'right' },
];

function clipOf(rig: GlanceRig, name: string, view: ViewId): Clip {
  const byName = CLIPS_BY_RIG[rig];
  const c = byName[`${name}@${view}`] ?? byName[name];
  if (!c) throw new Error(`${rig}/${name}@${view} missing`);
  return c;
}

/** The step's frame at time t (end of a one-shot by default). */
function frameOf(rig: GlanceRig, step: GlanceStep, t?: number) {
  const clip = clipOf(rig, step.clip, step.view);
  return sampleFrame(RIGS[rig], step.view, clip, t ?? clip.durationMs);
}

/** A part is drawn mirrored on screen when its matrix flips, xor the rig's own mirror. */
const flipped = (m: Mat, rigMirror: boolean) => m[0] * m[3] - m[1] * m[2] < 0 !== rigMirror;

/** An arm's hand end (12 units below its shoulder pivot, as drawn hanging), rig units. */
function handTip(rig: GlanceRig, view: ViewId, arm: string, mats?: Map<string, Mat>) {
  const pivot = RIGS[rig].views[view].poses.base!.parts[arm]!.pivot;
  const [x, y] = mats ? apply(mats.get(arm)!, pivot[0], pivot[1] + 12) : [pivot[0], pivot[1] + 12];
  return { x, y };
}

describe('aimed glance (TF1-fix-2)', () => {
  for (const rig of RIGS_GLANCING)
    for (const facing of FACINGS)
      for (const d of DIRS) {
        const label = `${rig} facing ${facing}, target ${d.name}`;
        it(label, () => {
          const plan = planGlance(rig, facing, d);
          const body = facingView(facing);
          expect(plan.facing).toBe(facing);
          expect(plan.toward).toBe(d.toward);

          // Wind-up: the body stays; after the freeze the head alone snaps over the shoulder.
          const w = plan.windup;
          const aim = plan.aim!;
          expect([w.view, w.mirror]).toEqual([body.view, body.mirror]);
          const len = Math.hypot(d.x, d.y);
          const fwd = body.mirror ? -1 : 1;
          const behindSide = body.view === 'side' && d.x * fwd < -0.1 * len;
          const wantHead: ViewId = body.view !== 'side' || behindSide ? 'side' : 'front';
          expect(aim.head).toBe(wantHead);
          // Before the snap: nothing turned yet (the beat).
          const still = frameOf(rig, w, GLANCE_FREEZE_MS / 2);
          for (const f of Object.values(still.drawn.from)) expect(f.view).toBe(body.view);
          for (const t of [GLANCE_FREEZE_MS, w.ms! / 2, w.ms!]) {
            const { drawn, mats } = frameOf(rig, w, t);
            expect(drawn.body, label).toBe(body.view);
            expect(drawn.from.tunic!.view).toBe(body.view);
            expect(drawn.from['leg-l']!.view).toBe(body.view);
            const head = drawn.from.head!.view;
            expect(head, `${label} head`).toBe(wantHead);
            expect(drawn.from.hair!.view).toBe(head);
            if (wantHead === 'side') {
              // The side head looks toward the target's screen side (default right when dead on).
              const want = Math.abs(d.x) > 0.1 * len ? (d.x < 0 ? 'left' : 'right') : 'right';
              expect(plan.headSide).toBe(want);
              expect(flipped(mats.get('head')!, w.mirror), `${label} head side`).toBe(
                want === 'left',
              );
            } else {
              expect(plan.headSide).toBeNull();
            }
            for (const [part, f] of Object.entries(drawn.from))
              if (drawn.rp.parts[part]!.src)
                expect(MANIFEST.frames[`${rig}/${f.view}/${f.pose}/${part}`]).toBeDefined();
          }

          // The arm on the target's side lifts: its hand rises and moves toward the target.
          const end = frameOf(rig, w);
          const tip = handTip(rig, w.view, aim.arm, end.mats);
          const rest = handTip(rig, w.view, aim.arm);
          expect(tip.y, `${label} arm rises`).toBeLessThan(rest.y - 0.5);
          const screenDx = (tip.x - rest.x) * (w.mirror ? -1 : 1);
          if (body.view !== 'side') {
            expect(aim.arm).toBe(plan.headSide === 'left' ? 'arm-l' : 'arm-r');
            expect(Math.sign(screenDx), `${label} arm side`).toBe(
              plan.headSide === 'left' ? -1 : 1,
            );
          } else if (Math.abs(d.x) > 0.1 * len) {
            expect(Math.sign(screenDx), `${label} arm toward`).toBe(Math.sign(d.x));
          }

          // The swoosh arc ends on the target's screen direction and stays on its side.
          expect(aim.angle).toBeCloseTo(Math.atan2(d.y * GROUND_FACTOR, d.x), 9);
          const sx = Math.cos(aim.angle);
          const sy = Math.sin(aim.angle);
          const arc = swooshArc(aim.angle, 1);
          const tail = arc[arc.length - 1]!;
          expect((tail.dx * sx + tail.dy * sy) / Math.hypot(tail.dx, tail.dy)).toBeGreaterThan(
            0.99,
          );
          for (const p of arc) expect(p.dx * sx + p.dy * sy, `${label} arc`).toBeGreaterThan(0);
          // It appears piece by piece from the head outward.
          expect(swooshArc(aim.angle, 0.05).map((p) => p.alpha > 0)).toEqual([true, false, false]);

          // Look: body and head together in the view facing the target.
          const lk = plan.look;
          const want = facingView(d.toward);
          expect([lk.view, lk.mirror]).toEqual([want.view, want.mirror]);
          const look = frameOf(rig, lk, 300);
          expect(look.drawn.body).toBe(want.view);
          for (const f of Object.values(look.drawn.from)) expect(f.view).toBe(want.view);
          expect(flipped(look.mats.get('head')!, lk.mirror)).toBe(lk.mirror);

          // Caught: point and shout at the target from the look facing.
          const [pt, ...restCaught] = resolveGlance(plan, 'caught');
          expect(restCaught).toEqual([]);
          expect(pt!.stage).toBe('point');
          expect(pt!.clip).toBe('point');
          expect(facingOf(pt!.view, pt!.mirror)).toBe(d.toward);
          const point = frameOf(rig, pt!, 0);
          expect(point.drawn.body).toBe(want.view);
          expect(clipOf(rig, 'point', pt!.view)).toBe(
            CLIPS_BY_RIG[rig][`point@${pt!.view}`] ?? CLIPS_BY_RIG[rig].point,
          );

          // Clear: body and head back in the original facing.
          const back = resolveGlance(plan, 'clear');
          const last = back[back.length - 1]!;
          expect(last.stage).toBe('turnBack');
          expect([last.view, last.mirror]).toEqual([body.view, body.mirror]);
          const settled = frameOf(rig, last);
          expect(settled.drawn.body).toBe(body.view);
          for (const f of Object.values(settled.drawn.from)) expect(f.view).toBe(body.view);
          expect(flipped(settled.mats.get('head')!, last.mirror)).toBe(last.mirror);

          expect(glanceSteps(plan, 'clear').map((s) => s.stage)).toEqual([
            'windup',
            'look',
            'turnBack',
          ]);
        });
      }

  it('the side of a dead-ahead or dead-behind head turn is deterministic', () => {
    for (const rig of RIGS_GLANCING)
      for (const facing of ['front', 'back'] as const)
        for (const dir of [
          { x: 0, y: 1 },
          { x: 0, y: -1 },
          { x: 0.05, y: -1 },
        ]) {
          expect(planGlance(rig, facing, dir).headSide).toBe('right');
          expect(planGlance(rig, facing, dir, { seed: 7 }).headSide).toBe('left');
          expect(planGlance(rig, facing, dir, { seed: 8 }).headSide).toBe('right');
          expect(planGlance(rig, facing, dir, { seed: 7 })).toEqual(
            planGlance(rig, facing, dir, { seed: 7 }),
          );
        }
  });

  it('a mirrored rig and a facing in radians plan the same glance', () => {
    expect(planGlance('merchant', Math.PI, { x: 0, y: 1 }).facing).toBe('left');
    expect(planGlance('citizen', -Math.PI / 2, { x: 0, y: 1 }).facing).toBe('back');
    expect(facingToward({ x: 2, y: -0.5 })).toBe('right');
    for (const f of FACINGS) expect(facingOf(facingView(f).view, facingView(f).mirror)).toBe(f);
  });

  it("the user's examples: merchant at the shelf, theft at the counter; NPC pickpocketed from behind", () => {
    // Merchant facing the back shelf (up-screen), thief at the counter behind him to the left.
    const m = planGlance('merchant', 'back', { x: -2, y: 1.5 });
    expect([m.windup.view, m.headSide]).toEqual(['back', 'left']);
    expect(m.toward).toBe('left');
    // Merchant serving at the counter (facing front), theft at the far end of the counter, right.
    const c = planGlance('merchant', 'front', { x: 3, y: 0.2 });
    expect([c.windup.view, c.headSide, c.toward]).toEqual(['front', 'right', 'right']);
    // NPC walking right, pickpocket behind: the side head turns back over his shoulder (TF1-fix-3),
    // then he turns around.
    const n = planGlance('citizen', 'right', { x: -1, y: 0 });
    expect(frameOf('citizen', n.windup).drawn.from.head!.view).toBe('side');
    expect(n.headSide).toBe('left');
    // Walking right, thief down-screen: the front head over the side body.
    const f = planGlance('citizen', 'right', { x: 0.2, y: 1 });
    expect(frameOf('citizen', f.windup).drawn.from.head!.view).toBe('front');
    expect(n.toward).toBe('left');
    expect(resolveGlance(n, 'clear')[0]).toMatchObject({ view: 'side', mirror: false });
  });

  it('stage durations are the balance values (merchants and NPCs)', () => {
    const want: Record<GlanceRig, { windupMs: number; lookMs: number }> = {
      merchant: balance.merchants,
      citizen: balance.npcGlance,
    };
    for (const rig of RIGS_GLANCING) {
      expect(glanceTiming(rig)).toMatchObject({
        windup: want[rig].windupMs,
        look: want[rig].lookMs,
      });
      for (const facing of FACINGS) {
        const plan = planGlance(rig, facing, { x: -1, y: -1 });
        expect(plan.windup.ms).toBe(want[rig].windupMs);
        expect(plan.look.ms).toBe(want[rig].lookMs);
        for (const view of ['front', 'side', 'back'] as const) {
          for (const name of ['glanceShoulder', 'glanceShoulderFlip', 'glanceWindup'])
            expect(clipOf(rig, name, view).durationMs, `${rig} ${name}@${view}`).toBe(
              want[rig].windupMs,
            );
          expect(clipOf(rig, 'glanceStare', view).durationMs).toBe(want[rig].lookMs);
        }
      }
    }
  });

  it('old wind-up clip names play the over-the-shoulder wind-up', () => {
    for (const rig of RIGS_GLANCING)
      for (const [old, now] of [
        ['glanceHead', 'glanceShoulder'],
        ['glanceHeadFlip', 'glanceShoulderFlip'],
        ['glanceWindup', 'glanceShoulder'],
      ] as const)
        for (const view of ['front', 'side', 'back'] as const)
          expect(clipOf(rig, old, view)).toBe(clipOf(rig, now, view));
  });
});
