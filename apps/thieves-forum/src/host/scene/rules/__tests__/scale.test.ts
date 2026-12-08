// How to play scenes use the live game's scale and counter positions (SPEC §6.3, §6.6, §6.19;
// BUILD_PLAN [TF15-fix-2], user C3 note): stalls and merchants at the world scene's scale ratios,
// citizens and guards at the rig's own scale, and a browsing character at the layout's customer spot.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import { GROUND_FACTOR, MAP_UNIT_PX, TILE_PX } from '../../../render/camera';
import { stallBox } from '../../placement';
import { RULES_SCRIPTS } from '../scripts';
import { stepAt } from '../types';

const withStalls = RULES_SCRIPTS.filter((s) => s.stalls.length > 0);

describe('rules scenes at the live scale', () => {
  it('covers the seven cards, five of them with stalls', () => {
    expect(RULES_SCRIPTS).toHaveLength(7);
    expect(withStalls.map((s) => s.id)).toEqual([
      'denarii',
      'swipe',
      'distract',
      'guards',
      'catch',
    ]);
  });

  it.each(withStalls.map((s) => [s.id, s] as const))(
    '%s: stall unit and merchant scale come from the layout slot, citizens are unscaled',
    (_id, s) => {
      for (const st of s.stalls) {
        const slot = CONTENT.layout.stalls[st.slot]!;
        expect(slot.shop).toBe(st.shop);
        // The world scene's px per stall unit, and its merchant ratio (`market.ts`: unitPx / MAP_UNIT_PX).
        expect(st.unit).toBeCloseTo(stallBox(slot).unitPx, 9);
        const merchants = s.actors.filter((a) => a.stall?.id === st.id);
        expect(merchants.length).toBeGreaterThan(0);
        for (const m of merchants) expect(m.scale).toBeCloseTo(st.unit / MAP_UNIT_PX, 9);
      }
      for (const a of s.actors.filter((x) => !x.stall && x.rig !== 'merchant'))
        expect(a.scale ?? 1, a.id).toBe(1);
    },
  );

  it('walking-out merchants use the same scale as their stall merchant', () => {
    const d = RULES_SCRIPTS.find((s) => s.id === 'distract')!;
    const scale = d.actors.find((a) => a.id === 'merchant')!.scale;
    expect(d.actors.find((a) => a.id === 'merchantOut')!.scale).toBe(scale);
  });

  it.each(withStalls.map((s) => [s.id, s] as const))(
    '%s: whoever browses stands at the layout counter spot of their stall, facing it',
    (_id, s) => {
      let checked = 0;
      for (const a of s.actors) {
        if (a.stall) continue;
        a.steps.forEach((step, i) => {
          if (step.clip !== 'browse' && step.clip !== 'throw') return;
          const next = a.steps[i + 1]?.t ?? s.loopMs;
          const t = (step.t + next) / 2;
          if (stepAt(a.steps, t) !== i) return;
          const p = a.pos(t);
          // The stall this character is at: the one whose browse segment contains his x.
          const hit = s.stalls.find((st) => {
            const slot = CONTENT.layout.stalls[st.slot]!;
            const px = (tx: number) => st.x + (tx - slot.footprint.x) * TILE_PX;
            return p.x >= px(slot.customer.x0) - 0.5 && p.x <= px(slot.customer.x1) + 0.5;
          });
          expect(hit, `${a.id} at ${t} is at a stall`).toBeDefined();
          const slot = CONTENT.layout.stalls[hit!.slot]!;
          // Counter front: stall top + the sort line; customer stands `slot.customer.y - counterY` tiles in front.
          const box = stallBox(slot);
          const front = hit!.y + (box.sortY - box.y);
          const foot = front + (slot.customer.y - slot.counterY) * TILE_PX * GROUND_FACTOR;
          expect(p.y, `${a.id} foot`).toBeCloseTo(foot, 6);
          // Browsing faces the counter; a toss faces where the coin goes.
          if (step.clip === 'browse') expect(step.view, `${a.id} faces the counter`).toBe('back');
          checked++;
        });
      }
      expect(checked).toBeGreaterThan(0);
    },
  );
});
