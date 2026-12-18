// The scripted moments (BUILD_PLAN CTM12; SPEC §6.2, §6.9, §6.10): the timeline's durations come from
// balance.ts, the clip order, the gloat spot (handle side, same height, never across a ledge) and
// the shared shot picker (an unblocked angle when one exists, top-down when all are blocked).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { createSim } from '../../sim/sim';
import { FIXTURE_ZOO } from '../../sim/zoo';
import { heightAt } from '../../sim/geom';
import { CATCH_GETUP_S, CATCH_R } from '../characters';
import {
  CATCH_CAM_S,
  CATCH_NET_R,
  catcherAt,
  DANCE_S,
  endingShot,
  gloatReachable,
  gloatSpotOnLevel,
  goBeatKeeper,
  GETUP_S,
  GLOAT_S,
  GO_BEAT_S,
  headStartKeeper,
  introAt,
  introMonkeyPlace,
  introShot,
  INTRO_S,
  SLAM_S,
  shoveAt,
  timeUpKeeper,
  SLUMP_NEAR_M,
} from '../timeline';

const C = FIXTURE_ZOO.def.plaza.center;

describe('timeline durations (balance.ts)', () => {
  it('equal the balance sheet', () => {
    expect(INTRO_S).toBe(BALANCE.escapeIntroS);
    expect(GO_BEAT_S).toBe(BALANCE.goBeatS);
    expect(CATCH_CAM_S).toBe(BALANCE.catchCamS);
    expect(GETUP_S).toBe(BALANCE.catchGetUpS);
    expect(DANCE_S).toBe(BALANCE.victoryDanceS);
    // The catch cam is the slam, the get-up and the gloat, end to end.
    expect(SLAM_S + GETUP_S + GLOAT_S).toBeCloseTo(CATCH_CAM_S, 9);
  });

  it('keeps the art rig constants the presentation copies', () => {
    expect(CATCH_NET_R).toBe(CATCH_R);
    expect(GETUP_S).toBe(CATCH_GETUP_S);
  });
});

describe('intro (§6.2 step 4)', () => {
  it('swipes the keys, shoves each hat in turn (a pop per hat), then runs', () => {
    expect(introAt(0.1, 3).monkey.clip).toBe('keySwipe');
    expect(introAt(0.1, 3).keepers.every((k) => k.clip === 'huh')).toBe(true);
    const at = [0, 1, 2].map((i) => shoveAt(i, 3));
    expect(at[0]).toBeLessThan(at[1]!);
    expect(at[1]).toBeLessThan(at[2]!);
    let last = 0;
    for (let t = 0; t <= INTRO_S; t += 0.05) {
      const p = introAt(t, 3);
      expect(p.hatsDown).toBeGreaterThanOrEqual(last);
      last = p.hatsDown;
    }
    expect(introAt(INTRO_S - 0.01, 3).hatsDown).toBe(3);
    expect(introAt(INTRO_S - 0.01, 3).keepers.every((k) => k.clip === 'hatDown')).toBe(true);
    expect(introAt(at[1]! + 0.01, 3).monkey.clip).toBe('hatShove');
    expect(introAt(INTRO_S - 0.01, 3).monkey.clip).toBe('run');
  });

  it('puts the monkey beside the keepers and ends on its spawn', () => {
    const ks = FIXTURE_ZOO.spawns.keepers;
    const sp = FIXTURE_ZOO.spawns.monkey;
    const end = introMonkeyPlace(INTRO_S, ks, sp, C);
    expect(end.x).toBeCloseTo(sp.x, 6);
    expect(end.z).toBeCloseTo(sp.z, 6);
    const start = introMonkeyPlace(0, ks, sp, C);
    expect(Math.hypot(start.x - ks[0]!.x, start.z - ks[0]!.z)).toBeLessThan(1.5);
  });
});

describe('head start and GO (§6.2 steps 5, 6)', () => {
  it('tugs hats, then pops them for the GO beat only', () => {
    expect(headStartKeeper(1, 0).clip).toBe('hatDown');
    expect(goBeatKeeper(0.1, 0)?.clip).toBe('hatPop');
    expect(goBeatKeeper(GO_BEAT_S + 0.01, 0)).toBeNull();
    expect(goBeatKeeper(GO_BEAT_S * 0.9, 0)?.params.p).toBe(1);
  });
});

