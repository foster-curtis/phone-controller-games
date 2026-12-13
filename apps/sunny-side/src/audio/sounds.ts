// Sunny Side Slam's sound bank and cue tuning (SPEC §6.10; starter bank: audio brief v1.1
// appendix). TV only: the host imports it, phones never do. Between the markers the sound lab
// writes this file (`pnpm dev:sound-lab`, Save); the layout is `@pcg/audio-kit`'s bank file
// contract (packages/audio-kit/src/bankFile.ts). The sounds are Foster's to tune.
import type { SoundBankFile } from '@pcg/audio-kit';

// @pcg-audio-bank:begin (generated: edit in the sound lab, `pnpm dev:sound-lab`, or by hand in the same layout)
export const bank = {
  // prettier-ignore
  sounds: {
    count_beep: [1, 0, 784, 0, 0.06, 0.08, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8], // soft G5, in key
    click_snap: [2.5, 0.05, 2400, 0, 0.003, 0.012, 4, 1, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0.6, 0, 0, 900], // 15 ms high-passed snap
    click_body: [2, 0, 140, 0, 0.002, 0.015, 5, 1, -20, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, -2500], // tiny low thump under the snap
    fw_breath: [1.5, 0.05, 300, 0.09, 0.05, 0.12, 4, 1, 4, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.7, 0, 0, -700], // the "f"
    fw_boom: [2.5, 0.05, 55, 0.04, 0.12, 0.45, 0, 1, 1.2, 0, 0, 0, 0, 0.4, 0, 0, 0, 0.7, 0.08, 0, -400], // the low "whoomp"
    egg_bump: [1.6, 0.1, 180, 0, 0.01, 0.09, 0, 2.2, -14, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.5, 0.02, 0, -1600],
    slam_tick: [0.7, 0, 400, 0, 0.01, 0.04, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6],
    slam_max: [1.1, 0, 1046, 0, 0.04, 0.3, 0, 1, 0, 0, 0, 0, 0.05, 0, 0, 0, 0, 0.7, 0.02, 0.2],
    slam_release: [2, 0.1, 120, 0.01, 0.04, 0.22, 0, 2.5, -9, 0, 0, 0, 0, 0.8, 0, 0, 0.02, 0.6, 0.05, 0, -900],
    ro_g: [1.1, 0, 392, 0.01, 0.06, 0.04, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, -1800],
    ro_fs: [1.1, 0, 370, 0.01, 0.06, 0.04, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, -1800],
    ro_f: [1.1, 0, 349, 0.01, 0.06, 0.04, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, -1800],
    ro_e_hold: [1.1, 0, 330, 0.01, 0.12, 0.25, 2, 1, -1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0.35, -1800],
    ring_out_sizzle: [1.2, 0.1, 1500, 0.02, 0.3, 0.35, 4, 1, -1, 0, 0, 0, 0, 2.5, 0, 0, 0, 0.5, 0.1, 0.6, 2800],
    ghost_spawn: [0.9, 0.1, 200, 0.15, 0.2, 0.35, 4, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 2400],
    ghost_windup: [0.7, 0, 300, 0.35, 0.05, 0.05, 4, 1, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 1800],
    ghost_pulse: [1.2, 0.1, 90, 0, 0.05, 0.3, 4, 1, -2, 0, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.05, 0, -2000],
    shrink_warn: [0.8, 0.1, 1200, 0.05, 0.4, 0.3, 4, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0.4, 0.1, 0.5, 3000],
    shrink_start: [1, 0.05, 220, 0.02, 0.3, 0.4, 2, 1, -2, 0, 0, 0, 0, 0.5, 0, 0, 0, 0.6, 0.1, 0, -1200],
    score_ko: [1, 0, 1318, 0, 0.03, 0.15, 1, 1, 0, 0, 440, 0.05, 0, 0, 0, 0, 0, 0.7],
    score_survivor: [1.2, 0, 784, 0, 0.08, 0.35, 1, 1, 0, 0, 262, 0.08, 0.12, 0, 0, 0, 0, 0.7, 0.03],
    emoji_pop: [0.5, 0.2, 700, 0, 0.01, 0.06, 0, 1, 18, 0, 0, 0, 0, 0, 0, 0, 0, 0.5],
    player_join: [0.7, 0, 587, 0, 0.03, 0.12, 1, 1, 0, 0, 294, 0.05, 0, 0, 0, 0, 0, 0.6],
    ready: [0.7, 0, 880, 0, 0.02, 0.08, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6],
    stove_click: { layers: [{ at: 0, sound: 'click_snap' }, { at: 0, sound: 'click_body' }] },
    burner_ignite: { layers: [{ at: 0, sound: 'fw_breath' }, { at: 50, sound: 'fw_boom' }] }, // the "f" leads the boom by 50 ms
    countdown: { sequence: [ // "3" at 0, "2" at 1000, "1" at 2000; play starts at 3000
      { at: 0, sound: 'count_beep' },
      { at: 1000, sound: 'count_beep' },
      { at: 2000, sound: 'count_beep' },
      { at: 1000, sound: 'stove_click' },
      { at: 1250, sound: 'stove_click' },
      { at: 1500, sound: 'stove_click' },
      { at: 1750, sound: 'stove_click' },
      { at: 2000, sound: 'stove_click' },
      { at: 2250, sound: 'stove_click' },
      { at: 2500, sound: 'stove_click' },
      { at: 2750, sound: 'stove_click' },
      { at: 2950, sound: 'burner_ignite' }, // fw_boom lands at 3000, exactly when play starts
    ] },
    ring_out: { sequence: [
      { at: 0, sound: 'ro_g' },
      { at: 90, sound: 'ro_fs' },
      { at: 180, sound: 'ro_f' },
      { at: 270, sound: 'ro_e_hold' },
    ] },
    ring_out_hot: { sequence: [
      { at: 0, sound: 'ring_out_sizzle' },
      { at: 0, sound: 'ro_g' },
      { at: 90, sound: 'ro_fs' },
      { at: 180, sound: 'ro_f' },
      { at: 270, sound: 'ro_e_hold' },
    ] },
  },
  tuning: {
    countdown: { volume: 0.7, max: 1, windowMs: 3000, priority: 7, nominalMs: 3000 },
    burner_ignite: { volume: 0.8, max: 1, windowMs: 2000, priority: 7 },
    egg_bump: {
      volume: 0.6,
      max: 4,
      windowMs: 150,
      priority: 5,
      scale: { volume: [0.3, 0.9], pitch: [1.2, 0.85] },
    },
    slam_tick: { volume: 0.4, max: 3, windowMs: 100, priority: 4 },
    slam_max: { volume: 0.6, max: 2, windowMs: 300, priority: 6 },
    slam_release: {
      volume: 0.8,
      max: 3,
      windowMs: 150,
      priority: 8,
      scale: { volume: [0.6, 1], pitch: [1.1, 0.8] },
    },
    ring_out: { volume: 0.9, max: 2, windowMs: 400, priority: 9 },
    ring_out_hot: { volume: 0.9, max: 2, windowMs: 400, priority: 9 },
    ghost_spawn: { volume: 0.5, max: 2, windowMs: 400, priority: 4 },
    ghost_windup: { volume: 0.4, max: 3, windowMs: 300, priority: 4 },
    ghost_pulse: { volume: 0.6, max: 3, windowMs: 200, priority: 4 },
    shrink_warn: { volume: 0.5, max: 1, windowMs: 2000, priority: 6 },
    shrink_start: { volume: 0.6, max: 1, windowMs: 5000, priority: 6 },
    score_ko: { volume: 0.5, max: 3, windowMs: 150, priority: 6 },
    score_survivor: { volume: 0.7, max: 1, windowMs: 1000, priority: 7 },
    emoji_pop: { volume: 0.25, max: 2, windowMs: 300, priority: 1 },
    player_join: { volume: 0.4, max: 2, windowMs: 300, priority: 2 },
    ready: { volume: 0.4, max: 3, windowMs: 200, priority: 2 },
  },
} satisfies SoundBankFile;
// @pcg-audio-bank:end

/** Every id the director can `play()`: the cues with tuning. */
export type CueId = keyof typeof bank.tuning;
