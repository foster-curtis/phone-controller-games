// Music director (SPEC §6.20, §12.8): which song, level and one-shots go with each TV phase. The phase is
// its only input, plus first place showing on the podium. Nothing else about the game may reach it: a
// change tied to a theft, a chase, a score or where people are could give a thief away (SPEC §6.11).
import type { MusicHost, MusicLevel, Song } from '@pcg/audio-kit';
import { forumLobby, forumPodium, forumRound } from '../../audio/music';
import type { TvView } from '../ui/types';
import type { OneShots } from './ambience';

export type TvPhase = TvView['phase'];

interface Scene {
  readonly song: Song | null;
  readonly level: MusicLevel;
  readonly oneShots: boolean;
}
const SILENT: Scene = { song: null, level: 'full', oneShots: false };
const ROUND: Scene = { song: forumRound, level: 'full', oneShots: true };

export const SCENES: Readonly<Record<TvPhase, Scene>> = {
  lobby: { song: forumLobby, level: 'full', oneShots: false },
  rules: { song: forumLobby, level: 'lobby', oneShots: false },
  roundStart: ROUND,
  play: ROUND,
  handsUp: ROUND,
  reveal: SILENT,
  transition: SILENT,
  podium: { song: forumPodium, level: 'full', oneShots: false },
};

export const FADE_MS = 800;
/** The next song waits a moment longer than the fade: `MusicHost.play` cuts the old one dead. */
const NEXT_AFTER_MS = FADE_MS + 50;

export interface DirectorDeps {
  music: Pick<MusicHost, 'play' | 'stop' | 'setIntensity' | 'setLevel'>;
  oneShots: Pick<OneShots, 'setOn'>;
}

export interface Director {
  /** Call on every TV view; it acts only on a change. `firstPlace`: the podium shows the winner. */
  show(phase: TvPhase, firstPlace?: boolean): void;
  /** The song meant for the current phase (it may still be waiting for a fade). */
  readonly song: Song | null;
}

export function createDirector({ music, oneShots }: DirectorDeps): Director {
  let scene = SILENT;
  let intensity = 0;
  let playing: Song | null = null;
  let fading = false;

  const begin = (): void => {
    playing = scene.song;
    // Always both: the host keeps the last song's otherwise.
    if (playing) music.play(playing, { intensity, level: scene.level });
  };

  return {
    show(phase, firstPlace = false) {
      const next = SCENES[phase];
      const was = { scene, intensity };
      scene = next;
      intensity = phase === 'podium' && firstPlace ? 1 : 0;
      if (next.oneShots !== was.scene.oneShots) oneShots.setOn(next.oneShots);
      // While a song fades, only note what is wanted: the end of the fade starts that, or nothing. So a
      // change the phase has already moved on from never plays.
      if (fading) return;
      if (next.song === playing) {
        if (!playing) return;
        if (next.level !== was.scene.level) music.setLevel(next.level);
        if (intensity !== was.intensity) music.setIntensity(intensity);
        return;
      }
      if (!playing) return begin();
      music.stop(FADE_MS);
      playing = null;
      fading = true;
      setTimeout(() => {
        fading = false;
        begin();
      }, NEXT_AFTER_MS);
    },
    get song() {
      return scene.song;
    },
  };
}
