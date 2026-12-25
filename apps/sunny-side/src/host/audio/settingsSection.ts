// The "Sound" section of the host settings menu (SPEC §6.10.5): volume and mute per bus, read from
// and written to the audio engine (which persists them).
import type { AudioEngine, BusId } from '@pcg/audio-kit';
import type { SettingsSection } from '../settings/types';

const BUSES: readonly { bus: BusId; label: string }[] = [
  { bus: 'master', label: 'Master' },
  { bus: 'music', label: 'Music' },
  { bus: 'sfx', label: 'Effects' },
];

export function audioSettingsSection(
  engine: Pick<AudioEngine, 'getVolume' | 'setVolume' | 'isMuted' | 'setMuted'>,
): SettingsSection {
  return {
    id: 'sound',
    title: 'Sound',
    items: BUSES.flatMap(({ bus, label }) => [
      {
        kind: 'slider' as const,
        id: `${bus}-volume`,
        label: `${label} volume`,
        min: 0,
        max: 1,
        step: 0.1,
        get: () => engine.getVolume(bus),
        set: (v: number) => engine.setVolume(bus, v),
      },
      {
        kind: 'toggle' as const,
        id: `${bus}-mute`,
        label: `Mute ${label.toLowerCase()}`,
        get: () => engine.isMuted(bus),
        set: (on: boolean) => engine.setMuted(bus, on),
      },
    ]),
  };
}
