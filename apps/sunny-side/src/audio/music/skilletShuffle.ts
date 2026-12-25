// "Skillet Shuffle", Sunny Side Slam's adaptive loop and stings (SPEC §6.10.6). Plain TS: Tone.js
// is handed in as `ctx.tone` by the audio-kit music host (lazy), so this file only imports types.
import type { Song, SongContext, SongInstance, ToneModule } from '@pcg/audio-kit';

type Tone = ToneModule;
type Disposable = { dispose(): unknown };

/** A note at `step` (16th of the bar, 0..15) of bar `bar`, held for `dur` (Tone time). */
export interface NoteEvent {
  readonly bar: number;
  readonly step: number;
  readonly note: string;
  readonly dur: string;
  readonly vel: number;
}

// ---- Tuning (SPEC §6.10.6) ------------------------------------------------------------------

const BPM = 116;
/** About a triplet shuffle on the 8ths. */
const SWING = 0.6;
const LOOP_BARS = 8;
/** The song-wide low-pass per intensity: mostly closed at simmer, fully open at boiling over. */
const FILTER_HZ = [700, 2200, 16000] as const;
const FILTER_RAMP_S = 0.25;
const MUTE_RAMP_S = 0.02;
const LAYERS = ['bass', 'hat', 'marimba', 'clap'] as const;
type Layer = (typeof LAYERS)[number];
/** The lowest intensity each layer plays at (the busy hat hits play from 2). */
const LAYER_FROM: Readonly<Record<Layer, number>> = { bass: 0, hat: 0, marimba: 1, clap: 2 };
const HAT_BUSY_FROM = 2;

// ---- Pattern data (C major pentatonic only: C D E G A) --------------------------------------

/** Root and fifth-ish (pentatonic) per bar of the 8-bar loop. */
const BASS_BARS: readonly (readonly [root: string, up: string, fifth: string])[] = [
  ['C2', 'C3', 'G2'],
  ['C2', 'C3', 'G2'],
  ['A1', 'A2', 'E2'],
  ['G1', 'G2', 'D2'],
  ['C2', 'C3', 'G2'],
  ['E2', 'E3', 'A2'],
  ['D2', 'D3', 'A2'],
  ['G1', 'G2', 'D2'],
];

const bass: readonly NoteEvent[] = BASS_BARS.flatMap(([root, up, fifth], bar) => [
  { bar, step: 0, note: root, dur: '8n', vel: 0.9 },
  { bar, step: 6, note: fifth, dur: '16n', vel: 0.6 },
  { bar, step: 8, note: root, dur: '8n', vel: 0.8 },
  { bar, step: 12, note: up, dur: '16n', vel: 0.55 },
  { bar, step: 14, note: fifth, dur: '16n', vel: 0.6 },
]);

/** The marimba melody: [step, note] per bar, 8ths on the swung grid. */
const MELODY: readonly (readonly (readonly [number, string])[])[] = [
  [
    [0, 'E4'],
    [2, 'G4'],
    [4, 'A4'],
    [8, 'G4'],
    [10, 'E4'],
    [12, 'D4'],
  ],
  [
    [0, 'C4'],
    [4, 'D4'],
    [6, 'E4'],
    [8, 'G4'],
    [14, 'A4'],
  ],
  [
    [0, 'C5'],
    [2, 'A4'],
    [4, 'G4'],
    [8, 'A4'],
    [12, 'C5'],
  ],
  [
    [0, 'D5'],
    [4, 'C5'],
    [6, 'A4'],
    [8, 'G4'],
  ],
  [
    [0, 'E4'],
    [2, 'G4'],
    [4, 'A4'],
    [8, 'C5'],
    [10, 'D5'],
    [12, 'E5'],
  ],
  [
    [0, 'D5'],
    [4, 'C5'],
    [6, 'A4'],
    [8, 'G4'],
    [12, 'E4'],
  ],
  [
    [0, 'D4'],
    [2, 'E4'],
    [4, 'G4'],
    [8, 'A4'],
    [10, 'G4'],
    [12, 'E4'],
  ],
  [
    [0, 'C4'],
    [6, 'D4'],
    [8, 'E4'],
    [12, 'G4'],
  ],
];

const marimba: readonly NoteEvent[] = MELODY.flatMap((notes, bar) =>
  notes.map(([step, note]) => ({ bar, step, note, dur: '8n', vel: step % 4 === 0 ? 0.8 : 0.65 })),
);

/** One-bar hat: off-beat 8ths always; the busy on-beat and ghost hits from intensity 2. */
const HAT_MAIN = [2, 6, 10, 14] as const;
const HAT_BUSY = [0, 4, 7, 8, 12, 15] as const;
/** Claps on beats 2 and 4. */
const CLAP_STEPS = [4, 12] as const;

