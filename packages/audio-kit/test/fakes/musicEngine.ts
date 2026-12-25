// A fake AudioEngine for the music host tests: only context, unlock state, the music bus and
// onChange matter; every other method is an inert stub.
import type { AudioEngine, BusId } from '../../src/types';

export function createFakeEngine() {
  const listeners = new Set<() => void>();
  const context = { fake: 'AudioContext' } as unknown as AudioContext;
  const musicBus = { fake: 'music bus' } as unknown as GainNode;
  let unlocked = false;

  const engine: AudioEngine = {
    get context() {
      return unlocked ? context : null;
    },
    get unlocked() {
      return unlocked;
    },
    unlock() {
      if (unlocked) return;
      unlocked = true;
      for (const l of [...listeners]) l();
    },
    play: () => false,
    setBank: () => undefined,
    bank: { sounds: {}, tuning: {} },
    getVolume: () => 1,
    setVolume: () => undefined,
    isMuted: () => false,
    setMuted: () => undefined,
    settings: {
      master: { volume: 1, muted: false },
      sfx: { volume: 1, muted: false },
      music: { volume: 1, muted: false },
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    duck: () => undefined,
    setPaused: () => undefined,
    paused: false,
    stopAll: () => undefined,
    bus: (id: BusId) => (unlocked && id === 'music' ? musicBus : null),
    dispose: () => undefined,
  };
  return { engine, context, musicBus, listenerCount: () => listeners.size };
}
