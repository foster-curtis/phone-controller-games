// Audio engine (SPEC §6.10, PLATFORM decision #14): one AudioContext, unlock, busses, caps,
// scaled / delayed play, layered + sequence scheduling on the audio clock, ducking, pause.
// AU0 stub: silent; AU1 implements it behind the same signature.
import type { AudioEngine, AudioEngineOptions } from '../types';

export function createAudioEngine(_options: AudioEngineOptions): AudioEngine {
  throw new Error('createAudioEngine: not implemented yet (AU1)');
}