/** Sting notes: rising pentatonic arpeggios; the match sting ends on a C6-ish chord. */
const ROUND_ARP = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5'] as const;
const MATCH_ARP = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6'] as const;
const MATCH_CHORD = ['C4', 'E4', 'G4', 'A4', 'C5'] as const;

/** Every pitch the song and its stings use (the pentatonic test reads this). */
export const skilletNotes: readonly string[] = [
  ...bass.map((e) => e.note),
  ...marimba.map((e) => e.note),
  ...ROUND_ARP,
  ...MATCH_ARP,
  ...MATCH_CHORD,
];

// ---- Helpers ----------------------------------------------------------------------------------

const at = (bar: number, step: number): string => `${bar}:${Math.floor(step / 4)}:${step % 4}`;

/** Tracks which intensity applies at a given audio time (changes land on bar lines, ahead). */
function intensityTimeline() {
  let changes: { time: number; level: number }[] = [{ time: -Infinity, level: 0 }];
  return {
    set(level: number, time: number) {
      changes = changes.filter((c) => c.time < time);
      changes.push({ time, level });
      // Only the latest change before now matters once later ones exist; keep the list short.
      if (changes.length > 8) changes = changes.slice(-8);
    },
    at(time: number): number {
      let level = 0;
      for (const c of changes) if (c.time <= time) level = c.level;
      return level;
    },
  };
}

function hat(tone: Tone): InstanceType<Tone['NoiseSynth']> {
  return new tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.03 },
    volume: -18,
  });
}

// ---- The song -----------------------------------------------------------------------------------

function create(ctx: SongContext): SongInstance {
  const { tone, output } = ctx;
  const owned: Disposable[] = [];
  const own = <T extends Disposable>(node: T): T => {
    owned.push(node);
    return node;
  };
  const level = intensityTimeline();

  const filter = own(new tone.Filter(FILTER_HZ[0], 'lowpass'));
  filter.connect(output);

  const mutes = {} as Record<Layer, InstanceType<Tone['Gain']>>;
  for (const name of LAYERS) {
    mutes[name] = own(new tone.Gain(1));
    mutes[name].connect(filter);
  }
  const plays = (name: Layer, time: number): boolean => level.at(time) >= LAYER_FROM[name];

  // Bass: a plucky MonoSynth with a short release.
  const bassSynth = own(
    new tone.MonoSynth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.004, decay: 0.18, sustain: 0.25, release: 0.06 },
      filter: { Q: 2, type: 'lowpass' },
      filterEnvelope: {
        attack: 0.002,
        decay: 0.12,
        sustain: 0.2,
        release: 0.06,
        baseFrequency: 180,
        octaves: 2.5,
      },
      volume: -8,
    }),
  );
  bassSynth.connect(mutes.bass);

  // Brushy hat: filtered white noise; a second voice for the busy hits so the two never collide.
  const hatFilter = own(new tone.Filter(7000, 'highpass'));
  hatFilter.connect(mutes.hat);
  const hatMain = own(hat(tone));
  const hatBusy = own(hat(tone));
  hatMain.connect(hatFilter);
  hatBusy.connect(hatFilter);

  // Marimba-like lead: FM with a low modulation index and a fast-decaying modulator.
  const lead = own(
    new tone.FMSynth({
      harmonicity: 4,
      modulationIndex: 2,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.002, decay: 0.45, sustain: 0, release: 0.3 },
      modulation: { type: 'sine' },
      modulationEnvelope: { attack: 0.002, decay: 0.12, sustain: 0, release: 0.1 },
      volume: -10,
    }),
  );
  lead.connect(mutes.marimba);

  // Light clap: band-passed pink noise.
  const clapFilter = own(new tone.Filter(1400, 'bandpass'));
  clapFilter.connect(mutes.clap);
  const clap = own(
    new tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.002, decay: 0.11, sustain: 0, release: 0.05 },
      volume: -14,
    }),
  );
  clap.connect(clapFilter);

  const loop = <T extends { time: string }>(
    events: T[],
    bars: number,
    cb: (time: number, ev: T) => void,
  ): void => {
    // Tone's Part types its callback through a conditional type that a generic T can't resolve.
    const part = own(new tone.Part<T>(cb as never, events));
    part.loop = true;
    part.loopEnd = `${bars}m`;
    part.start(0);
  };

  loop(
    bass.map((e) => ({ ...e, time: at(e.bar, e.step) })),
    LOOP_BARS,
    (time, e) => {
      if (plays('bass', time)) bassSynth.triggerAttackRelease(e.note, e.dur, time, e.vel);
    },
  );
  loop(
    marimba.map((e) => ({ ...e, time: at(e.bar, e.step) })),
    LOOP_BARS,
    (time, e) => {
      if (plays('marimba', time)) lead.triggerAttackRelease(e.note, e.dur, time, e.vel);
    },
  );
  loop(
    [
      ...HAT_MAIN.map((step) => ({ time: at(0, step), busy: false })),
      ...HAT_BUSY.map((step) => ({ time: at(0, step), busy: true })),
    ],
    1,
    (time, e) => {
      if (!plays('hat', time)) return;
      if (!e.busy) hatMain.triggerAttackRelease('32n', time, 0.7);
      else if (level.at(time) >= HAT_BUSY_FROM) hatBusy.triggerAttackRelease('32n', time, 0.35);
    },
  );
  loop(
    CLAP_STEPS.map((step) => ({ time: at(0, step) })),
    1,
    (time) => {
      if (plays('clap', time)) clap.triggerAttackRelease('16n', time, 0.6);
    },
  );

  return {
    layerNames: LAYERS,
    setIntensity(n, time) {
      const l = Math.min(Math.max(Math.round(n), 0), FILTER_HZ.length - 1);
      level.set(l, time);
      filter.frequency.rampTo(FILTER_HZ[l] ?? FILTER_HZ[0], FILTER_RAMP_S, time);
    },
    setLayerMuted(name, muted) {
      const gain = (mutes as Partial<Record<string, InstanceType<Tone['Gain']>>>)[name];
      gain?.gain.rampTo(muted ? 0 : 1, MUTE_RAMP_S);
    },
    dispose() {
      for (const node of owned.splice(0).reverse()) node.dispose();
    },
  };
}

