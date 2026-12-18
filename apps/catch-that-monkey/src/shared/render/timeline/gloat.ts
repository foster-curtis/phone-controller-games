// Where the catcher gloats (SPEC §6.9, decision #64): one foot on the net's handle, on the same
// height as the net and never across a ledge. The handle lies from the net's rim toward the catcher;
// if that spot is on another level or behind a ledge the handle swings round to the nearest side
// that works, so the catcher never steps across one. Plain TS, shared by the TV and the phone.
import type { Vec2 } from '../../sim/geom';
import { heightAt } from '../../sim/geom';
import { ledgeBetween } from '../../sim/ledges';
import type { ZooMap } from '../../sim/map';

/** The catch net's rim radius (m). Equals `CATCH_R` in characters.ts (a test keeps them equal). */
export const CATCH_NET_R = 0.52;
/** Foot on the handle: rim + this along the handle, plus the catcher's foot offset (0.32 m). */
export const GLOAT_ALONG_M = CATCH_NET_R + 0.5 + 0.32;
/** The left foot sits this far left of the catcher's root (so the root shifts right of the handle). */
export const FOOT_SIDE_M = 0.105;
/** Heights within this (m) count as one level. */
export const SAME_LEVEL_M = 0.3;

export interface GloatSpot {
  /** Where the catcher's root stands. */
  x: number;
  z: number;
  /** The catcher faces the net. */
  yaw: number;
  /** Unit handle direction (xz) from the net's centre, after any swing round. */
  dir: Vec2;
}

function spotAt(net: Vec2, dir: Vec2): GloatSpot {
  const yaw = Math.atan2(-dir.x, -dir.z);
  return {
    x: net.x + dir.x * GLOAT_ALONG_M - Math.cos(yaw) * FOOT_SIDE_M,
    z: net.z + dir.z * GLOAT_ALONG_M + Math.sin(yaw) * FOOT_SIDE_M,
    yaw,
    dir,
  };
}

/** Whether the net → spot walk stays on the net's level and crosses no ledge. */
export function gloatReachable(map: ZooMap, net: Vec2, spot: Vec2): boolean {
  if (ledgeBetween(map, net, spot)) return false;
  const h = heightAt(map, net.x, net.z);
  for (const f of [0.5, 1]) {
    const x = net.x + (spot.x - net.x) * f;
    const z = net.z + (spot.z - net.z) * f;
    if (Math.abs(heightAt(map, x, z) - h) > SAME_LEVEL_M) return false;
  }
  return true;
}

/**
 * The gloat spot for a net at `net` with the catcher at `catcher`: on the handle toward the
 * catcher; else the nearest direction (fanning out ±30° steps) that stays on the level.
 * Falls back to the catcher's own direction when every side is blocked.
 */
export function gloatSpotOnLevel(map: ZooMap, net: Vec2, catcher: Vec2): GloatSpot {
  const dx = catcher.x - net.x;
  const dz = catcher.z - net.z;
  const l = Math.hypot(dx, dz);
  const base = l < 1e-6 ? 0 : Math.atan2(dx, dz);
  const dirOfAngle = (a: number): Vec2 => ({ x: Math.sin(a), z: Math.cos(a) });
  const first = spotAt(net, dirOfAngle(base));
  if (gloatReachable(map, net, first)) return first;
  for (let k = 1; k <= 6; k++) {
    for (const sgn of [1, -1]) {
      const s = spotAt(net, dirOfAngle(base + (sgn * k * Math.PI) / 6));
      if (gloatReachable(map, net, s)) return s;
    }
  }
  return first;
}
