// Sunny Side's songs (SPEC §6.10.6). The sound lab finds every game's music through
// apps/<game>/src/audio/music/index.ts exporting `songs`.
import type { Song } from '@pcg/audio-kit';
import { skilletShuffle } from './skilletShuffle';

export const songs: readonly Song[] = [skilletShuffle];
export { skilletShuffle };
