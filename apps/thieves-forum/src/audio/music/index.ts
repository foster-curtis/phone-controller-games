// The forum's songs (SPEC §6.20, §12.8). The sound lab finds every game's music through
// apps/<game>/src/audio/music/index.ts exporting `songs`. The crowd bed is not a song: the lobby and
// round songs build it as extra layers (crowd.ts), because the music host plays one song at a time.
import type { Song } from '@pcg/audio-kit';
import { forumLobby } from './forumLobby';
import { forumPodium } from './forumPodium';
import { forumRound } from './forumRound';

export const songs: readonly Song[] = [forumLobby, forumRound, forumPodium];
export { forumLobby, forumPodium, forumRound };
