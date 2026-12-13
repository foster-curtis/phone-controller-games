// Bank rendering (SPEC §6.10): a ZzFX entry to buffer-ready samples, and the layered / sequence
// mixes the lint measures. The engine plays layers and steps as separate sources; mixing here only
// reproduces what they sum to.
import type { BankEntry, SoundBank, ZzfxParams } from '../types';
import { ZZFX_VOLUME, entryKind } from './index';
import { ZZFX_SAMPLE_RATE, buildSamples } from './zzfx';

/** ZzFX's default `randomness` when the array leaves it off. */
export const ZZFX_DEFAULT_RANDOMNESS = 0.05;

/** The ± playback-rate fraction a play varies by (ZzFX's `ZZFXSound` does the same). */
export function zzfxRandomness(params: ZzfxParams): number {
  const r = params[1];
  return typeof r === 'number' && Number.isFinite(r) ? Math.abs(r) : ZZFX_DEFAULT_RANDOMNESS;
}

/**
 * The samples the engine plays: randomness forced to 0 (pitch varies per play instead), then
 * × `ZZFX_VOLUME`, so peaks match the ZzFX designer.
 */
export function renderZzfx(
  params: ZzfxParams,
  sampleRate = ZZFX_SAMPLE_RATE,
  random: () => number = Math.random,
): Float32Array {
  const exact = [...params];
  exact[1] = 0;
  const out = buildSamples(exact, sampleRate, random);
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * ZZFX_VOLUME;
  return out;
}

/** Cache key for one entry's rendered buffer: changes exactly when its params do. */
export const paramsKey = (params: ZzfxParams): string => JSON.stringify(params);

/** One ZzFX source of a cue: which entry, and when it starts relative to the cue (seconds). */
export interface Part {
  readonly id: string;
  readonly params: ZzfxParams;
  readonly offsetS: number;
}

/**
 * Flattens an entry into its ZzFX parts. Layers keep their own offsets; sequence steps are
 * stretched by `timeScale` (a layered step's inner offsets are sound design, so they aren't).
 * References that don't resolve (unknown, wrong kind) are skipped; the lint reports them.
 */
export function flattenParts(bank: SoundBank, entry: BankEntry, id: string, timeScale = 1): Part[] {
  const kind = entryKind(entry);
  if (kind === 'zzfx') return [{ id, params: entry as ZzfxParams, offsetS: 0 }];
  if (kind === 'layered') return layerParts(bank, entry as { layers: readonly Step[] }, 0);
  if (kind !== 'sequence') return [];
  const parts: Part[] = [];
  for (const step of (entry as { sequence: readonly Step[] }).sequence) {
    const at = finiteAt(step.at) * timeScale;
    const ref = bank[step.sound];
    if (ref === undefined) continue;
    const refKind = entryKind(ref);
    if (refKind === 'zzfx') parts.push({ id: step.sound, params: ref as ZzfxParams, offsetS: at });
    else if (refKind === 'layered') {
      parts.push(...layerParts(bank, ref as { layers: readonly Step[] }, at));
    }
  }
  return parts;
}

interface Step {
  readonly at: number;
  readonly sound: string;
}

const finiteAt = (ms: number): number => (Number.isFinite(ms) ? Math.max(0, ms) / 1000 : 0);

function layerParts(bank: SoundBank, entry: { layers: readonly Step[] }, baseS: number): Part[] {
  const parts: Part[] = [];
  for (const layer of entry.layers) {
    const ref = bank[layer.sound];
    if (ref === undefined || entryKind(ref) !== 'zzfx') continue;
    parts.push({ id: layer.sound, params: ref as ZzfxParams, offsetS: baseS + finiteAt(layer.at) });
  }
  return parts;
}

/** Sums `src` × `gain` into `target` starting at sample `offset` (clipped to `target`'s end). */
export function mixInto(target: Float32Array, src: Float32Array, offset: number, gain = 1): void {
  const end = Math.min(src.length, target.length - offset);
  for (let i = 0; i < end; i++) target[offset + i] = target[offset + i]! + src[i]! * gain;
}

/**
 * Mixes parts to one mono buffer at `sampleRate`, as the engine would sound them at rate 1.
 * `render` returns one part's samples (cache it per id).
 */
export function mixParts(
  parts: readonly Part[],
  sampleRate: number,
  render: (part: Part) => Float32Array,
): Float32Array {
  const placed = parts.map((p) => ({
    samples: render(p),
    offset: Math.round(p.offsetS * sampleRate),
  }));
  const length = placed.reduce((n, p) => Math.max(n, p.offset + p.samples.length), 0);
  const out = new Float32Array(length);
  for (const p of placed) mixInto(out, p.samples, p.offset);
  return out;
}

/** Highest |sample|; NaN if any sample is NaN. */
export function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!;
    if (Number.isNaN(v)) return NaN;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  return peak;
}

/** Deterministic PRNG for the lint and tests (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
