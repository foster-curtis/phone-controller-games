// Pure formatting and thresholds for the TV HUD (SPEC §6.9 distance meter, decision #58).
import { BALANCE } from '../../content/balance';

export type MeterState = 'plain' | 'near' | 'close';

/** 15 m or more: plain; under 15 m: red glow; under 7 m: brighter glow and shake (§6.9). */
export function meterState(distanceM: number): MeterState {
  if (distanceM < BALANCE.meterShakeM) return 'close';
  if (distanceM < BALANCE.meterGlowM) return 'near';
  return 'plain';
}

/** "12 m". Floored, so a number never reads as one threshold while glowing as the other. */
export function formatMeters(distanceM: number | null): string {
  return distanceM === null ? '… m' : `${Math.floor(Math.max(0, distanceM))} m`;
}

/** m:ss, rounded up (a clock at 0:00 means the time is up). */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Whole seconds left for a countdown, rounded up. */
export function secondsLeft(ms: number): number {
  return Math.max(0, Math.ceil(ms / 1000));
}
