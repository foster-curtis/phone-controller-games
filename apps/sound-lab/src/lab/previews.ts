// Preview mappings and scripts (Sunny Side SPEC §6.10.8). Constants here mirror the game's cue
// director, apps/sunny-side/src/host/audio/cues.ts (BUMP_SPEED, KO_DELAY_MS): the lab may import
// only `src/audio/**` from a game, so they are copied; keep them in step by hand.
import type { SoundStep } from '@pcg/audio-kit';

/** cues.ts BUMP_SPEED: below `min` px/s a contact is silent; `full` and up is amount 1. */
export const BUMP_SPEED = { min: 60, full: 900 } as const;
/** cues.ts KO_DELAY_MS: the scorer's KO chime follows the ring-out by this long. */
export const KO_DELAY_MS = 500;
/** Slider range for the speed preview (px/s). */
export const SPEED_SLIDER_MAX = 1200;

/** Speed (px/s) to the 0..1 `amount` the director passes; null = too soft to play at all. */
export function bumpAmount(speed: number): number | null {
  if (speed < BUMP_SPEED.min) return null;
  return Math.min(1, (speed - BUMP_SPEED.min) / (BUMP_SPEED.full - BUMP_SPEED.min));
}

/** Sunny Side's countdown ids (the preview is specific to that game's bank). */
export const COUNTDOWN = {
  cue: 'countdown',
  click: 'stove_click',
  boom: 'burner_ignite',
  /** "2" lands here; clicks start with it (SPEC §6.10.9 #2). */
  twoAt: 1000,
} as const;

/**
 * Rebuilds the click steps of a countdown: `perSecond` clicks per second from `twoAt` until the
 * boom step. Other steps keep their order; the clicks sit just before the boom step.
 */
export function withClickRate(
  steps: readonly SoundStep[],
  perSecond: number,
  ids: Pick<typeof COUNTDOWN, 'click' | 'boom' | 'twoAt'> = COUNTDOWN,
): SoundStep[] {
  const rest = steps.filter((s) => s.sound !== ids.click);
  const boomIdx = rest.findIndex((s) => s.sound === ids.boom);
  const boomAt = boomIdx >= 0 ? rest[boomIdx]!.at : Math.max(0, ...rest.map((s) => s.at)) + 250;
  const clicks: SoundStep[] = [];
  if (perSecond > 0) {
    const gap = 1000 / perSecond;
    for (let t = ids.twoAt, n = 0; t < boomAt && n < 200; t += gap, n++) {
      clicks.push({ at: Math.round(t), sound: ids.click });
    }
  }
  const at = boomIdx >= 0 ? boomIdx : rest.length;
  return [...rest.slice(0, at), ...clicks, ...rest.slice(at)];
}

/** Clicks per second of the current steps (for the control's initial value). */
export function clickRate(steps: readonly SoundStep[], click = COUNTDOWN.click): number {
  const at = steps.filter((s) => s.sound === click).map((s) => s.at);
  const [a, b] = at;
  return a !== undefined && b !== undefined && b > a ? Math.round((1000 / (b - a)) * 10) / 10 : 4;
}

export interface MixEvent {
  /** ms from the start of the scrum. */
  at: number;
  cue: string;
  amount?: number;
  note: string;
}

/** Small seeded RNG so a scrum is repeatable per seed. */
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

/** The scripted 10 s scrum: random bumps at varied speeds, a slam, a hot ring-out with its KO chime, a ghost pulse. */
export function mixScript(seed = 1, lengthMs = 10_000): MixEvent[] {
  const rnd = mulberry32(seed);
  const ev: MixEvent[] = [];
  for (let t = 300; t < lengthMs - 500; t += 80 + rnd() * 320) {
    const speed = BUMP_SPEED.min + rnd() * (SPEED_SLIDER_MAX - BUMP_SPEED.min);
    const amount = bumpAmount(speed);
    if (amount !== null) {
      ev.push({
        at: Math.round(t),
        cue: 'egg_bump',
        amount,
        note: `bump ${Math.round(speed)} px/s`,
      });
    }
  }
  ev.push({ at: 3200, cue: 'slam_release', amount: 0.8, note: 'slam, charge 0.8' });
  ev.push({ at: 6000, cue: 'ring_out_hot', note: 'hot ring-out' });
  ev.push({ at: 6000 + KO_DELAY_MS, cue: 'score_ko', note: 'KO chime' });
  ev.push({ at: 8000, cue: 'ghost_pulse', note: 'ghost pulse' });
  return ev.sort((a, b) => a.at - b.at);
}
