// The lobby song (SPEC §6.20, BUILD_PLAN §11): sly and inviting, thieves sizing up a market. A 16-bar lyre
// tune over low strings and a light frame drum, about 92 BPM with a light swing, in D minor pentatonic; a
// flute answers in its gaps on every other pass, so it doesn't wear thin. The crowd is faint behind it.
// Original music.
import type { Song, SongContext, SongInstance } from '@pcg/audio-kit';
import { createCrowd } from './crowd';
import type { Rng } from './dsp';
import { createRig, pitches, type Bars } from './rig';

// ---- Tuning ---------------------------------------------------------------------------------------
const BPM = 92;
/** How late the off-beat 8ths fall, as a part of an 8th (a full triplet shuffle is 1/3). */
const SWING = 0.16;
const CROWD_DB = -13;

const STEP_S = 60 / BPM / 4;

const TUNE: Bars = [
  [
    [0, 'D4'],
    [2, 'F4'],
    [6, 'A4'],
    [10, 'G4'],
    [12, 'F4'],
  ],
  [
    [0, 'G4'],
    [4, 'D4'],
    [6, 'C4'],
    [8, 'D4'],
  ],
  [
    [0, 'D4'],
    [2, 'F4'],
    [4, 'G4'],
    [6, 'A4'],
    [10, 'C5'],
    [12, 'A4'],
  ],
  [
    [0, 'G4'],
    [2, 'A4'],
    [4, 'G4'],
    [6, 'F4'],
    [8, 'D4'],
  ],
  [
    [0, 'D4'],
    [2, 'F4'],
    [6, 'A4'],
    [10, 'G4'],
    [12, 'F4'],
  ],
  [
    [0, 'G4'],
    [4, 'A4'],
    [6, 'C5'],
    [8, 'A4'],
  ],
  [
    [2, 'C5'],
    [4, 'D5'],
    [6, 'C5'],
    [8, 'A4'],
    [10, 'G4'],
    [12, 'F4'],
  ],
  [
    [0, 'G4'],
    [2, 'F4'],
    [4, 'D4'],
  ],
  [
    [0, 'A4'],
    [2, 'C5'],
    [6, 'D5'],
    [10, 'C5'],
    [12, 'A4'],
  ],
  [
    [0, 'G4'],
    [4, 'A4'],
  ],
  [
    [0, 'F4'],
    [2, 'G4'],
    [6, 'A4'],
    [10, 'G4'],
    [12, 'F4'],
  ],
  [
    [0, 'D4'],
    [2, 'C4'],
    [4, 'D4'],
  ],
  [
    [0, 'D4'],
    [2, 'F4'],
    [4, 'G4'],
    [6, 'A4'],
    [10, 'G4'],
    [12, 'F4'],
  ],
  [
    [0, 'G4'],
    [2, 'A4'],
    [4, 'C5'],
    [8, 'A4'],
    [12, 'G4'],
  ],
  [
    [0, 'F4'],
    [2, 'G4'],
    [4, 'F4'],
    [6, 'D4'],
    [10, 'C4'],
  ],
  [[0, 'D4']],
];

/** The flute's answers, in the tune's gaps (second pass of every two). */
const ANSWERS: Bars = [
  [],
  [
    [10, 'A4', 0.5],
    [12, 'C5', 0.9],
  ],
  [],
  [
    [10, 'D5', 0.5],
    [12, 'C5', 0.9],
  ],
  [],
  [
    [10, 'C5', 0.5],
    [12, 'D5', 0.9],
  ],
  [],
  [
    [6, 'A4', 0.9],
    [10, 'C5', 0.4],
    [12, 'D5', 0.9],
  ],
  [],
  [
    [6, 'C5', 0.5],
    [8, 'D5', 0.9],
    [12, 'F5', 0.4],
    [14, 'D5', 0.4],
  ],
  [],
  [
    [6, 'A4', 0.5],
    [8, 'G4', 0.9],
    [12, 'A4', 0.9],
  ],
  [],
  [],
  [],
  [
    [4, 'A4', 0.9],
    [8, 'C5', 0.5],
    [10, 'A4', 0.5],
    [12, 'D5', 0.9],
  ],
];

/** Low strings: the root on the downbeat, its fifth (or a neighbor) across the bar. */
const LOW: Bars = (
  [
    ['D3', 'A3'],
    ['G2', 'D3'],
    ['D3', 'A3'],
    ['G2', 'D3'],
    ['D3', 'A3'],
    ['F2', 'C3'],
    ['C3', 'G3'],
    ['D3', 'A2'],
    ['F2', 'C3'],
    ['G2', 'D3'],
    ['F2', 'C3'],
    ['D3', 'A2'],
    ['D3', 'A3'],
    ['F2', 'C3'],
    ['C3', 'G2'],
    ['D3', 'A2'],
  ] as const
).map(([root, up]) => [
  [0, root],
  [8, up],
]);

export const LOBBY_BARS = TUNE.length;
/** Every pitch the song uses (the scale test reads this). */
export const lobbyNotes: readonly string[] = [TUNE, ANSWERS, LOW].flatMap(pitches);

export function createForumLobby(rng?: Rng): Song {
  return {
    id: 'forum-lobby',
    bpm: BPM,
    intensities: 1,
    lobbyDb: -12,
    create(ctx: SongContext): SongInstance {
      const rig = createRig(ctx);
      const lyre = rig.lyre(pitches(TUNE), -12, rig.layer('lyre', 0.35));
      const low = rig.lyre(pitches(LOW), -16, rig.layer('strings', 0.2));
      const drum = rig.drum(-20, rig.layer('drum', 0.25));
      const zill = rig.zill('A6', -39, rig.layer('cymbals', 0.4));
      const flute = rig.flute(-24, rig.layer('flute', 0.5));
      const at = (time: number, step: number): number =>
        time + (step + (step % 4 === 2 ? SWING * 2 : 0)) * STEP_S;

      rig.everyBar((n, time) => {
        const bar = n % LOBBY_BARS;
        const answering = Math.floor(n / LOBBY_BARS) % 2 === 1;
        for (const [step, note] of TUNE[bar]!)
          lyre.triggerAttack(note, at(time, step), step % 8 === 0 ? 0.85 : 0.65);
        for (const [step, note] of LOW[bar]!)
          low.triggerAttack(note, at(time, step), step === 0 ? 0.8 : 0.5);
        if (answering)
          for (const [step, note, beats = 0.5] of ANSWERS[bar]!)
            flute.triggerAttackRelease(note, beats * 4 * STEP_S, at(time, step), 0.7);
        // Dum . . tek . dum tek: light, and lighter still on every fourth bar.
        const soft = bar % 4 === 3 ? 0.6 : 1;
        drum.low(at(time, 0), 0.8 * soft);
        drum.low(at(time, 10), 0.45 * soft);
        for (const step of bar % 2 ? [6, 12, 14] : [6, 12]) drum.rim(at(time, step), 0.4 * soft);
        if (bar % 4 === 3) zill.triggerAttack('A6', at(time, 8), 0.6);
      });

      return rig.instance(
        () => undefined, // one intensity
        createCrowd(ctx, { gainDb: CROWD_DB, ...(rng ? { rng } : {}) }),
      );
    },
  };
}

export const forumLobby: Song = createForumLobby();
