// The round song (SPEC §6.20, BUILD_PLAN §11): mild, calm, half-noticed. Short lyre or soft-key phrases at
// about 60 BPM with long tails, some over a quiet pad and none with drums, then 10–25 s of nothing but
// the market at full level. Phrases are drawn at random, never the same one twice running.
// It has one intensity and no stings, and takes nothing from the game: any change tied to a theft, a chase,
// a score or where people are could give a thief away (SPEC §6.11). Original music.
import type { Song, SongContext, SongInstance } from '@pcg/audio-kit';
import { createCrowd } from './crowd';
import type { Rng } from './dsp';
import { createRig } from './rig';

/** [beat, note, how hard] */
type PhraseNote = readonly [beat: number, note: string, vel: number];
export interface Phrase {
  readonly voice: 'lyre' | 'keys';
  readonly notes: readonly PhraseNote[];
  /** Two held notes under it. */
  readonly pad?: readonly [string, string];
}

// ---- Tuning ---------------------------------------------------------------------------------------
const BPM = 60;
/** Nothing but market between phrases, seconds, counted once the last note has rung out. */
export const REST_S = [10, 25] as const;
const FIRST_REST_S = [4, 9] as const;
export const TAIL_S = 3;
const CROWD_DB = -6;

/** D minor pentatonic, with a soft E now and then. */
export const PHRASES: readonly Phrase[] = [
  {
    voice: 'lyre',
    notes: [
      [0, 'D4', 0.6],
      [1.5, 'A4', 0.5],
      [3, 'G4', 0.4],
    ],
  },
  {
    voice: 'keys',
    notes: [
      [0, 'F4', 0.5],
      [1, 'A4', 0.5],
      [2.5, 'C5', 0.45],
      [4, 'A4', 0.35],
    ],
    pad: ['D3', 'A3'],
  },
  {
    voice: 'lyre',
    notes: [
      [0, 'A3', 0.5],
      [0.75, 'D4', 0.55],
      [1.5, 'F4', 0.6],
      [3, 'E4', 0.3],
      [5, 'D4', 0.45],
    ],
  },
  {
    voice: 'keys',
    notes: [
      [0, 'G4', 0.5],
      [2, 'F4', 0.4],
      [3, 'D4', 0.45],
      [5, 'C4', 0.4],
    ],
    pad: ['C3', 'G3'],
  },
  {
    voice: 'lyre',
    notes: [
      [0, 'C4', 0.45],
      [0.5, 'F4', 0.5],
      [1, 'G4', 0.55],
      [3, 'A4', 0.45],
    ],
  },
  {
    voice: 'keys',
    notes: [
      [0, 'D3', 0.5],
      [1, 'A3', 0.45],
      [2, 'F4', 0.5],
      [3.5, 'C5', 0.45],
      [5, 'A4', 0.4],
      [6.5, 'G4', 0.3],
    ],
  },
  {
    voice: 'lyre',
    notes: [
      [0, 'A4', 0.55],
      [0.75, 'G4', 0.45],
      [1.5, 'F4', 0.45],
      [3.5, 'C4', 0.4],
      [4.25, 'D4', 0.5],
    ],
    pad: ['D3', 'A3'],
  },
  {
    voice: 'keys',
    notes: [
      [0, 'A4', 0.45],
      [2, 'E4', 0.3],
      [3.5, 'G4', 0.4],
      [5.5, 'D4', 0.4],
    ],
  },
  {
    voice: 'lyre',
    notes: [
      [0, 'D4', 0.5],
      [0.5, 'F4', 0.45],
      [1, 'A4', 0.5],
      [1.5, 'D5', 0.5],
      [3.5, 'C5', 0.4],
      [5, 'A4', 0.4],
      [6.5, 'F4', 0.3],
    ],
  },
  {
    voice: 'keys',
    notes: [
      [0, 'C4', 0.45],
      [1.5, 'D4', 0.45],
      [3, 'A4', 0.4],
    ],
    pad: ['F3', 'C4'],
  },
];

const BEAT_S = 60 / BPM;
export const roundNotes: readonly string[] = PHRASES.flatMap((p) => [
  ...p.notes.map(([, note]) => note),
  ...(p.pad ?? []),
]);
/** From the first note until the last has rung out. */
export const phraseSeconds = (p: Phrase): number =>
  Math.max(...p.notes.map(([beat]) => beat)) * BEAT_S + TAIL_S;

/** A random phrase, never the one before. */
export function pickPhrase(rng: Rng, last: number): number {
  if (last < 0) return Math.floor(rng() * PHRASES.length);
  const i = Math.floor(rng() * (PHRASES.length - 1));
  return i >= last ? i + 1 : i;
}

export function createForumRound(rng: Rng = Math.random): Song {
  return {
    id: 'forum-round',
    bpm: BPM,
    intensities: 1,
    lobbyDb: -12,
    create(ctx: SongContext): SongInstance {
      const { tone } = ctx;
      const rig = createRig(ctx, 2.8);
      const notesOf = (voice: Phrase['voice']): string[] =>
        PHRASES.filter((p) => p.voice === voice).flatMap((p) => p.notes.map(([, note]) => note));
      const voices = {
        lyre: rig.lyre(notesOf('lyre'), -23, rig.layer('lyre', 0.6)),
        keys: rig.key(notesOf('keys'), -26, rig.layer('keys', 0.6)),
      };
      const padLayer = rig.layer('pad', 0.5);
      const pad = [0, 1].map(() => {
        const synth = rig.own(
          new tone.Synth({
            oscillator: { type: 'triangle' },
            envelope: { attack: 2.2, decay: 0.5, sustain: 0.8, release: 3 },
            volume: -39,
          }),
        );
        synth.connect(padLayer);
        return synth;
      });

      const transport = tone.getTransport();
      const between = ([a, b]: readonly [number, number]): number => a + (b - a) * rng();
      let last = -1;
      let event: number | null = null;
      const schedule = (at: number): void => {
        event = transport.scheduleOnce((time) => {
          last = pickPhrase(rng, last);
          const phrase = PHRASES[last]!;
          const seconds = phraseSeconds(phrase);
          for (const [beat, note, vel] of phrase.notes)
            voices[phrase.voice].triggerAttack(note, time + (beat + rng() * 0.03) * BEAT_S, vel);
          phrase.pad?.forEach((note, i) =>
            pad[i]!.triggerAttackRelease(note, seconds - TAIL_S, time, 0.7),
          );
          schedule(at + seconds + between(REST_S));
        }, at);
      };
      schedule(between(FIRST_REST_S));
      rig.onDispose(() => {
        if (event !== null) transport.clear(event);
      });

      return rig.instance(
        () => undefined, // one intensity, on purpose (see the header)
        createCrowd(ctx, { gainDb: CROWD_DB, rng }),
      );
    },
  };
}

export const forumRound: Song = createForumRound();