describe('catch (§6.9)', () => {
  it('finishes the swing, gets up, then gloats', () => {
    expect(catcherAt(0.1, 0.5).stage).toBe('slam');
    expect(catcherAt(SLAM_S + 0.1, 0.5).call.clip).toBe('getUp');
    expect(catcherAt(SLAM_S + 0.1, 0.5).call.params.net).toBe(false);
    expect(catcherAt(SLAM_S + GETUP_S + 0.1, 0.5).call.clip).toBe('gloat');
    expect(catcherAt(SLAM_S + GETUP_S + 0.1, 0.5).step).toBe(1);
    expect(catcherAt(SLAM_S, 0.5).step).toBe(0);
  });
});

describe('time up (§6.10)', () => {
  it('slumps the keepers near the monkey and leaves the far ones standing', () => {
    expect(timeUpKeeper(1, SLUMP_NEAR_M - 1).clip).toBe('slump');
    expect(timeUpKeeper(1, SLUMP_NEAR_M + 1).clip).not.toBe('slump');
  });
});

describe('gloat spot', () => {
  const net = { x: C.x, z: C.z + 5 };
  it('sits on the handle side, on the net level', () => {
    const catcher = { x: net.x + 3, z: net.z };
    const g = gloatSpotOnLevel(FIXTURE_ZOO, net, catcher);
    expect(g.dir.x).toBeCloseTo(1, 6);
    expect(g.x).toBeGreaterThan(net.x + 1);
    expect(heightAt(FIXTURE_ZOO, g.x, g.z)).toBe(heightAt(FIXTURE_ZOO, net.x, net.z));
  });

  it('never steps across a ledge: swings the handle round to the low side', () => {
    // The ledge ring is at 21 m: a net just inside it, the catcher on the raised side beyond.
    const low = { x: C.x - 20.4, z: C.z };
    const high = { x: C.x - 22.5, z: C.z };
    expect(heightAt(FIXTURE_ZOO, high.x, high.z)).toBeGreaterThan(
      heightAt(FIXTURE_ZOO, low.x, low.z),
    );
    const g = gloatSpotOnLevel(FIXTURE_ZOO, low, high);
    expect(gloatReachable(FIXTURE_ZOO, low, g)).toBe(true);
    expect(heightAt(FIXTURE_ZOO, g.x, g.z)).toBe(heightAt(FIXTURE_ZOO, low.x, low.z));
  });
});

describe('shot picker', () => {
  const wallAt = (x: number, z: number, w = 2, d = 2): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), new THREE.MeshBasicMaterial());
    m.position.set(x, 4, z);
    m.updateMatrixWorld(true);
    return m;
  };
  const caught = () => {
    const sim = createSim(FIXTURE_ZOO, 2);
    sim.startChase();
    const s = structuredClone(sim.state);
    s.phase = 'caught';
    s.caughtBy = 0;
    s.netPos = { x: C.x, z: C.z + 6 };
    s.keepers[0]!.pos = { x: C.x + 3, z: C.z + 6 };
    s.monkey.pos = { ...s.netPos };
    return s;
  };

  it('picks an unblocked angle when one exists, the same each time', () => {
    const s = caught();
    const a = endingShot(FIXTURE_ZOO, s, [wallAt(C.x + 40, C.z + 40)]);
    const b = endingShot(FIXTURE_ZOO, s, [wallAt(C.x + 40, C.z + 40)]);
    expect(a.shot.label).not.toBe('top-down fallback');
    expect(a.shot.position.toArray()).toEqual(b.shot.position.toArray());
    expect(a.gloat).not.toBeNull();
  });

  it('falls back to top-down when every angle is blocked', () => {
    const s = caught();
    const g = endingShot(FIXTURE_ZOO, s, []).gloat!;
    const mid = { x: (g.x + s.netPos!.x) / 2, z: (g.z + s.netPos!.z) / 2 };
    const ring: THREE.Object3D[] = [];
    for (let a = 0; a < 48; a++) {
      const t = (a / 48) * Math.PI * 2;
      ring.push(wallAt(mid.x + Math.sin(t) * 3, mid.z + Math.cos(t) * 3, 1.6, 1.6));
    }
    const e = endingShot(FIXTURE_ZOO, s, ring);
    expect(e.shot.label).toBe('top-down fallback');
  });

  it('frames the monkey alone at time up and the plaza at the intro', () => {
    const s = caught();
    s.phase = 'timeup';
    const e = endingShot(FIXTURE_ZOO, s, []);
    expect(e.gloat).toBeNull();
    const i = introShot(FIXTURE_ZOO);
    expect(i.target.y).toBeGreaterThan(heightAt(FIXTURE_ZOO, C.x, C.z));
    expect(i.position.y).toBeGreaterThan(i.target.y);
  });
});
