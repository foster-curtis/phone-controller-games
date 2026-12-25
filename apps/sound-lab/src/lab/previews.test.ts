// Preview mapping, countdown click regeneration and bank edit ops (no engine needed).
import { describe, expect, it } from 'vitest';
import { bank } from '../../../sunny-side/src/audio/sounds';
import { addSound, removeSound, setNote, setTuning, usedBy } from './bankOps';
import { bumpAmount, clickRate, mixScript, withClickRate } from './previews';
import { PARAMS, paramAt, withParam } from './zzfxParams';

describe('previews', () => {
  it('maps bump speed like the cue director', () => {
    expect(bumpAmount(59)).toBeNull();
    expect(bumpAmount(60)).toBe(0);
    expect(bumpAmount(480)).toBeCloseTo(0.5, 5);
    expect(bumpAmount(1200)).toBe(1);
  });

  it('regenerates the real countdown at 4 clicks/s unchanged', () => {
    const steps = bank.sounds.countdown.sequence;
    expect(withClickRate(steps, 4)).toEqual(steps);
    expect(clickRate(steps)).toBe(4);
  });

  it('changes the click count and keeps beeps and the boom', () => {
    const steps = withClickRate(bank.sounds.countdown.sequence, 8);
    const clicks = steps.filter((s) => s.sound === 'stove_click');
    expect(clicks.length).toBe(16);
    expect(clicks.every((s) => s.at >= 1000 && s.at < 2950)).toBe(true);
    expect(steps.filter((s) => s.sound === 'count_beep')).toHaveLength(3);
    expect(steps.at(-1)).toEqual({ at: 2950, sound: 'burner_ignite' });
    expect(withClickRate(steps, 0).some((s) => s.sound === 'stove_click')).toBe(false);
  });

  it('scripts a repeatable scrum with the KO chime 500 ms after the ring-out', () => {
    const a = mixScript(3);
    expect(a).toEqual(mixScript(3));
    const hot = a.find((e) => e.cue === 'ring_out_hot')!;
    expect(a.find((e) => e.cue === 'score_ko')!.at - hot.at).toBe(500);
    expect(a.filter((e) => e.cue === 'egg_bump').length).toBeGreaterThan(10);
  });
});

describe('bank ops and params', () => {
  it('knows 21 params and pads with ZzFX defaults', () => {
    expect(PARAMS).toHaveLength(21);
    expect(paramAt([1], 5)).toBe(0.1);
    expect(withParam([1], 2, 300)).toEqual([1, 0.05, 300]);
  });

  it('adds, edits and removes without touching the input', () => {
    const b0 = bank as never as Parameters<typeof usedBy>[0];
    const b1 = addSound(b0, 'zap', [1, 0, 440]);
    expect(Object.keys(b1.sounds).at(-1)).toBe('zap');
    expect(() => addSound(b1, 'zap', [1])).toThrow();
    expect(() => addSound(b1, 'Bad', [1])).toThrow();
    expect(usedBy(b1, 'count_beep')).toEqual(['countdown']);
    expect(() => removeSound(b1, 'count_beep')).toThrow(/countdown/);
    const b2 = setNote(setTuning(b1, 'zap', { volume: 1, max: 1, windowMs: 1 }), 'zap', 'hi');
    expect(removeSound(b2, 'zap')).toEqual(b0);
    expect(b0.sounds).not.toHaveProperty('zap');
  });
});
