// Tone.js music for the TV (SPEC §6.16, §12.9; BUILD_PLAN CTM14): a placeholder chase loop (bass,
// lead and a kick/hat pattern) whose tempo steps up with the music state, and a lighter lobby loop.
// Loaded lazily after the first gesture; shares the engine's AudioContext and plays into its music
// gain, so ducking and volume live in the engine. Placeholder notes, replaced at CTM18.
import * as Tone from 'tone';
import type { MusicState } from '../sfx';
import type { AudioCtxLike, MusicBackend } from './engine';

const BASS = [
  'C2',
  null,
  'C2',
  null,
  'G1',
  null,
  'G1',
  'A1',
  'F1',
  null,
  'F1',
  null,
  'G1',
  null,
  'G1',
  null,
];
const LEAD = [
  'E4',
  'G4',
  'C5',
  'G4',
  'D4',
  'F4',
  'B4',
  'F4',
  'E4',
  'G4',
  'C5',
  'E5',
  'D5',
  'B4',
  'G4',
  'D4',
];
const LOBBY = [
  'C4',
  null,
  'E4',
  null,
  'G4',
  null,
  'E4',
  null,
  'F4',
  null,
  'A4',
  null,
  'G4',
  null,
  'E4',
  null,
];

/** `bpms` maps each non-off state to its tempo (from `src/content/cues.ts`). */
export function createToneMusic(
  rawCtx: AudioCtxLike,
  output: unknown,
  bpms: Record<Exclude<MusicState, 'off'>, number>,
): MusicBackend {
  Tone.setContext(new Tone.Context({ context: rawCtx as unknown as AudioContext }));
  const out = new Tone.Gain(1);
  out.connect(output as AudioNode);
  const bass = new Tone.MonoSynth({
    oscillator: { type: 'square' },
    envelope: { release: 0.1 },
  }).connect(out);
  const lead = new Tone.Synth({
    oscillator: { type: 'triangle' },
    envelope: { release: 0.15 },
  }).connect(out);
  const kick = new Tone.MembraneSynth().connect(out);
  const hat = new Tone.NoiseSynth({ envelope: { attack: 0.001, decay: 0.04, sustain: 0 } }).connect(
    out,
  );
  bass.volume.value = -10;
  lead.volume.value = -14;
  kick.volume.value = -12;
  hat.volume.value = -26;

  let chaseSeq: Tone.Sequence | null = null;
  let lobbySeq: Tone.Sequence | null = null;
  let mode: 'chase' | 'lobby' | 'off' = 'off';

  function stopAll(): void {
    // Transport first, then clear each sequence's whole timeline: `stop()` alone leaves a "stopped"
    // mark at the current tick, and the next `start(0)`, behind that mark, throws.
    Tone.getTransport().stop();
    chaseSeq?.stop().cancel(0);
    lobbySeq?.stop().cancel(0);
  }

  function build(): void {
    chaseSeq = new Tone.Sequence(
      (time, i) => {
        const step = i as number;
        const b = BASS[step];
        if (b) bass.triggerAttackRelease(b, '16n', time);
        const l = LEAD[step];
        if (l && step % 2 === 0) lead.triggerAttackRelease(l, '16n', time);
        if (step % 4 === 0) kick.triggerAttackRelease('C1', '8n', time);
        else if (step % 2 === 1) hat.triggerAttackRelease('32n', time);
      },
      Array.from({ length: 16 }, (_, i) => i),
      '16n',
    );
    lobbySeq = new Tone.Sequence(
      (time, n) => {
        if (n) lead.triggerAttackRelease(n as string, '8n', time);
      },
      LOBBY,
      '8n',
    );
  }

  return {
    set(state) {
      if (!chaseSeq) build();
      if (state === 'off') {
        mode = 'off';
        stopAll();
        return;
      }
      const bpm = bpms[state];
      const next = state === 'lobby' ? 'lobby' : 'chase';
      // A direct set: Tone's bpm.rampTo throws (null ramp start) on a stopped transport, which
      // aborted the host's effect loop and froze the round at "go".
      Tone.getTransport().bpm.value = bpm;
      if (mode !== next) {
        stopAll();
        (next === 'lobby' ? lobbySeq : chaseSeq)!.start(0);
        Tone.getTransport().start();
        mode = next;
      }
    },
    bpm: () => Tone.getTransport().bpm.value,
  };
}
