// D12 (C4 redesign, SPEC §6.10, §6.21, §11 #41; TF1-fix-5): the coin look-down and pick-up clips are
// drawn in the side view only, whatever view the rig faces, name only parts the citizen rig has, last
// as long as the sim's stages, and reach down to the ground ahead of the feet.
import { describe, expect, it } from 'vitest';
import { balance } from '../../../content';
import { RIGS } from '../assets';
import { CLIPS, CLIPS_BY_RIG } from '../clips/index';
import { SIDE_ONLY_CLIPS, coinPoseMirror } from '../clips/citizen';
import { attachPoint } from '../rigMath';
import { drawnPose, sampleFrame } from '../drawn';
import { VIEW_IDS, type Clip, type ViewId } from '../types';

const citizen = RIGS.citizen;
const NAMES = ['coinLook', 'coinPickUp'] as const;
/** The clip a rig facing `view` plays (as rig.ts picks it: `<clip>@<view>` first). */
const clipFor = (name: string, view: ViewId): Clip =>
  (CLIPS[`citizen/${name}@${view}`] ?? CLIPS[`citizen/${name}`])!;
const times = (clip: Clip) =>
  Array.from({ length: 31 }, (_, i) => Math.round((i / 30) * clip.durationMs));

describe('D12: coin look-down and pick-up (side view only)', () => {
  it('every rig view used by the two clips is the side view, from every facing view', () => {
    for (const name of NAMES)
      for (const view of VIEW_IDS) {
        const clip = clipFor(name, view);
        expect(clip, `${name}@${view}`).toBeDefined();
        for (const t of times(clip)) {
          const d = drawnPose(citizen, view, clip, t);
          expect(d.body, `${name} facing ${view} at ${t}`).toBe('side');
          for (const [part, from] of Object.entries(d.from))
            expect(from.view, `${name} facing ${view} at ${t}: ${part}`).toBe('side');
        }
      }
    expect([...SIDE_ONLY_CLIPS].sort()).toEqual([...NAMES].sort());
  });

  it('the clips name only parts the citizen side view has', () => {
    const side = new Set(
      Object.values(citizen.views.side.poses).flatMap((p) => Object.keys(p.parts)),
    );
    for (const name of NAMES)
      for (const view of VIEW_IDS) {
        const clip = clipFor(name, view);
        for (const part of Object.keys(clip.tracks)) expect(side.has(part), part).toBe(true);
        for (const s of clip.stages ?? [])
          for (const part of Object.keys(s.parts ?? {})) expect(side.has(part), part).toBe(true);
        expect(clip.pose, 'drawn in the base side pose').toBeUndefined();
      }
  });

  it('only the citizen rig has them (NPCs and players share it), timed from the balance', () => {
    expect(CLIPS_BY_RIG.merchant.coinLook).toBeUndefined();
    expect(CLIPS_BY_RIG.guard.coinPickUp).toBeUndefined();
    expect(clipFor('coinLook', 'side').durationMs).toBe(balance.coins.lookMs);
    expect(clipFor('coinPickUp', 'side').durationMs).toBe(balance.coins.pickUpMs);
    for (const name of NAMES) expect(clipFor(name, 'side').loop).toBe(false);
  });

  it('looks down (head and body tip forward), then bends with the hand near the ground ahead', () => {
    const look = clipFor('coinLook', 'side');
    const end = sampleFrame(citizen, 'side', look, look.durationMs).sample;
    expect(end.get('head')?.rot ?? 0).toBeGreaterThan(15);
    expect(end.get('tunic')?.rot ?? 0).toBeGreaterThan(5);
    const pick = clipFor('coinPickUp', 'side');
    const [fx, fy] = citizen.foot;
    let lowest = -Infinity;
    let at = 0;
    for (const t of times(pick)) {
      const f = sampleFrame(citizen, 'side', pick, t);
      const hand = attachPoint(f.drawn.rp, f.mats, 'hand')!;
      if (hand[1] > lowest) [lowest, at] = [hand[1], hand[0]];
    }
    // Feet at y 55 (rig units): the hand gets within a few units of the ground, ahead of the feet.
    expect(lowest).toBeGreaterThan(fy - 6);
    expect(at).toBeGreaterThan(fx + 8);
    // The bend starts where the look-down ends and ends standing straight.
    const start = sampleFrame(citizen, 'side', pick, 0).sample;
    expect(start.get('tunic')?.rot).toBeCloseTo(end.get('tunic')?.rot ?? 0);
    expect(start.get('head')?.rot).toBeCloseTo(end.get('head')?.rot ?? 0);
    const last = sampleFrame(citizen, 'side', pick, pick.durationMs).sample;
    expect(last.get('tunic')?.rot ?? 0).toBeCloseTo(0);
  });

  it('mirrors toward the coin: screen-left facings mirror, right and straight up/down do not', () => {
    expect(coinPoseMirror(0)).toBe(false);
    expect(coinPoseMirror(Math.PI)).toBe(true);
    expect(coinPoseMirror(Math.PI * 0.75)).toBe(true);
    expect(coinPoseMirror(Math.PI / 2)).toBe(false);
    expect(coinPoseMirror(-Math.PI / 2)).toBe(false);
  });
});
