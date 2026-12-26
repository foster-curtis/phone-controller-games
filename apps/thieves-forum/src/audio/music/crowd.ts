// The market crowd (SPEC §6.20, §12.8): wordless "walla" synthesized live, as three layers a song adds to
// its own. `rumble` is low filtered noise. `murmur` and `chatter` are voices: a soft buzz plus breath
// through two vowel-like band-passes, each voice babbling in phrases at speech rhythm with its own random
// pitch, vowels, loudness and pauses. No words, no melody, no beat, and nothing loops except white noise,
// whose joins can't be heard (two copies at different speeds, so no repeat either). Its level is fixed: it never
// follows the NPC count or the game (SPEC §6.11). Types only from `tone`.
import type { SongContext, SongInstance, ToneModule } from '@pcg/audio-kit';
import { BUZZ_HZ, renderBuzz, renderRoom, type Rng } from './dsp';

export const CROWD_LAYERS = ['rumble', 'murmur', 'chatter'] as const;
type Biquad = InstanceType<ToneModule['BiquadFilter']>;
type CrowdLayer = (typeof CROWD_LAYERS)[number];

/** Average first and second formants of spoken vowels, Hz (ah, eh, ee, oh, oo, uh). */
const VOWELS: readonly (readonly [number, number])[] = [
  [730, 1090],
  [530, 1840],
  [300, 2200],
  [570, 840],
  [320, 900],
  [640, 1190],
];

interface VoiceKind {
  layer: CrowdLayer;
  count: number;
  /** Loudest syllable, as a gain. */
  level: number;
  /** Low-pass on the layer: how far away it is. */
  cutoffHz: number;
  syllables: readonly [number, number];
  pauseS: readonly [number, number];
}

// ---- Tuning ---------------------------------------------------------------------------------------
const KINDS: readonly VoiceKind[] = [
  // Many people some way off: nearly always talking.
  { layer: 'murmur', count: 9, level: 0.5, cutoffHz: 1300, syllables: [5, 16], pauseS: [0.3, 1.6] },
  // A few nearer ones: brighter, with longer silences.
  { layer: 'chatter', count: 3, level: 0.7, cutoffHz: 2600, syllables: [3, 9], pauseS: [1.5, 5] },
];
const SYLLABLE_S = [0.12, 0.29] as const;
const PITCH_HZ = [92, 235] as const;
const RUMBLE_LEVEL = 0.16;
/** Voices are written this far ahead at a time. */
const WINDOW_S = 0.5;
const ROOM_S = 0.9;

export interface CrowdOptions {
  /** Level of the whole crowd: 0 dB is far too loud for a bed; see each song's `CROWD_DB`. */
  gainDb: number;
  /** Sound variation only, never game state. */
  rng?: Rng;
}

