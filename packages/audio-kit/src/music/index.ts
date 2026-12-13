// Music host (SPEC §6.10): lazy Tone.js on the engine's AudioContext and music bus, next-bar
// intensity, levels, fades, stings. AU0 stub; AU2 implements it behind the same signature.
import type { AudioEngine, MusicHost, MusicHostOptions } from '../types';

export function createMusicHost(_engine: AudioEngine, _options?: MusicHostOptions): MusicHost {
  throw new Error('createMusicHost: not implemented yet (AU2)');
}

/**
 * Audio-clock time of the first bar line strictly after `now`, for a song whose bar 0 started at
 * `start` (seconds). Pure: the next-bar scheduling test drives it.
 */
export function nextBarTime(_now: number, _start: number, _bpm: number, _beatsPerBar = 4): number {
  throw new Error('nextBarTime: not implemented yet (AU2)');
}
