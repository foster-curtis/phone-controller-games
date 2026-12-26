// The podium song (SPEC §6.20, BUILD_PLAN §11): warm, proud, a little cheeky, about 108 BPM in D major
// pentatonic. Intensity 0 plays while 4th to 2nd are revealed: a frame drum that fills in bar by bar over a
// low drone. Intensity 1, once first place is shown, is the full 16-bar tune, always from its first bar,
// looping until the lobby. No crowd. Original music.
import type { Song, SongContext, SongInstance } from '@pcg/audio-kit';
import { createRig, pitches, type Bars } from './rig';

// ---- Tuning ---------------------------------------------------------------------------------------
const BPM = 108;
const STEP_S = 60 / BPM / 4;
const BAR_S = STEP_S * 16;
/** The drone under the build, and under the tune. */
const DRONE = { build: 1, tune: 0.45 } as const;

const TUNE: Bars = [
  [
    [0, 'D5'],
    [3, 'A4'],
    [4, 'B4'],
    [6, 'A4'],
    [8, 'F#4'],
    [12, 'A4'],
  ],
  [
    [0, 'B4'],
    [4, 'A4'],
    [6, 'F#4'],
    [8, 'E4'],
    [14, 'F#4'],
  ],
  [
    [0, 'D4'],
    [2, 'F#4'],
    [4, 'A4'],
    [8, 'B4'],
    [11, 'A4'],
    [12, 'F#4'],
  ],
  [
    [0, 'E4'],
    [4, 'F#4'],
    [8, 'A4'],
  ],
  [
    [0, 'D5'],
    [3, 'A4'],
    [4, 'B4'],
    [6, 'A4'],
    [8, 'F#4'],
    [12, 'A4'],
  ],
  [
    [0, 'B4'],
    [2, 'D5'],
    [4, 'E5'],
    [8, 'D5'],
    [12, 'B4'],
  ],
  [
    [0, 'A4'],
    [3, 'F#4'],
    [4, 'A4'],
    [6, 'B4'],
    [8, 'D5'],
    [12, 'E5'],
  ],
  [
    [0, 'D5'],
    [6, 'A4'],
    [8, 'D5'],
  ],
  [
    [0, 'F#5'],
    [4, 'E5'],
    [6, 'D5'],
    [8, 'B4'],
    [12, 'D5'],
  ],
  [
    [0, 'E5'],
    [4, 'D5'],
    [6, 'B4'],
    [8, 'A4'],
  ],
  [
    [0, 'B4'],
    [2, 'D5'],
    [4, 'B4'],
    [6, 'A4'],
    [8, 'F#4'],
    [12, 'E4'],
  ],
  [
    [0, 'F#4'],
    [3, 'A4'],
    [6, 'F#4'],
    [8, 'E4'],
  ],
  [
    [0, 'D5'],
    [3, 'A4'],
    [4, 'B4'],
    [6, 'A4'],
    [8, 'F#4'],
    [12, 'A4'],
  ],
  [
    [0, 'B4'],
    [4, 'A4'],
    [6, 'B4'],
    [8, 'D5'],
    [12, 'E5'],
  ],
  [
    [0, 'F#5'],
    [3, 'E5'],
    [4, 'D5'],
    [8, 'B4'],
    [10, 'A4'],
    [12, 'B4'],
  ],
  [
    [0, 'D5'],
    [4, 'A4'],
    [8, 'D5'],
  ],
];

const CHORDS = {
  D: ['D3', 'A3', 'D4'],
  B: ['B2', 'F#3', 'B3'],
  A: ['A2', 'E3', 'A3'],
  E: ['E3', 'B3', 'E4'],
} as const;
const HARMONY: readonly (keyof typeof CHORDS)[] = [
  'D',
  'B',
  'D',
  'A',
  'D',
  'B',
  'A',
  'D',
  'B',
  'E',
  'B',
  'A',
  'D',
  'B',
  'A',
  'D',
];

/** The flute: long tones under the first half, the tune's own line through the middle, a last flourish. */
const FLUTE: Bars = [
  [[0, 'F#4', 3.6]],
  [[0, 'D4', 3.6]],
  [[0, 'F#4', 3.6]],
  [
    [0, 'E4', 1.8],
    [8, 'A4', 1.8],
  ],
  [[0, 'F#4', 3.6]],
  [
    [0, 'D4', 1.8],
    [8, 'F#4', 1.8],
  ],
  [[0, 'E4', 3.6]],
  [
    [0, 'F#4', 1.4],
    [8, 'A4', 1.8],
  ],
  [
    [0, 'F#5', 0.9],
    [4, 'E5', 0.4],
    [6, 'D5', 0.4],
    [8, 'B4', 0.9],
    [12, 'D5', 0.9],
  ],
  [
    [0, 'E5', 0.9],
    [4, 'D5', 0.4],
    [6, 'B4', 0.4],
    [8, 'A4', 1.8],
  ],
  [
    [0, 'D5', 1.8],
    [8, 'B4', 1.8],
  ],
  [[0, 'A4', 3.4]],
  [[0, 'F#4', 3.6]],
  [
    [0, 'D4', 1.8],
    [8, 'F#4', 1.8],
  ],
  [
    [0, 'A4', 1.8],
    [8, 'E5', 1.8],
  ],
  [[0, 'F#5', 2.4]],
];

