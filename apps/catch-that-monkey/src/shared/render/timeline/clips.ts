// The scripted moments as pure clip schedules (SPEC §6.2 steps 4–6, §6.9, §6.10, §12.8): which clip
// each body plays at a given time, and the intro's positions. The director (`../world.ts`) turns these
// into boundary calls; nothing here knows three.js or the rigs, so durations and order are tested
// against `balance.ts` in node. Plain TS (BUILD_PLAN CTM12; decisions #40, #44, #45, #62–#66).
import { BALANCE } from '../../../content/balance';
import type { ClipParams, KeeperClip, MonkeyClip } from '../boundary';

export interface Call<C extends string> {
  clip: C;
  params: ClipParams;
  /** Seconds since the clip started (a looping clip's clock). */
  t: number;
}

const call = <C extends string>(clip: C, t: number, params: ClipParams = {}): Call<C> => ({
  clip,
  params,
  t,
});
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

// ---- Durations (all from balance.ts) ----
export const INTRO_S = BALANCE.escapeIntroS;
export const GO_BEAT_S = BALANCE.goBeatS;
export const CATCH_CAM_S = BALANCE.catchCamS;
export const GETUP_S = BALANCE.catchGetUpS;
export const DANCE_S = BALANCE.victoryDanceS;
/** The catcher finishes the swing (the net comes down, THWOMP) before getting up. */
export const SLAM_S = 0.3;
/** After the slam the gloat lasts the rest of the catch cam. */
export const GLOAT_S = Math.max(0, CATCH_CAM_S - SLAM_S - GETUP_S);

// ---- Escape intro (§6.2 step 4): key swipe → a hat shove per keeper → the dash ----
/** Key swipe, as a share of the intro. */
export const KEY_SWIPE_S = INTRO_S * 0.28;
/** The dash away fills the last part of the intro. */
export const DASH_S = INTRO_S * 0.2;
/** The shoves share the time between the swipe and the dash. */
export function shoveWindow(): { start: number; end: number } {
  return { start: KEY_SWIPE_S, end: INTRO_S - DASH_S };
}
/** When the monkey shoves keeper `i`'s hat down (a pop per hat), seconds into the intro. */
export function shoveAt(i: number, keepers: number): number {
  const { start, end } = shoveWindow();
  const step = (end - start) / Math.max(1, keepers);
  return start + step * (i + 0.5);
}
/** How long a shove takes (the hat is down at its end). */
export const SHOVE_S = 0.25;

export interface IntroPose {
  monkey: Call<MonkeyClip>;
  keepers: Call<KeeperClip>[];
  /** Keepers whose hat is down by now (a pop each, for audio and tests). */
  hatsDown: number;
}

/** Everyone's clips `t` seconds into the intro. */
export function introAt(t: number, keepers: number): IntroPose {
  let monkey: Call<MonkeyClip>;
  if (t < KEY_SWIPE_S) monkey = call('keySwipe', t);
  else if (t < INTRO_S - DASH_S) monkey = call('hatShove', t - KEY_SWIPE_S);
  else monkey = call('run', t, { speed: BALANCE.runSpeed, stride: t * BALANCE.runSpeed * 2.3 });
  const ks: Call<KeeperClip>[] = [];
  let down = 0;
  for (let i = 0; i < keepers; i++) {
    const at = shoveAt(i, keepers);
    if (t < at - SHOVE_S * 0.5) ks.push(call('huh', t));
    else {
      ks.push(call('hatDown', t - at, { p: clamp01((t - at) / SHOVE_S) }));
      down++;
    }
  }
  return { monkey, keepers: ks, hatsDown: down };
}

export interface IntroPlace {
  x: number;
  z: number;
  facing: number;
  /** Ground speed for the run clip (0 while standing). */
  speed: number;
}

/**
 * Where the intro puts the monkey: it hops from keeper to keeper beside each (on the side toward
 * the plaza's middle), then darts to its spawn. Presentation only, the sim never scripts movement
 * (BUILD_PLAN §8). `keepers`: their spawns; `spawn`: the monkey's.
 */
