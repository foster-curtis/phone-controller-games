// The forum's struck and plucked sounds as plain sample math (SPEC §6.20, §12.8): a Karplus-Strong lyre
// string, a soft key, finger cymbals and a small room's echo. The songs load them into Tone samplers.
// Not Tone's `PluckSynth` and `Reverb`, because the first runs on an AudioWorklet and the second renders
// asynchronously; these are ready at once and run in tests (BUILD_PLAN §8 [TF19]).

export type Rng = () => number;

/** A small seeded generator, so a rendered note is the same every time (mulberry32). */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEMITONE: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency of a note name such as `F#4` (A4 = 440 Hz). */
export function noteHz(note: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(note);
  if (!m) throw new Error(`bad note ${note}`);
  const midi = 12 * (Number(m[3]) + 1) + SEMITONE[m[1]!]! + (m[2] ? 1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Scales to `peak` and fades the last 60 ms, so a sample never ends on a step. */
function finish(out: Float32Array, rate: number, peak: number): Float32Array {
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const fade = Math.min(out.length, Math.floor(rate * 0.06));
  const k = max > 0 ? peak / max : 0;
  for (let i = 0; i < out.length; i++) out[i]! *= k * Math.min(1, (out.length - 1 - i) / fade);
  return out;
}

/** A plucked gut string: a soft noise burst circulating in a tuned, damped delay line. */
export function renderPluck(hz: number, rate: number, seconds = 2.6): Float32Array {
  const out = new Float32Array(Math.floor(rate * seconds));
  const period = rate / hz;
  // The two-point average in the loop delays by half a sample; an all-pass makes up the fraction.
  const len = Math.floor(period - 0.6);
  const frac = period - 0.5 - len;
  const c = (1 - frac) / (1 + frac);
  const loss = 10 ** (-3 / (hz * seconds * 1.1));
  const line = new Float32Array(len);
  const rng = seeded(Math.round(hz * 100));
  // Low-passed twice: a fingertip, not a plectrum.
  let a = 0;
  let b = 0;
  let mean = 0;
  for (let i = 0; i < len; i++) {
    a += 0.45 * (rng() * 2 - 1 - a);
    b += 0.55 * (a - b);
    line[i] = b;
    mean += b / len;
  }
  for (let i = 0; i < len; i++) line[i]! -= mean;
  // Plucked a fifth of the way along the string, which hollows out the tone.
  const pick = Math.max(1, Math.floor(len / 5));
  const shaped = line.map((v, i) => v - 0.8 * line[(i + len - pick) % len]!);
  line.set(shaped);
  let prev = 0;
  let prevAvg = 0;
  let prevOut = 0;
  for (let n = 0, i = 0; n < out.length; n++) {
    const x = line[i]!;
    const avg = 0.5 * (x + prev);
    prev = x;
    const y = c * avg + prevAvg - c * prevOut;
    prevAvg = avg;
    prevOut = y;
    line[i] = y * loss;
    out[n] = x * Math.min(1, n / (rate * 0.002));
    if (++i === len) i = 0;
  }
  return finish(out, rate, 0.9);
}

/** Decaying sine partials: [frequency ratio, level, seconds to fall by 60 dB]. */
function renderPartials(
  hz: number,
  rate: number,
  seconds: number,
  attackS: number,
  partials: readonly (readonly [number, number, number])[],
): Float32Array {
  const out = new Float32Array(Math.floor(rate * seconds));
  for (const [ratio, level, t60] of partials) {
    // A decaying sine by recursion: much cheaper than a `Math.sin` per sample.
    const w = (2 * Math.PI * hz * ratio) / rate;
    const k = 10 ** (-3 / (t60 * rate));
    const c1 = 2 * k * Math.cos(w);
    const c2 = -k * k;
    let y2 = 0;
    let y1 = level * k * Math.sin(w);
    for (let n = 1; n < out.length; n++) {
      out[n]! += y1;
      const y = c1 * y1 + c2 * y2;
      y2 = y1;
      y1 = y;
    }
  }
  const attack = Math.floor(rate * attackS);
  for (let n = 0; n < attack; n++) out[n]! *= n / attack;
  return finish(out, rate, 0.9);
}

/** A soft, felted key: mostly the fundamental, slow to speak. */
export const renderKey = (hz: number, rate: number): Float32Array =>
  renderPartials(hz, rate, 3.4, 0.014, [
    [1, 1, 3.4],
    [2, 0.22, 1.8],
    [3, 0.07, 0.9],
    [4.02, 0.03, 0.4],
  ]);

/** Finger cymbals: a pair of small bronze discs, slightly out of tune with each other. */
export const renderZill = (hz: number, rate: number): Float32Array =>
  renderPartials(hz, rate, 1.3, 0.002, [
    [1, 1, 1.3],
    [1.007, 0.8, 1.2],
    [2.32, 0.35, 0.6],
    [2.34, 0.3, 0.5],
    [3.9, 0.12, 0.25],
  ]);

/** The pitch `renderBuzz` is written at; its playback rate sets a voice's own. */
export const BUZZ_HZ = 147;

/**
 * A throat's buzz to loop: whole cycles of a soft sawtooth (nothing above 5 kHz), each a touch louder or
 * softer than the last, so it isn't an organ pipe. Every cycle starts at zero, so the loop has no step.
 */
export function renderBuzz(rate: number): Float32Array {
  const cycle = Math.round(rate / BUZZ_HZ);
  const cycles = 60;
  const wave = new Float32Array(cycle);
  for (let h = 1; h * BUZZ_HZ < 5000; h++)
    for (let n = 0; n < cycle; n++) wave[n]! += Math.sin((2 * Math.PI * h * n) / cycle) / h;
  const rng = seeded(147);
  const out = new Float32Array(cycle * cycles);
  for (let c = 0; c < cycles; c++) {
    const k = 0.42 * (0.85 + 0.3 * rng());
    for (let n = 0; n < cycle; n++) out[c * cycle + n] = wave[n]! * k;
  }
  return out;
}

/** A small stone courtyard's echo (stereo impulse response): darkening noise that dies away. */
export function renderRoom(rate: number, seconds: number): Float32Array[] {
  return [1, 2].map((seed) => {
    const rng = seeded(seed * 7919);
    const out = new Float32Array(Math.floor(rate * seconds));
    let y = 0;
    for (let n = 0; n < out.length; n++) {
      const t = n / out.length;
      y += (0.5 - 0.4 * t) * (rng() * 2 - 1 - y);
      out[n] = y * 10 ** (-3 * t) * Math.min(1, n / (rate * 0.004));
    }
    return finish(out, rate, 1);
  });
}
