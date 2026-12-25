// What the lab's tabs share: the in-memory bank, the engine and the game's songs.
import type { Song, SoundBankFile } from '@pcg/audio-kit';
import type { LabAudio } from './labAudio';

export interface Ctx {
  readonly audio: LabAudio;
  readonly game: string;
  readonly songs: readonly Song[];
  bank(): SoundBankFile;
  /**
   * Replaces the bank (updates the engine and the dirty flag at once). `structural` edits (ids,
   * layers, steps added or removed) make the sounds tab rebuild its editor; value edits don't, so
   * a field keeps focus while you type.
   */
  edit(next: SoundBankFile, structural?: boolean): void;
  /** Fires after every edit, reload and game switch. */
  onChange(fn: (structural: boolean) => void): void;
}
