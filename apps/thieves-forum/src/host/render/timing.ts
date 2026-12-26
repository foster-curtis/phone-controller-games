// Timing curves of the TV effects (SPEC §6.16, §6.21; ART_NOTES "Effects"; BUILD_PLAN TF20): pops,
// fades, the glint, the pot's coin shower and the firework burst, as functions of age or lifetime
// fraction. Pure, so tests sample them headless; `effects.ts` draws them. Render-only constants: they
// change how an effect looks, never when the sim does anything.

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;

/** Pop-in length, ms. */
export const POP_MS = 220;

/** Scale of a pop-in at `age` ms: up past full size, then settling on 1. */
export function popScale(age: number, ms = POP_MS): number {
  const u = clamp01(age / ms);
  if (u >= 1) return 1;
  const c = 2.2;
  return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2;
}

/** Opacity at lifetime fraction `u`: full, then out over the last `tail`. */
export const fadeTail = (u: number, tail = 0.25) => clamp01((1 - u) / tail);

/** The glint grows fast (spinning), then shrinks and fades slower. */
const GLINT_PEAK = 0.35;
export function glintAt(u: number): { scale: number; rot: number; alpha: number } {
  const v = clamp01(u);
  const scale = v < GLINT_PEAK ? easeOut(v / GLINT_PEAK) : (1 - v) / (1 - GLINT_PEAK);
  return { scale, rot: easeOut(v) * Math.PI, alpha: Math.min(1, scale * 1.6) };
}

/** The catch starburst: a rattle while it is fresh, and an echo ring thrown off as it lands. */
export const BURST = {
  scale: 1.35,
  /** Lifted this far (px), so the bigger star still leaves the thief's face showing. */
  liftPx: 12,
  rattleMs: 380,
  /** Radians. */
  rattle: 0.12,
  echoMs: 420,
  /** The echo grows to this scale and starts at this opacity. */
  echoTo: 2.1,
  echoAlpha: 0.5,
} as const;

export const burstRattle = (age: number) =>
  Math.sin(age / 22) * BURST.rattle * clamp01(1 - age / BURST.rattleMs);

/** The pot flying to the catcher. The count is fixed: it never says how much was in the bag. */
export const SHOWER = {
  coins: 8,
  /** The starburst is read first, ms. */
  delayMs: 140,
  /** Each coin leaves this long after the one before, ms. */
  staggerMs: 45,
  /** Arc height, px: the first coin's, and how much the rest vary. */
  liftPx: 74,
  liftVaryPx: 34,
  /** How far the coins fan out sideways mid-flight, px each way. */
  fanPx: 30,
  /** Coins leave from and land at purse height: this far below the head points the scene gives, px. */
  purseDy: 70,
} as const;

/** Coin `i` of the shower at fraction `u` of its own flight, relative to the straight thief-catcher line. */
export function showerCoin(
  i: number,
  u: number,
): { along: number; dx: number; lift: number; flip: number } {
  const v = clamp01(u);
  const arch = Math.sin(v * Math.PI);
  // A fixed, uneven spread, so the same catch always looks the same.
  const side = ((i * 5) % SHOWER.coins) / (SHOWER.coins - 1) - 0.5;
  const high = ((i * 3) % SHOWER.coins) / (SHOWER.coins - 1);
  return {
    // Up and out first, then drawn in to the catcher.
    along: v * v * (3 - 2 * v),
    dx: side * 2 * SHOWER.fanPx * arch,
    lift: (SHOWER.liftPx + high * SHOWER.liftVaryPx) * arch,
    // Each coin turns on its own beat and never goes quite edge-on, so the shower stays gold.
    flip: Math.max(0.3, Math.abs(Math.cos(v * 9 + i * 1.7))),
  };
}

/** A firework: flash, a ring of rays bursting out, a smaller ring of the other color, falling sparks. */
export const FIREWORK = {
  flashMs: 180,
  innerScale: 0.56,
  /** The inner ring opens this long after the outer one, ms. */
  innerDelayMs: 90,
  /** Half the angle between two of the drawing's 14 rays, so the rings interleave. */
  innerTurn: Math.PI / 14,
  sparks: 7,
  /** Where the sparks start: the ray tips, in the drawing's units. */
  sparkR: 40,
  /** How far sparks fall and drift out by the end, drawing units. */
  sparkFall: 30,
  sparkOut: 8,
} as const;

/** The burst's rays at lifetime fraction `u`: snaps open, hangs with a slight sag, burns out. */
export function fireworkRing(u: number): { scale: number; alpha: number; sag: number } {
  const v = clamp01(u);
  return {
    scale: 0.12 + 0.88 * easeOut(v / 0.4),
    alpha: v < 0.4 ? 1 : clamp01(1 - (v - 0.4) / 0.45),
    sag: 6 * v * v,
  };
}

/** Falling spark `i` at fraction `u`: hidden until the rays are out, then it drops and twinkles away. */
export function fireworkSpark(
  i: number,
  u: number,
): { dx: number; dy: number; scale: number; alpha: number } {
  const v = clamp01((u - 0.28) / 0.72);
  const a = (i / FIREWORK.sparks) * Math.PI * 2 + 0.2;
  const r = FIREWORK.sparkR + FIREWORK.sparkOut * easeOut(v);
  const twinkle = 0.65 + 0.35 * Math.sin(v * 22 + i * 2.1);
  return {
    dx: Math.cos(a) * r,
    dy: Math.sin(a) * r + FIREWORK.sparkFall * v * v,
    scale: (0.75 - 0.4 * v) * twinkle,
    alpha: u <= 0.28 ? 0 : clamp01((1 - v) * 1.6),
  };
}