// ---- Stings -------------------------------------------------------------------------------------

/** Arpeggio + soft noise swell (+ an optional final chord), all disposed after `length`. */
function sting(
  ctx: SongContext,
  time: number,
  spec: {
    arp: readonly string[];
    stepS: number;
    swellS: number;
    chord?: readonly string[];
    chordAtS?: number;
    length: number;
  },
): number {
  const { tone, output } = ctx;
  const owned: Disposable[] = [];
  const own = <T extends Disposable>(node: T): T => {
    owned.push(node);
    return node;
  };
  const voice = (): InstanceType<Tone['FMSynth']> =>
    new tone.FMSynth({
      harmonicity: 4,
      modulationIndex: 1.5,
      envelope: { attack: 0.002, decay: 0.5, sustain: 0.1, release: 0.5 },
      modulationEnvelope: { attack: 0.002, decay: 0.15, sustain: 0, release: 0.1 },
      volume: -10,
    });

  const arp = own(voice());
  arp.connect(output);
  spec.arp.forEach((note, i) => {
    arp.triggerAttackRelease(
      note,
      spec.stepS * 1.5,
      time + i * spec.stepS,
      0.55 + 0.4 * (i / spec.arp.length),
    );
  });

  // The swell: pink noise rising through an opening low-pass.
  const swellFilter = own(new tone.Filter(300, 'lowpass'));
  swellFilter.connect(output);
  const swell = own(
    new tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: spec.swellS * 0.8, decay: 0.1, sustain: 0.6, release: 0.5 },
      volume: -26,
    }),
  );
  swell.connect(swellFilter);
  swell.triggerAttackRelease(spec.swellS, time, 0.5);
  swellFilter.frequency.rampTo(4000, spec.swellS, time);

  if (spec.chord) {
    const chordAt = time + (spec.chordAtS ?? 0);
    for (const note of spec.chord) {
      const v = own(voice());
      v.connect(output);
      v.triggerAttackRelease(note, 1.4, chordAt, 0.45);
    }
  }

  const delay = Math.max(time - tone.now(), 0) + spec.length;
  tone.getContext().setTimeout(() => {
    for (const node of owned.splice(0)) node.dispose();
  }, delay);
  return spec.length;
}

export const skilletShuffle: Song = {
  id: 'skillet-shuffle',
  bpm: BPM,
  beatsPerBar: 4,
  swing: SWING,
  swingSubdivision: '8n',
  intensities: FILTER_HZ.length,
  lobbyDb: -12,
  create,
  stings: {
    // ~2 s: the round results.
    round: (ctx, time) => sting(ctx, time, { arp: ROUND_ARP, stepS: 0.13, swellS: 1.4, length: 2 }),
    // ~4 s: the match winner, with the extra chord at the end.
    match: (ctx, time) =>
      sting(ctx, time, {
        arp: MATCH_ARP,
        stepS: 0.15,
        swellS: 2,
        chord: MATCH_CHORD,
        chordAtS: 1.8,
        length: 4,
      }),
  },
};
