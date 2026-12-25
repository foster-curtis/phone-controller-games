// Pure edits of a SoundBankFile (the lab's in-memory bank). Every function returns a new bank.
import type { BankEntry, CueTuning, SoundBankFile, SoundStep } from '@pcg/audio-kit';

export const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

export const setEntry = (b: SoundBankFile, id: string, entry: BankEntry): SoundBankFile => ({
  ...b,
  sounds: { ...b.sounds, [id]: entry },
});

/** Ids a layered / sequence entry plays (its parts). */
export const partsOf = (e: BankEntry | undefined): string[] =>
  !e || Array.isArray(e)
    ? []
    : 'layers' in e
      ? e.layers.map((s) => s.sound)
      : 'sequence' in e
        ? e.sequence.map((s) => s.sound)
        : [];

/** Ids whose entries play `id`. */
export const usedBy = (b: SoundBankFile, id: string): string[] =>
  Object.entries(b.sounds)
    .filter(([, e]) => partsOf(e).includes(id))
    .map(([k]) => k);

export function addSound(b: SoundBankFile, id: string, entry: BankEntry): SoundBankFile {
  if (!ID_PATTERN.test(id)) throw new Error(`id must match ${ID_PATTERN}`);
  if (id in b.sounds) throw new Error(`'${id}' already exists`);
  return setEntry(b, id, entry);
}

/** Removes an unreferenced sound with its tuning and note. */
export function removeSound(b: SoundBankFile, id: string): SoundBankFile {
  const users = usedBy(b, id);
  if (users.length) throw new Error(`used by ${users.join(', ')}`);
  const { [id]: _s, ...sounds } = b.sounds;
  const { [id]: _t, ...tuning } = b.tuning;
  const { [id]: _n, ...notes } = b.notes ?? {};
  return { sounds, tuning, ...(Object.keys(notes).length ? { notes } : {}) };
}

export function setTuning(b: SoundBankFile, id: string, t: CueTuning | null): SoundBankFile {
  const { [id]: _old, ...rest } = b.tuning;
  return { ...b, tuning: t ? { ...rest, ...{ [id]: t } } : rest };
}

export function setNote(b: SoundBankFile, id: string, note: string): SoundBankFile {
  const { [id]: _old, ...rest } = b.notes ?? {};
  const notes = note ? { ...rest, [id]: note } : rest;
  const { notes: _n, ...base } = b;
  return Object.keys(notes).length ? { ...base, notes } : base;
}

/** Steps sorted for display never reorder the data: the file keeps the author's order. */
export const withStep = (
  steps: readonly SoundStep[],
  i: number,
  s: Partial<SoundStep>,
): SoundStep[] => steps.map((x, j) => (j === i ? { ...x, ...s } : x));

export const DEFAULT_TUNING: CueTuning = { volume: 0.6, max: 3, windowMs: 150, priority: 5 };

/** Same data, ignoring key order (dirty check). */
export const sameBank = (a: SoundBankFile, b: SoundBankFile): boolean =>
  JSON.stringify([Object.entries(a.sounds), Object.entries(a.tuning), a.notes ?? {}]) ===
  JSON.stringify([Object.entries(b.sounds), Object.entries(b.tuning), b.notes ?? {}]);