export function createCrowd(
  { tone, output }: SongContext,
  { gainDb, rng = Math.random }: CrowdOptions,
): Pick<SongInstance, 'layerNames' | 'setLayerMuted' | 'dispose'> {
  const owned: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    owned.push(node);
    return node;
  };
  const between = ([a, b]: readonly [number, number]): number => a + (b - a) * rng();

  // Not `Filter`: it drives its frequency with a signal, so every filter recomputes on every sample.
  const filter = (type: 'lowpass' | 'bandpass', frequency: number, Q: number): Biquad =>
    own(new tone.BiquadFilter({ type, frequency, Q }));

  const master = own(new tone.Gain(10 ** (gainDb / 20)));
  master.connect(output);
  // The echo blends the voices into one place.
  const room = own(
    new tone.Convolver(
      tone.ToneAudioBuffer.fromArray(renderRoom(tone.getContext().sampleRate, ROOM_S)),
    ),
  );
  room.connect(master);
  const send = own(new tone.Gain(0.7));
  send.connect(room);

  const layers = Object.fromEntries(
    CROWD_LAYERS.map((name) => {
      const gain = own(new tone.Gain(1));
      gain.connect(master);
      if (name !== 'rumble') gain.connect(send);
      return [name, gain];
    }),
  ) as Record<CrowdLayer, InstanceType<typeof tone.Gain>>;

  const noises = [1, 0.83].map((playbackRate) => {
    const n = own(new tone.Noise({ type: 'white', playbackRate }));
    n.start();
    return n;
  });

  // ---- rumble: feet, cloth, carts and far-off voices, slowly breathing ----
  const rumbleSwell = own(new tone.Gain(RUMBLE_LEVEL));
  rumbleSwell.connect(layers.rumble);
  // Steep, so no hiss is left: a hissing bed sounds like static, not like people.
  const [dark, darker] = [0, 1].map(() => filter('lowpass', 480, 0.5)) as [Biquad, Biquad];
  dark.connect(darker);
  darker.connect(rumbleSwell);
  for (const [i, hz] of [170, 420].entries()) {
    const band = filter('bandpass', hz, 0.7);
    noises[i]!.connect(band);
    band.connect(dark);
  }

  // ---- voices ----
  // A looped buffer rather than an oscillator each: a fraction of the work on the audio thread.
  const buzzLoop = own(tone.ToneAudioBuffer.fromArray(renderBuzz(tone.getContext().sampleRate)));
  const voices = KINDS.flatMap((kind) => {
    const distance = filter('lowpass', kind.cutoffHz, 0.5);
    distance.connect(layers[kind.layer]);
    return Array.from({ length: kind.count }, (_, i) => {
      const pitch = between(PITCH_HZ);
      const pan = own(new tone.Panner(kind.count > 1 ? (i / (kind.count - 1)) * 1.4 - 0.7 : 0));
      pan.connect(distance);
      const mouth = own(new tone.Gain(0));
      mouth.connect(pan);
      const formants = [6, 9].map((Q, f) => {
        const band = filter('bandpass', VOWELS[0]![f]!, Q);
        band.connect(mouth);
        return band;
      });
      const buzz = own(
        new tone.ToneBufferSource({ url: buzzLoop, loop: true, playbackRate: pitch / BUZZ_HZ }),
      );
      const breath = own(new tone.Gain(0.12));
      noises[i % 2]!.connect(breath);
      for (const band of formants) {
        buzz.connect(band);
        breath.connect(band);
      }
      buzz.start(0, rng() * buzzLoop.duration);
      // Everyone starts at a different point, so the crowd doesn't draw breath together.
      return {
        kind,
        pitch,
        mouth,
        formants,
        buzz,
        vowel: VOWELS[0]!,
        next: rng() * 1.5,
        left: 0,
        loud: 1,
        tune: 1,
      };
    });
  });
  type Voice = (typeof voices)[number];

  /** One syllable at `time`; returns when the next one starts, after a pause at the end of a phrase. */
  const speak = (v: Voice, time: number): number => {
    if (v.left <= 0) {
      v.left = Math.round(between(v.kind.syllables));
      v.loud = between([0.35, 1]);
      v.tune = between([0.92, 1.18]);
    }
    const len = between(SYLLABLE_S);
    const vowel = VOWELS[Math.floor(rng() * VOWELS.length)] ?? VOWELS[0]!;
    // Ramps with an end: a filter whose frequency never stops moving costs the audio thread far more.
    v.formants.forEach((band, f) => {
      band.frequency.setValueAtTime(v.vowel[f]!, time);
      band.frequency.linearRampToValueAtTime(vowel[f]!, time + 0.07);
    });
    v.vowel = vowel;
    // Speech drifts down through a phrase and never settles on a note.
    v.tune *= between([0.95, 1.025]);
    v.buzz.playbackRate.setTargetAtTime((v.pitch * v.tune) / BUZZ_HZ, time, 0.06);
    v.mouth.gain.setTargetAtTime(v.kind.level * v.loud * between([0.5, 1]), time, 0.025);
    v.left--;
    const last = v.left <= 0;
    v.mouth.gain.setTargetAtTime(
      last ? 0 : v.kind.level * v.loud * 0.12,
      time + len * 0.6,
      last ? 0.09 : 0.03,
    );
    return time + len + (last ? between(v.kind.pauseS) : 0);
  };

  let began: number | null = null;
  own(
    new tone.Loop((time) => {
      if (began === null) {
        began = time;
        for (const v of voices) v.next += time;
      }
      rumbleSwell.gain.setTargetAtTime(RUMBLE_LEVEL * between([0.75, 1.25]), time, 0.9);
      for (const v of voices) while (v.next < time + WINDOW_S) v.next = speak(v, v.next);
    }, WINDOW_S),
  ).start(0);

  return {
    layerNames: CROWD_LAYERS,
    setLayerMuted(name, muted) {
      (layers as Partial<Record<string, InstanceType<typeof tone.Gain>>>)[name]?.gain.rampTo(
        muted ? 0 : 1,
        0.02,
      );
    },
    dispose() {
      // Disposing a looped buffer only unplugs it, and it would run on unheard: one more crowd every round.
      for (const v of voices) v.buzz.stop();
      for (const node of owned.splice(0).reverse()) node.dispose();
    },
  };
}
