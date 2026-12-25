// Discovery by convention (PLATFORM decision #14): any app with `src/audio/sounds.ts` (exporting
// `bank`) shows up as a game; `src/audio/music/index.ts` (exporting `songs`) adds its music.
import type { Song, SoundBankFile } from '@pcg/audio-kit';

const banks = import.meta.glob<{ bank: SoundBankFile }>('../../*/src/audio/sounds.ts');
const music = import.meta.glob<{ songs: readonly Song[] }>('../../*/src/audio/music/index.ts');

const gameOf = (path: string): string => /\.\.\/\.\.\/([^/]+)\//.exec(path)?.[1] ?? path;

export const games = (): string[] => Object.keys(banks).map(gameOf).sort();

export async function loadBank(game: string): Promise<SoundBankFile> {
  const key = Object.keys(banks).find((k) => gameOf(k) === game);
  if (!key) throw new Error(`no bank for ${game}`);
  return structuredClone((await banks[key]!()).bank) as SoundBankFile;
}

/** A game with no music module (yet) has no songs. */
export async function loadSongs(game: string): Promise<readonly Song[]> {
  const key = Object.keys(music).find((k) => gameOf(k) === game);
  if (!key) return [];
  try {
    return (await music[key]!()).songs ?? [];
  } catch {
    return [];
  }
}
