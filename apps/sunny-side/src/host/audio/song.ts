// The one place the host picks its song (SPEC §6.10.6). The music code lives in src/audio/music/
// (Tone.js, lazy-loaded by the music host), never imported by anything else on the host.
import type { Song } from '@pcg/audio-kit';
import { skilletShuffle } from '../../audio/music';

export const hostSong: Song = skilletShuffle;