export function introMonkeyPlace(
  t: number,
  keepers: readonly { x: number; z: number }[],
  spawn: { x: number; z: number },
  centre: { x: number; z: number },
): IntroPlace {
  const beside = (k: { x: number; z: number }) => {
    const dx = centre.x - k.x;
    const dz = centre.z - k.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: k.x + (dx / l) * 1.0, z: k.z + (dz / l) * 1.0, face: Math.atan2(-dx, -dz) };
  };
  const faceTo = (from: { x: number; z: number }, to: { x: number; z: number }) =>
    Math.atan2(to.x - from.x, to.z - from.z);
  const n = keepers.length;
  if (n === 0) return { x: spawn.x, z: spawn.z, facing: 0, speed: 0 };
  const first = beside(keepers[0]!);
  if (t < KEY_SWIPE_S)
    return { x: first.x, z: first.z, facing: faceTo(first, keepers[0]!), speed: 0 };
  if (t >= INTRO_S - DASH_S) {
    const last = beside(keepers[n - 1]!);
    const k = clamp01((t - (INTRO_S - DASH_S)) / DASH_S);
    const e = k * k * (3 - 2 * k);
    return {
      x: last.x + (spawn.x - last.x) * e,
      z: last.z + (spawn.z - last.z) * e,
      facing: faceTo(last, spawn),
      speed: BALANCE.runSpeed,
    };
  }
  // Which keeper's hat is next: stand beside it, hopping over in the half-second before the shove.
  let i = 0;
  while (i < n - 1 && t >= shoveAt(i, n) + SHOVE_S) i++;
  const here = beside(keepers[i]!);
  const prev = i === 0 ? first : beside(keepers[i - 1]!);
  const hopStart = i === 0 ? KEY_SWIPE_S : shoveAt(i - 1, n) + SHOVE_S;
  const hopEnd = Math.max(hopStart + 0.01, shoveAt(i, n) - SHOVE_S * 0.5);
  const k = clamp01((t - hopStart) / (hopEnd - hopStart));
  const e = k * k * (3 - 2 * k);
  return {
    x: prev.x + (here.x - prev.x) * e,
    z: prev.z + (here.z - prev.z) * e,
    facing: faceTo(here, keepers[i]!),
    speed: k > 0 && k < 1 ? BALANCE.runSpeed * 0.6 : 0,
  };
}

// ---- Head start (§6.2 step 5): the keepers tug at their hats ----
export function headStartKeeper(t: number, i: number): Call<KeeperClip> {
  return call('hatDown', t + i * 0.37, { p: 1 });
}

// ---- GO beat (§6.2 step 6): the hats pop back up ----
/** Hats pop over this share of the beat (the rest is "GO!" with everyone ready). */
export const HAT_POP_S = GO_BEAT_S * 0.5;
export function goBeatKeeper(t: number, i: number): Call<KeeperClip> | null {
  if (t >= GO_BEAT_S) return null;
  // A little stagger so the pops read one after another.
  const p = clamp01((t - i * 0.06) / HAT_POP_S);
  return call('hatPop', t, { p });
}

// ---- Catch (§6.9): THWOMP, get up, gloat ----
export type CatcherStage = 'slam' | 'getUp' | 'gloat';
export interface CatcherCall {
  stage: CatcherStage;
  call: Call<KeeperClip>;
  /** 0..1 progress of the step to the gloat spot (0 while down, 1 once standing there). */
  step: number;
}

/** The catcher `s` seconds after the catch; `diveP0` is where the swing stood at the catch. */
export function catcherAt(s: number, diveP0: number): CatcherCall {
  if (s < SLAM_S) {
    const k = clamp01(s / SLAM_S);
    return { stage: 'slam', call: call('dive', s, { p: diveP0 + (1 - diveP0) * k }), step: 0 };
  }
  const after = s - SLAM_S;
  if (after < GETUP_S) {
    // The step to the handle happens in the second half of the get-up (the first is on the ground).
    const k = clamp01((after - GETUP_S * 0.45) / (GETUP_S * 0.55));
    return {
      stage: 'getUp',
      call: call('getUp', after, { p: after / GETUP_S, net: false }),
      step: k * k * (3 - 2 * k),
    };
  }
  return { stage: 'gloat', call: call('gloat', after - GETUP_S), step: 1 };
}

/** The other keepers cheer, a beat apart. */
export function cheerKeeper(s: number, i: number): Call<KeeperClip> {
  return call('cheer', s + i * 0.3);
}

export function caughtMonkey(s: number): Call<MonkeyClip> {
  return call('caught', s);
}

// ---- Time up (§6.10): the dance, nearby keepers slump ----
/** A keeper this close (meters) to the monkey slumps; the rest just stand. */
export const SLUMP_NEAR_M = 14;
export function danceMonkey(s: number): Call<MonkeyClip> {
  return call('dance', s);
}
export function timeUpKeeper(s: number, distToMonkey: number): Call<KeeperClip> {
  return distToMonkey <= SLUMP_NEAR_M ? call('slump', s) : call('huh', s);
}
