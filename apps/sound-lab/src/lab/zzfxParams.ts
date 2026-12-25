// The 21 ZzFX 1.4.0 parameters (order of `ZzfxParams` in @pcg/audio-kit types), with the editor's
// ranges and ZzFX's own defaults, which apply to trailing entries a bank array leaves off.
export interface ParamDef {
  name: string;
  min: number;
  max: number;
  step: number;
  /** ZzFX's default for a missing entry. */
  def: number;
}

export const PARAMS: readonly ParamDef[] = [
  { name: 'volume', min: 0, max: 4, step: 0.01, def: 1 },
  { name: 'randomness', min: 0, max: 0.5, step: 0.005, def: 0.05 },
  { name: 'frequency', min: 20, max: 4000, step: 1, def: 220 },
  { name: 'attack', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'sustain', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'release', min: 0, max: 1, step: 0.005, def: 0.1 },
  { name: 'shape', min: 0, max: 5, step: 1, def: 0 },
  { name: 'shapeCurve', min: 0, max: 3, step: 0.05, def: 1 },
  { name: 'slide', min: -50, max: 50, step: 0.1, def: 0 },
  { name: 'deltaSlide', min: -50, max: 50, step: 0.1, def: 0 },
  { name: 'pitchJump', min: -1200, max: 1200, step: 1, def: 0 },
  { name: 'pitchJumpTime', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'repeatTime', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'noise', min: 0, max: 5, step: 0.05, def: 0 },
  { name: 'modulation', min: -50, max: 50, step: 0.1, def: 0 },
  { name: 'bitCrush', min: 0, max: 1, step: 0.01, def: 0 },
  { name: 'delay', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'sustainVolume', min: 0, max: 1, step: 0.01, def: 1 },
  { name: 'decay', min: 0, max: 1, step: 0.005, def: 0 },
  { name: 'tremolo', min: 0, max: 1, step: 0.01, def: 0 },
  { name: 'filter', min: -4000, max: 4000, step: 10, def: 0 },
];

/** The value at `i`, or ZzFX's default when the array stops short. */
export const paramAt = (params: readonly number[], i: number): number =>
  params[i] ?? PARAMS[i]!.def;

/** A copy with `[i]` set, padding the gap before it with defaults. */
export function withParam(params: readonly number[], i: number, v: number): number[] {
  const out = [...params];
  while (out.length <= i) out.push(PARAMS[out.length]!.def);
  out[i] = v;
  return out;
}

/** Starting point for a new sound: a short mid beep. */
export const NEW_SOUND: readonly number[] = [1, 0.05, 440, 0, 0.05, 0.1, 0, 1];
