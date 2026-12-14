// Bot skill (BUILD_PLAN CTM7; SPEC §12.3, §12.11 "?bots="): one number from 0 (clumsy) to 1 (sharp)
// becomes a reaction delay, aim noise and a plan horizon. Bots only exist behind `?bots=` and in the
// harness (SPEC §12.12 #9), so these are test and balance knobs, not gameplay tuning (not BALANCE).
import type { Rng } from '@pcg/game-kit';
import type { StickInput } from '../sim/types';

export interface Skill {
  /** 0–1, as given (clamped). */
  level: number;
  /** Ticks between what happens and what the bot sees (a person's reaction time). */
  reactionTicks: number;
  /** Max angle (radians) the bot's stick and dive wander off the line it means. */
  aimNoise: number;
  /** How far ahead (seconds) the bot predicts the other side's movement. */
  planHorizonS: number;
  /** Ticks between replans (roles, goals); inputs still come every tick. */
  replanTicks: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function skillOf(level: number): Skill {
  const t = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0.5;
  return {
    level: t,
    reactionTicks: Math.round(lerp(18, 3, t)),
    aimNoise: lerp(0.45, 0.03, t),
    planHorizonS: lerp(0.2, 1.2, t),
    replanTicks: Math.round(lerp(20, 8, t)),
  };
}

/** A stick of length ≤ 1 along (x, z), turned by up to ±noise radians. Zero stays zero. */
export function stick(x: number, z: number, button: boolean, rng?: Rng, noise = 0): StickInput {
  const l = Math.hypot(x, z);
  if (!Number.isFinite(l) || l < 1e-6) return { x: 0, z: 0, button };
  if (rng && noise > 0) {
    const a = (rng.next() * 2 - 1) * noise;
    const c = Math.cos(a);
    const s = Math.sin(a);
    [x, z] = [x * c - z * s, x * s + z * c];
  }
  const r = Math.hypot(x, z);
  const k = r > 1 ? 1 / r : 1;
  return { x: x * k, z: z * k, button };
}

/** Fixed-size history of a value per tick, so a bot can see the world `reactionTicks` late. */
export class Delay<T> {
  private readonly buf: T[] = [];
  private readonly cap: number;
  constructor(cap: number) {
    this.cap = cap;
  }
  push(v: T): void {
    this.buf.push(v);
    if (this.buf.length > this.cap) this.buf.shift();
  }
  /** Values kept so far (at most the size). */
  get size(): number {
    return this.buf.length;
  }
  /** The value `ago` pushes back (the oldest kept if fewer). */
  get(ago: number): T | undefined {
    const i = Math.max(0, this.buf.length - 1 - ago);
    return this.buf[i];
  }
}