export const PODIUM_BARS = TUNE.length;
export const podiumNotes: readonly string[] = [
  ...pitches(TUNE),
  ...pitches(FLUTE),
  ...Object.values(CHORDS).flat(),
];

function create(ctx: SongContext): SongInstance {
  const { tone } = ctx;
  const rig = createRig(ctx);
  const drum = rig.drum(-16, rig.layer('drum', 0.3));
  const droneLayer = rig.layer('drone', 0.2);
  const lyre = rig.lyre(pitches(TUNE), -11, rig.layer('lyre', 0.35));
  const strings = rig.lyre(Object.values(CHORDS).flat(), -18, rig.layer('strings', 0.25));
  const flute = rig.flute(-26, rig.layer('flute', 0.45));
  const zill = rig.zill('A6', -37, rig.layer('cymbals', 0.4));

  const drone = rig.own(new tone.Gain(0));
  drone.connect(droneLayer);
  const warm = rig.own(new tone.BiquadFilter({ type: 'lowpass', frequency: 420, Q: 0.5 }));
  warm.connect(drone);
  for (const [frequency, volume] of [
    ['D2', -27],
    ['A2', -30],
    ['D3', -35],
  ] as const) {
    const osc = rig.own(new tone.Oscillator({ type: 'triangle', frequency, volume }));
    osc.connect(warm);
    osc.start();
  }

  /** When the tune's first bar began; null while still building. */
  let tuneFrom: number | null = null;

  const playTune = (bar: number, time: number): void => {
    const at = (step: number): number => time + step * STEP_S;
    for (const [step, note] of TUNE[bar]!)
      lyre.triggerAttack(note, at(step), step % 8 === 0 ? 0.9 : 0.7);
    const chord = CHORDS[HARMONY[bar]!];
    for (const [step, vel] of [
      [0, 0.8],
      [6, 0.35],
      [8, 0.6],
      [14, 0.35],
    ] as const)
      chord.forEach((note, i) => strings.triggerAttack(note, at(step) + i * 0.018, vel));
    for (const [step, note, beats = 1] of FLUTE[bar]!)
      flute.triggerAttackRelease(note, beats * 4 * STEP_S, at(step), 0.7);
    for (const step of [4, 12]) zill.triggerAttack('A6', at(step), step === 4 ? 0.5 : 0.7);
  };

  rig.everyBar((n, time) => {
    const at = (step: number): number => time + step * STEP_S;
    const since = tuneFrom === null ? -1 : Math.round((time - tuneFrom) / BAR_S);
    if (since < 0) {
      // The build: one more part of the pattern each bar, and a little harder.
      const fill = Math.min(n, 4);
      const vel = 0.4 + fill * 0.1;
      for (const step of fill >= 1 ? [0, 6, 8] : [0, 8]) drum.low(at(step), vel);
      const rims = [[], [12], [4, 12], [4, 12, 14], [2, 4, 10, 12, 13, 14, 15]][fill]!;
      for (const step of rims) drum.rim(at(step), vel * 0.6);
      return;
    }
    for (const step of [0, 6, 8]) drum.low(at(step), step === 6 ? 0.5 : 0.8);
    for (const step of n % 4 === 3 ? [4, 10, 12, 13, 14] : [4, 12, 14])
      drum.rim(at(step), step % 4 === 0 ? 0.55 : 0.35);
    // Bar 0 of the tune is played by setIntensity, which may run after this bar's callback.
    if (since > 0) playTune(since % PODIUM_BARS, time);
  });

  return rig.instance((level, time) => {
    const tune = level >= 1;
    drone.gain.setTargetAtTime(tune ? DRONE.tune : DRONE.build, time, 0.5);
    if (tune === (tuneFrom !== null)) return;
    tuneFrom = tune ? time : null;
    if (tune) playTune(0, time);
  });
}

export const forumPodium: Song = {
  id: 'forum-podium',
  bpm: BPM,
  intensities: 2,
  lobbyDb: -12,
  create,
};
