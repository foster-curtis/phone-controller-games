// The shared ending and intro shots (SPEC §6.2, §6.9, §6.10, §12.5): one deterministic picker both the
// TV and the monkey's phone run on the same state, so the two show the same angle (the shot is
// derived, not sent; BUILD_PLAN §8). Terrain and blocks are the only blockers (the keepers move
// differently on each screen), and the top-down shot is the fallback when every angle is blocked.
import * as THREE from 'three';
import { pickShot, type Shot } from '../cameras';
import { heightAt } from '../../sim/geom';
import type { ZooMap } from '../../sim/map';
import type { SimState } from '../../sim/sim';
import { gloatSpotOnLevel, type GloatSpot } from './gloat';

export interface EndingShot {
  shot: Shot;
  /** The gloat spot (catch only). */
  gloat: GloatSpot | null;
}

/** The catch cam (`outcome` caught) or the dance shot (time up) for a state with an ending. */
export function endingShot(
  map: ZooMap,
  state: Pick<SimState, 'phase' | 'monkey' | 'keepers' | 'caughtBy' | 'netPos'>,
  blockers: readonly THREE.Object3D[],
): EndingShot {
  const hits = [...blockers];
  const m = state.monkey.pos;
  const catcher = state.keepers[state.caughtBy];
  if (state.phase === 'caught' && catcher && state.netPos) {
    const net = state.netPos;
    const gloat = gloatSpotOnLevel(map, net, catcher.pos);
    const y = heightAt(map, net.x, net.z);
    const monkey = new THREE.Vector3(net.x, y, net.z);
    const also = new THREE.Vector3(gloat.x, y, gloat.z);
    // Side-on to the line between the net and the catcher (pickShot's first offset is ±90°).
    const yaw = Math.atan2(gloat.x - net.x, gloat.z - net.z);
    return { shot: pickShot(monkey, yaw, hits, also), gloat };
  }
  const monkey = new THREE.Vector3(m.x, heightAt(map, m.x, m.z), m.z);
  return { shot: pickShot(monkey, state.monkey.facing, hits, null), gloat: null };
}

/**
 * The intro's establishing shot (§6.2 step 4): the plaza from above, side-on to the monkey's dash,
 * wide enough for every keeper on the spawn ring.
 */
export function introShot(map: ZooMap): Shot {
  const c = map.def.plaza.center;
  const y = heightAt(map, c.x, c.z);
  const sp = map.spawns.monkey;
  const side = Math.atan2(sp.x - c.x, sp.z - c.z) + Math.PI / 2;
  const ring = map.spawns.keepers.reduce(
    (r, k) => Math.max(r, Math.hypot(k.x - c.x, k.z - c.z)),
    5,
  );
  const dist = ring * 2.1 + 3;
  return {
    position: new THREE.Vector3(
      c.x + Math.sin(side) * dist,
      y + ring * 1.5 + 3,
      c.z + Math.cos(side) * dist,
    ),
    target: new THREE.Vector3(c.x, y + 0.8, c.z),
    label: 'intro',
  };
}
