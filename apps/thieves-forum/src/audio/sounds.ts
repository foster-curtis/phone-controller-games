// Thieves' Forum's sound bank and cue tuning (SPEC §6.20, §12.8; starter bank: BUILD_PLAN §11). TV
// only: the host imports it, phones never do. Between the markers the sound lab writes this file
// (`pnpm dev:sound-lab`, Save); the layout is `@pcg/audio-kit`'s bank file contract
// (packages/audio-kit/src/bankFile.ts). The sounds are the user's to tune (BUILD_PLAN §2, C6).
// No sound for a grab, a pickpocket or a tip payout: it would reveal the thief (SPEC §6.11).
import type { SoundBankFile } from '@pcg/audio-kit';

// @pcg-audio-bank:begin (generated: edit in the sound lab, `pnpm dev:sound-lab`, or by hand in the same layout)
export const bank = {
  // prettier-ignore
  sounds: {
    coin_clink: [1, 0.05, 1174, 0, 0.02, 0.12, 1, 1, 0, 0, 587, 0.04, 0, 0, 0, 0, 0, 0.7],
    glance_swoosh: [1.1, 0.05, 260, 0.35, 0.08, 0.12, 4, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 900],
    shout_th: [1, 0.05, 1800, 0.01, 0.03, 0.05, 4, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0.6, 0, 0, 2500],
    shout_ie: [1.8, 0.05, 392, 0.02, 0.16, 0.16, 2, 1.4, 3, -0.4, 0, 0, 0, 0.2, 0, 0, 0, 0.8, 0.04, 0, -2400],
    thief_shout: { layers: [{ at: 0, sound: 'shout_th' }, { at: 50, sound: 'shout_ie' }] },
    whistle_blast: [1, 0.02, 2349, 0.01, 0.12, 0.05, 0, 1, 0, 0, 0, 0, 0.03, 0.3, 0, 0, 0, 0.8],
    guard_whistle: { sequence: [
      { at: 0, sound: 'whistle_blast' },
      { at: 210, sound: 'whistle_blast' },
    ] },
    gate_creak: [1.2, 0.05, 92, 0.12, 0.35, 0.25, 2, 1.6, 0.6, 0, 0, 0, 0.09, 0.4, 0, 0, 0, 0.7, 0.1, 0.3, -1500],
    stocks_wood: [1.8, 0.05, 110, 0, 0.02, 0.14, 0, 2, -6, 0, 0, 0, 0, 0.6, 0, 0, 0, 0.5, 0.03, 0, -900],
    stocks_iron: [0.9, 0.05, 880, 0, 0.02, 0.22, 1, 2.5, 0, 0, 311, 0.02, 0, 0, 0, 0, 0, 0.5, 0.04, 0, 600],
    stocks_clank: { layers: [{ at: 0, sound: 'stocks_wood' }, { at: 45, sound: 'stocks_iron' }] },
    bell_low: [1.4, 0, 293.7, 0, 0.08, 0.85, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.06],
    bell_high: [0.6, 0, 880, 0, 0.03, 0.5, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.05],
    round_bell: { layers: [{ at: 0, sound: 'bell_low' }, { at: 0, sound: 'bell_high' }] },
    reveal_pop: [1, 0.05, 440, 0, 0.02, 0.09, 1, 1, 10, 0, 147, 0.03, 0, 0, 0, 0, 0, 0.7],
    horn_d: [1, 0, 293.7, 0.02, 0.1, 0.08, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.02, 0, -2200],
    horn_a: [1, 0, 440, 0.02, 0.1, 0.08, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.02, 0, -2400],
    horn_d_hold: [1.1, 0, 587.3, 0.02, 0.45, 0.35, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.03, 0.05, -2600],
    fanfare: { sequence: [
      { at: 0, sound: 'horn_d' },
      { at: 160, sound: 'horn_d' },
      { at: 320, sound: 'horn_a' },
      { at: 520, sound: 'horn_d_hold' },
    ] },
    fw_rise: [0.6, 0.05, 500, 0.05, 0.25, 0.08, 0, 1, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0.7],
    fw_burst: [2.2, 0.1, 70, 0.005, 0.08, 0.5, 4, 1, -0.6, 0, 0, 0, 0, 1.2, 0, 0.1, 0, 0.5, 0.1, 0.2, -1200],
    firework: { sequence: [
      { at: 0, sound: 'fw_rise' },
      { at: 380, sound: 'fw_burst' },
    ] },
    amb_vendor_1: [0.8, 0.1, 220, 0.05, 0.25, 0.2, 2, 1.3, 1.2, -0.15, 0, 0, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -900],
    amb_vendor_2: [0.8, 0.1, 165, 0.06, 0.3, 0.25, 2, 1.3, -0.5, 0, 37, 0.16, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -800],
    amb_vendor_3: [0.8, 0.1, 294, 0.04, 0.2, 0.25, 2, 1.2, -1.2, 0, 0, 0, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -1100],
    amb_pottery_1: [0.7, 0.1, 1320, 0, 0.01, 0.14, 1, 1.8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.02],
    amb_pottery_2: [0.7, 0.1, 990, 0, 0.01, 0.1, 1, 1.8, 0, 0, 260, 0.05, 0, 0, 0, 0, 0, 0.5, 0.02],
    coin_tick: [0.6, 0.1, 1760, 0, 0.01, 0.06, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6],
    amb_coins: { sequence: [
      { at: 0, sound: 'coin_tick' },
      { at: 230, sound: 'coin_tick' },
      { at: 430, sound: 'coin_tick' },
      { at: 690, sound: 'coin_tick' },
    ] },
    amb_cart: [1.3, 0.1, 80, 0.15, 0.5, 0.3, 4, 1, 0, 0, 0, 0, 0.14, 0.8, 0, 0, 0, 0.6, 0.05, 0.3, -500],
    hee: [0.8, 0.05, 520, 0.03, 0.18, 0.06, 2, 1.5, 2, 0, 0, 0, 0, 0.4, 0, 0, 0, 0.8, 0, 0.2, -1800],
    haw: [1, 0.05, 210, 0.02, 0.25, 0.14, 2, 1.5, -1, 0, 0, 0, 0, 0.5, 0, 0, 0, 0.8, 0, 0.2, -1200],
    amb_donkey: { sequence: [
      { at: 0, sound: 'hee' },
      { at: 290, sound: 'haw' },
      { at: 800, sound: 'hee' },
      { at: 1090, sound: 'haw' },
    ] },
    bark: [1, 0.1, 300, 0.005, 0.04, 0.08, 2, 1.8, -8, 0, 0, 0, 0, 0.8, 0, 0, 0, 0.7, 0.02, 0, -900],
    amb_dog: { sequence: [
      { at: 0, sound: 'bark' },
      { at: 260, sound: 'bark' },
    ] },
    amb_fountain: [0.7, 0.1, 900, 0.2, 0.5, 0.25, 4, 1, 0, 0, 0, 0, 0, 1.5, 0, 0, 0, 0.6, 0.05, 0.5, 1400],
  },
  tuning: {
    thief_shout: { volume: 0.9, max: 2, windowMs: 600, priority: 9 },
    guard_whistle: { volume: 0.7, max: 1, windowMs: 800, priority: 8 },
    stocks_clank: { volume: 0.8, max: 2, windowMs: 500, priority: 7 },
    coin_clink: { volume: 0.6, max: 3, windowMs: 300, priority: 7 },
    glance_swoosh: { volume: 0.45, max: 4, windowMs: 400, priority: 6 },
    gate_creak: { volume: 0.6, max: 1, windowMs: 1000, priority: 5 },
    round_bell: { volume: 0.8, max: 1, windowMs: 1000, priority: 8 },
    reveal_pop: { volume: 0.6, max: 3, windowMs: 300, priority: 5 },
    fanfare: { volume: 0.8, max: 1, windowMs: 3000, priority: 8 },
    firework: { volume: 0.5, max: 3, windowMs: 600, priority: 3 },
    amb_vendor_1: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_vendor_2: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_vendor_3: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_pottery_1: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_pottery_2: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_coins: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_cart: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_donkey: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_dog: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
    amb_fountain: { volume: 0.25, max: 1, windowMs: 1000, priority: 1, bus: 'music' },
  },
  notes: {
    thief_shout: 'THIEF!: a hissed th, then a wordless yelp; the loudest sound, ducks the music',
    guard_whistle:
      'guard spots a thief or answers a shout (150 ms after it): two trilled blasts, ducks the music',
    stocks_clank: 'a thief is locked in the stocks: wood thunk, iron latch, ducks the music',
    coin_clink: 'coin toss and catch payout: bright two-note clink; a catch ducks the music',
    glance_swoosh: 'merchant wind-up: a rising breath, the fair warning players listen for',
    gate_creak: 'guard reinforcement through the gate: slow, juddering hinge',
    round_bell: 'play starts, and hands up: struck bronze',
    reveal_pop: 'each reveal card: small pluck',
    fanfare: 'first place on the podium: short horn call, D D A D, ducks the music',
    firework: 'each podium firework burst: whistle, then a soft boom',
    amb_vendor_1: 'market one-shot: wordless vendor call, rising',
    amb_vendor_2: 'market one-shot: wordless vendor call, low with a step',
    amb_vendor_3: 'market one-shot: wordless vendor call, falling',
    amb_pottery_1: 'market one-shot: pottery clink, high',
    amb_pottery_2: 'market one-shot: pottery clink, lower with a tick',
    amb_coins: 'market one-shot: coins counted on a counter',
    amb_cart: 'market one-shot: a cart wheel rumbling by',
    amb_donkey: 'market one-shot: hee-haw, twice',
    amb_dog: 'market one-shot: a distant dog, two barks',
    amb_fountain: 'market one-shot: fountain trickle',
  },
} satisfies SoundBankFile;
// @pcg-audio-bank:end

/** Every id the host can `play()`: the cues with tuning. */
export type CueId = keyof typeof bank.tuning;
