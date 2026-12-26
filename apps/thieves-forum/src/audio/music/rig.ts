// What the forum's three songs share (SPEC §12.8): ownership of every node, named layers with their own
// mute, a little room echo, the shared instruments and a bar clock. `tone` is handed in by the music host,
// so this file imports types only.
import type { SongContext, SongInstance, ToneModule } from '@pcg/audio-kit';
import { noteHz, renderKey, renderPluck, renderRoom, renderZill } from './dsp';

type Tone = ToneModule;
export type ToneGain = InstanceType<Tone['Gain']>;
export type ToneSampler = InstanceType<Tone['Sampler']>;
export type ToneSynth = InstanceType<Tone['Synth']>;
type Disposable = { dispose(): unknown };

/** One written note: 16th `step` of its bar, held for `beats` (plucked notes ring on their own). */
export type Note = readonly [step: number, note: string, beats?: number];
export type Bars = readonly (readonly Note[])[];

const MUTE_RAMP_S = 0.02;

/** Rendered samples, kept: the round song is built again every round, and must not hitch the TV. */
type Render = (hz: number, rate: number) => Float32Array;
const rendered = new Map<Render, Map<string, Float32Array>>();
function cached(render: Render, hz: number, rate: number): Float32Array {
  const notes = rendered.get(render) ?? new Map<string, Float32Array>();
  rendered.set(render, notes);
  const key = `${hz}:${rate}`;
  const samples = notes.get(key) ?? render(hz, rate);
  notes.set(key, samples);
  return samples;
}

export interface Rig {
  readonly tone: Tone;
  own<T extends Disposable>(node: T): T;
  /** Runs `fn` on dispose, before any node goes. */
  onDispose(fn: () => void): void;
  /** A named, mutable layer; connect its instruments here. `room` is how much of it echoes (0..1). */
  layer(name: string, room?: number): ToneGain;
  lyre(notes: readonly string[], volumeDb: number, to: ToneGain): ToneSampler;
  key(notes: readonly string[], volumeDb: number, to: ToneGain): ToneSampler;
  zill(note: string, volumeDb: number, to: ToneGain): ToneSampler;
  flute(volumeDb: number, to: ToneGain): ToneSynth;
  drum(volumeDb: number, to: ToneGain): FrameDrum;
  /** Calls `cb` a moment before each bar line, counting from 0. */
  everyBar(cb: (bar: number, time: number) => void): void;
  instance(
    setIntensity: SongInstance['setIntensity'],
    more?: Pick<SongInstance, 'layerNames' | 'setLayerMuted' | 'dispose'>,
  ): SongInstance;
}

export interface FrameDrum {
  /** The open middle of the skin. */
  low(time: number, vel: number): void;
  /** Fingers near the rim. */
  rim(time: number, vel: number): void;
}

export function createRig({ tone, output }: SongContext, roomSeconds = 1.6): Rig {
  const owned: Disposable[] = [];
  const cleanups: (() => void)[] = [];
  const layers = new Map<string, ToneGain>();
  const own = <T extends Disposable>(node: T): T => {
    owned.push(node);
    return node;
  };
  const rate = tone.getContext().sampleRate;
  // The kit stops the Transport again before every start, and in Tone a second stop erases the first: the
  // last song's clock then counts as having run on until now, and if one of its bar lines falls since Tone
  // last looked, it is played on this song's bars, too early, and the real first bar throws. Stopped since
  // time 0, it has nothing left to play.
  tone.getTransport().stop(0);

  const room = own(
    new tone.Convolver(tone.ToneAudioBuffer.fromArray(renderRoom(rate, roomSeconds))),
  );
  room.connect(output);

  const sampler = (
    notes: readonly string[],
    render: Render,
    volume: number,
    to: ToneGain,
  ): ToneSampler => {
    const urls = Object.fromEntries(
      [...new Set(notes)].map((n) => [
        n,
        tone.ToneAudioBuffer.fromArray(cached(render, noteHz(n), rate)),
      ]),
    );
    const s = own(new tone.Sampler({ urls, volume }));
    s.connect(to);
    return s;
  };

  return {
    tone,
    own,
    onDispose: (fn) => void cleanups.push(fn),
    layer(name, send = 0) {
      const gain = own(new tone.Gain(1));
      gain.connect(output);
      if (send > 0) {
        const wet = own(new tone.Gain(send));
        gain.connect(wet);
        wet.connect(room);
      }
      layers.set(name, gain);
      return gain;
    },
    lyre: (notes, volumeDb, to) => sampler(notes, renderPluck, volumeDb, to),
    key: (notes, volumeDb, to) => sampler(notes, renderKey, volumeDb, to),
    zill: (note, volumeDb, to) => sampler([note], renderZill, volumeDb, to),
    flute(volume, to) {
      const synth = own(
        new tone.Synth({
          oscillator: { type: 'custom', partials: [1, 0.22, 0.09, 0.02] },
          envelope: { attack: 0.09, decay: 0.2, sustain: 0.8, release: 0.28 },
          portamento: 0.02,
          volume,
        }),
      );
      const vibrato = own(new tone.LFO(4.8, -9, 9));
      vibrato.connect(synth.detune);
      vibrato.start();
      synth.connect(to);
      return synth;
    },
    drum(volume, to) {
      const low = own(
        new tone.MembraneSynth({
          pitchDecay: 0.03,
          octaves: 1.6,
          envelope: { attack: 0.002, decay: 0.34, sustain: 0, release: 0.1 },
          volume,
        }),
      );
      const rim = own(
        new tone.MembraneSynth({
          pitchDecay: 0.012,
          octaves: 1.2,
          envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.05 },
          volume: volume - 4,
        }),
      );
      low.connect(to);
      rim.connect(to);
      return {
        low: (time, vel) => void low.triggerAttackRelease('D2', 0.3, time, vel),
        rim: (time, vel) => void rim.triggerAttackRelease('A3', 0.06, time, vel),
      };
    },
    everyBar(cb) {
      let bar = 0;
      own(new tone.Loop((time) => cb(bar++, time), '1m')).start(0);
    },
    instance(setIntensity, more) {
      return {
        layerNames: [...layers.keys(), ...(more?.layerNames ?? [])],
        setIntensity,
        setLayerMuted(name, muted) {
          const gain = layers.get(name);
          if (gain) gain.gain.rampTo(muted ? 0 : 1, MUTE_RAMP_S);
          else more?.setLayerMuted(name, muted);
        },
        dispose() {
          for (const fn of cleanups.splice(0)) fn();
          more?.dispose();
          for (const node of owned.splice(0).reverse()) node.dispose();
        },
      };
    },
  };
}

/** Every pitch written in `bars`. */
export const pitches = (bars: Bars): string[] => bars.flatMap((b) => b.map(([, note]) => note));
