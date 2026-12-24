// Follow-camera occlusion (SPEC §12.1 known issues, §12.8; BUILD_PLAN CTM3 acceptance), three.js in
// node with no renderer: a blocker between camera and target pulls the camera in or marks the blocker
// faded; with no blocker the camera returns to the rig distance. CTMR4: the terrain clamp on a ramp
// and along a ledge, and occlusion on the block-out's per-block meshes.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIXTURE_MAP } from '../../../content/maps';
import { heightAt, type HeightSource } from '../../sim/geom';
import { CHASE_TURN, wrapAngle } from '../../input/steering';
import { buildBlockout } from '../blockout';
import {
  BlockerIndex,
  CAMERA_CLEARANCE_M,
  DEFAULT_OCCLUSION_MODE,
  FollowCam,
  LAG_FOLLOW,
  Occlusion,
  PHONE_RIG,
  TV_RIG,
  type OcclusionMode,
} from '../cameras';

const DT = 1 / 60;

/** A wall across the z axis at `z`, `w` wide, `h` tall (centred on x = 0). */
function wall(z: number, h = 6, w = 8): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), new THREE.MeshLambertMaterial());
  m.position.set(0, h / 2, z);
  m.updateMatrixWorld(true);
  return m;
}

/** The character at the origin, its follow camera straight behind it along −z. */
const pivot = new THREE.Vector3(0, 1, 0);
const desired = new THREE.Vector3(0, 6, -7);
const rigDist = desired.distanceTo(pivot);

function run(occ: Occlusion, frames: number): THREE.Vector3 {
  const out = new THREE.Vector3();
  for (let i = 0; i < frames; i++) occ.solve(pivot, desired, DT, out);
  return out;
}

const make = (blockers: THREE.Object3D[], mode: OcclusionMode, minDist = 2) =>
  new Occlusion(new BlockerIndex(blockers), { mode, minDist });

describe('BlockerIndex', () => {
  it('finds the nearest blocker along a ray, and nothing past `far`', () => {
    const near = wall(-3);
    const far = wall(-5);
    const index = new BlockerIndex([far, near]);
    const dir = new THREE.Vector3(0, 0, -1);
    const hit = index.raycast(new THREE.Vector3(0, 1, 0), dir, 10);
    expect(hit?.object).toBe(near);
    expect(hit?.distance).toBeCloseTo(2.8, 5);
    expect(index.raycast(new THREE.Vector3(0, 1, 0), dir, 2)).toBeNull();
  });

  it('leaves the ground out', () => {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2));
    const index = new BlockerIndex([ground]);
    expect(index.triangleCount).toBe(0);
    expect(index.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), 5)).toBeNull();
  });
});

describe('Occlusion', () => {
  it('pulls the camera in front of a blocker between it and the target', () => {
    const w = wall(-4);
    const occ = make([w], 'pull');
    const cam = run(occ, 60);
    const d = cam.distanceTo(pivot);
    expect(d).toBeLessThan(rigDist - 1);
    expect(d).toBeGreaterThanOrEqual(2);
    // The camera is now on the character's side of the wall (z > −3.8).
    expect(cam.z).toBeGreaterThan(-3.8);
    expect(occ.faded.size).toBe(0);
  });

  it('never pulls closer than the minimum distance; `both` fades the blocker there', () => {
    const w = wall(-0.8);
    const pull = make([w], 'pull', 2);
    expect(run(pull, 60).distanceTo(pivot)).toBeCloseTo(2, 3);
    expect(pull.fadeOf(w)).toBe(0);

    const both = make([w], 'both', 2);
    expect(run(both, 60).distanceTo(pivot)).toBeCloseTo(2, 3);
    expect(both.fadeOf(w)).toBeGreaterThan(0.9);
  });

  it('`both` pulls in without fading when the pull-in clears the view', () => {
    const w = wall(-4);
    const both = make([w], 'both');
    run(both, 60);
    expect(both.distance).toBeLessThan(rigDist - 1);
    expect(both.fadeOf(w)).toBe(0);
  });

  it('`fade` keeps the rig distance and fades the blocker', () => {
    const w = wall(-4);
    const occ = make([w], 'fade');
    expect(run(occ, 60).distanceTo(pivot)).toBeCloseTo(rigDist, 3);
    expect(occ.fadeOf(w)).toBeGreaterThan(0.9);
    // The faded mesh got its own material instance (the shared one is left alone).
    expect(w.userData['ctmFade']).toBeDefined();
  });

  it('`off` ignores blockers', () => {
    const occ = make([wall(-4)], 'off');
    expect(run(occ, 30).distanceTo(pivot)).toBeCloseTo(rigDist, 5);
  });

  it('returns smoothly to the rig distance once the blocker is gone', () => {
    const w = wall(-4);
    const occ = make([w], 'both');
    run(occ, 60);
    const pulled = occ.distance;
    w.position.y = -50;
    w.updateMatrixWorld(true);
    occ.index.rebuild();
    const out = new THREE.Vector3();
    occ.solve(pivot, desired, DT, out);
    // Out slowly: one frame moves only a little.
    expect(occ.distance - pulled).toBeLessThan(0.5);
    expect(occ.distance).toBeGreaterThan(pulled);
    run(occ, 300);
    expect(occ.distance).toBeCloseTo(rigDist, 2);
  });

  it('with no blocker the camera sits at the rig distance', () => {
    const occ = make([], 'both');
    expect(run(occ, 5).distanceTo(pivot)).toBeCloseTo(rigDist, 5);
  });

  it('fades out once the blocker no longer blocks', () => {
    const w = wall(-4);
    const occ = make([w], 'fade');
    run(occ, 30);
    w.position.y = -50;
    w.updateMatrixWorld(true);
    occ.index.rebuild();
    run(occ, 120);
    expect(occ.fadeOf(w)).toBe(0);
  });
});

describe('FollowCam, locked behind the character (CTMR4-fix-2)', () => {
  /** Where the rig puts the camera on flat ground, straight behind `facing`. */
  const behind = (rig: typeof TV_RIG, at: THREE.Vector3, facing: number) =>
    new THREE.Vector3(
      at.x - Math.sin(facing) * rig.back,
      at.y + rig.height,
      at.z - Math.cos(facing) * rig.back,
    );
  const make = (rig: typeof TV_RIG, blockers: THREE.Object3D[] = []) => {
    const cam = new FollowCam(rig, false, 100, 0);
    cam.ground = () => 0;
    cam.occlusion = new Occlusion(new BlockerIndex(blockers), {
      mode: DEFAULT_OCCLUSION_MODE,
      minDist: rig.minDist,
    });
    return cam;
  };

  for (const [name, rig] of [
    ['TV', TV_RIG],
    ['phone', PHONE_RIG],
  ] as const) {
    for (const hz of [30, 60, 120]) {
      it(`${name}: exactly behind through a full turn while running, at ${hz} fps`, () => {
        const cam = make(rig);
        const at = new THREE.Vector3(10, 0, 10);
        cam.snapTo(at, 0);
        let facing = 0;
        // The fastest turn steering allows, the whole way round (so also toward the old camera).
        const step = CHASE_TURN.maxRate / hz;
        for (let turned = 0; turned < 2 * Math.PI; turned += step) {
          facing = wrapAngle(facing + step);
          at.x += (Math.sin(facing) * 5.5) / hz;
          at.z += (Math.cos(facing) * 5.5) / hz;
          cam.update(at, facing, 5.5, 1 / hz);
          expect(Math.abs(wrapAngle(cam.yaw - facing))).toBeLessThan(1e-9);
          expect(cam.camera.position.distanceTo(behind(rig, at, facing))).toBeLessThan(1e-6);
        }
      });
    }
  }

  it('turns with a character standing still, and ignores how fast it runs', () => {
    const cam = make(TV_RIG);
    const at = new THREE.Vector3();
    cam.snapTo(at, 0);
    cam.update(at, 0.05, 0, DT);
    expect(cam.yaw).toBeCloseTo(0.05, 9);
  });

  it('keeps its place with a block in between, and fades the block', () => {
    const w = wall(-3);
    const cam = make(TV_RIG, [w]);
    const at = new THREE.Vector3();
    cam.snapTo(at, 0);
    for (let i = 0; i < 60; i++) cam.update(at, 0, 5.5, DT);
    expect(cam.camera.position.distanceTo(behind(TV_RIG, at, 0))).toBeLessThan(1e-6);
    expect(cam.occlusion!.fadeOf(w)).toBeGreaterThan(0.9);
  });

  it('eases out a facing that jumps (a slide), then is exact again', () => {
    const cam = make(TV_RIG);
    const at = new THREE.Vector3();
    cam.snapTo(at, 0);
    let last = 0;
    for (let i = 0; i < 60; i++) {
      cam.update(at, Math.PI / 2, 8, DT);
      const turned = wrapAngle(cam.yaw - last);
      last = cam.yaw;
      // Never whips (≤ 270°/s) and never swings back.
      expect(turned).toBeGreaterThanOrEqual(-1e-9);
      expect(turned).toBeLessThanOrEqual((270 * Math.PI * DT) / 180 + 1e-9);
    }
    expect(cam.yaw).toBe(Math.PI / 2);
  });

  it('snaps straight behind on a new round', () => {
    const cam = make(TV_RIG);
    cam.snapTo(new THREE.Vector3(), 0);
    const at = new THREE.Vector3(20, 0, 5);
    cam.snapTo(at, 2);
    expect(cam.camera.position.distanceTo(behind(TV_RIG, at, 2))).toBeLessThan(1e-6);
  });
});

describe('FollowCam, lagging (debug)', () => {
  it('settles behind a running character and returns to the rig distance', () => {
    const cam = new FollowCam(TV_RIG, false, 100, 0);
    cam.mode = 'lag';
    cam.occlusion = new Occlusion(new BlockerIndex([]), { minDist: TV_RIG.minDist });
    const target = new THREE.Vector3(10, 0, 10);
    cam.snapTo(target, 0);
    // Run east (facing π/2) for 3 s: the camera swings round behind.
    for (let i = 0; i < 180; i++) cam.update(target, Math.PI / 2, 5, DT);
    expect(cam.yaw).toBeCloseTo(Math.PI / 2, 1);
    const expected = Math.hypot(TV_RIG.back, TV_RIG.height - 1);
    expect(cam.camera.position.distanceTo(cam.pivotPoint())).toBeCloseTo(expected, 1);
  });

  it('caps the swing speed and backs up instead of spinning when run at', () => {
    const cam = new FollowCam(TV_RIG, false, 100, 0);
    cam.mode = 'lag';
    const target = new THREE.Vector3();
    cam.snapTo(target, 0);
    cam.update(target, Math.PI / 2, 5, 0.5);
    expect(Math.abs(cam.yaw)).toBeLessThanOrEqual(LAG_FOLLOW.tv.maxYawRate * 0.5 + 1e-9);
    const cam2 = new FollowCam(TV_RIG, false, 100, 0);
    cam2.mode = 'lag';
    cam2.snapTo(target, 0);
    for (let i = 0; i < 120; i++) cam2.update(target, Math.PI, 5, DT);
    expect(cam2.yaw).toBe(0);
  });

  it('`both`: a camera pulled in by a wall behind the character', () => {
    const cam = new FollowCam(TV_RIG, false, 100, 0);
    cam.occlusion = new Occlusion(new BlockerIndex([wall(-3)]), {
      mode: 'both',
      minDist: TV_RIG.minDist,
    });
    const target = new THREE.Vector3();
    cam.snapTo(target, 0);
    for (let i = 0; i < 30; i++) cam.update(target, 0, 0, DT);
    expect(cam.camera.position.z).toBeGreaterThan(-2.8);
  });
});

// ---- CTMR4: terrain-aware cameras on the block-out (SPEC §5 heights, §6.5 ramps and ledges) ----

/** Low ground at 0; a ramp up +z from z = 0 to z = 20 (0 → 4 m); a 4 m ledge at z = 20 beyond it. */
const HILL: HeightSource = {
  heightField: {
    base: 0,
    regions: [
      {
        outline: [
          { x: -50, z: 20 },
          { x: 50, z: 20 },
          { x: 50, z: 60 },
          { x: -50, z: 60 },
        ],
        h: 4,
      },
    ],
  },
  ramps: [
    {
      region: [
        { x: -5, z: 0 },
        { x: 5, z: 0 },
        { x: 5, z: 20 },
        { x: -5, z: 20 },
      ],
      from: { at: { x: 0, z: 0 }, h: 0 },
      to: { at: { x: 0, z: 20 }, h: 4 },
    },
  ],
};
const hillGround = (x: number, z: number) => heightAt(HILL, x, z);

describe('terrain clamp (CTMR4)', () => {
  /** Walks `steps` frames, checking the camera's height over the ground every frame. */
  function walk(
    cam: FollowCam,
    path: (i: number) => { x: number; z: number },
    facing: number,
    steps: number,
  ): number {
    let worst = Infinity;
    const target = new THREE.Vector3();
    for (let i = 0; i < steps; i++) {
      const p = path(i);
      target.set(p.x, hillGround(p.x, p.z), p.z);
      if (i === 0) cam.snapTo(target, facing);
      else cam.update(target, facing, 5, DT);
      const c = cam.camera.position;
      worst = Math.min(worst, c.y - hillGround(c.x, c.z));
    }
    return worst;
  }

  for (const [name, rig] of [
    ['TV', TV_RIG],
    ['phone', PHONE_RIG],
  ] as const) {
    it(`${name}: down the ramp and along the foot of a ledge, never below heightAt + clearance`, () => {
      const cam = new FollowCam(rig, false, 100, Math.PI);
      cam.ground = hillGround;
      cam.occlusion = new Occlusion(new BlockerIndex([], hillGround), { minDist: rig.minDist });
      // Down the ramp facing −z: the camera is behind, uphill.
      const ramp = walk(cam, (i) => ({ x: 0, z: 19 - i * 0.08 }), Math.PI, 230);
      expect(ramp).toBeGreaterThanOrEqual(CAMERA_CLEARANCE_M - 1e-6);
      // Along the foot of the 4 m ledge (z = 19), facing away from it: the camera is over the top.
      const ledge = walk(cam, (i) => ({ x: 8 + i * 0.08, z: 19 }), Math.PI, 300);
      expect(ledge).toBeGreaterThanOrEqual(CAMERA_CLEARANCE_M - 1e-6);
      // The phone rig sits low enough that the clamp really works here (the TV rig clears 4 m).
      if (rig === PHONE_RIG) expect(cam.clampLift).toBeGreaterThan(0);
    });
  }

  it('without the clamp the same walk would put the phone camera in the hill', () => {
    const cam = new FollowCam(PHONE_RIG, false, 100, Math.PI);
    let worst = Infinity;
    const target = new THREE.Vector3();
    for (let i = 0; i < 200; i++) {
      target.set(8 + i * 0.08, 0, 19);
      if (i === 0) cam.snapTo(target, Math.PI);
      else cam.update(target, Math.PI, 5, DT);
      const c = cam.camera.position;
      worst = Math.min(worst, c.y - hillGround(c.x, c.z));
    }
    expect(worst).toBeLessThan(CAMERA_CLEARANCE_M);
  });

  it('lets go smoothly once the ground falls away', () => {
    const cam = new FollowCam(PHONE_RIG, false, 100, Math.PI);
    cam.ground = hillGround;
    const target = new THREE.Vector3(10, 0, 19);
    cam.snapTo(target, Math.PI);
    for (let i = 0; i < 30; i++) cam.update(target, Math.PI, 0, DT);
    const lifted = cam.clampLift;
    expect(lifted).toBeGreaterThan(0.5);
    // Step away from the ledge: the ground behind is flat now.
    target.set(10, 0, 5);
    cam.snapTo(target, Math.PI);
    cam.ground = () => 0;
    cam.update(target, Math.PI, 0, DT);
    expect(cam.clampLift).toBe(0);
  });
});

describe('occlusion on per-block meshes (CTMR4)', () => {
  const zoo = buildBlockout(FIXTURE_MAP);
  zoo.root.updateMatrixWorld(true);
  const ground = (x: number, z: number) => heightAt(FIXTURE_MAP, x, z);
  const solid = FIXTURE_MAP.blocks.find((b) => b.kind === 'solid')!;
  const court = FIXTURE_MAP.blocks.find((b) => b.kind === 'court')!;
  const C = FIXTURE_MAP.center;
  // The keeper on ring 1 west of the plaza; its camera wants to sit out west, behind the solid block.
  const piv = new THREE.Vector3(C.x - 11, 1, C.z);
  const want = new THREE.Vector3(C.x - 17, 2.5, C.z);

  function solveFor(mode: OcclusionMode, minDist: number): Occlusion {
    const occ = new Occlusion(new BlockerIndex(zoo.blockers, ground), { mode, minDist });
    const out = new THREE.Vector3();
    for (let i = 0; i < 60; i++) occ.solve(piv, want, DT, out);
    return occ;
  }

  it('`fade` fades the block in the way, and only that block', () => {
    const occ = solveFor('fade', 2);
    expect([...occ.faded.keys()]).toEqual([zoo.blocks.get(solid.id)]);
    expect(occ.fadeOf(zoo.blocks.get(court.id)!)).toBe(0);
  });

  it('`pull` brings the camera in front of that block; `both` fades it where the pull stops', () => {
    const pull = solveFor('pull', 1);
    expect(pull.distance).toBeLessThan(want.distanceTo(piv) - 1);
    expect(pull.faded.size).toBe(0);
    const both = solveFor('both', 5.5);
    expect([...both.faded.keys()]).toEqual([zoo.blocks.get(solid.id)]);
  });

  it('the blocker index leaves out what lies on the ground under it (raised court floors)', () => {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2));
    floor.position.set(0, 1.03, 0);
    const kiosk = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 1));
    kiosk.position.set(0, 1.7, 0);
    for (const m of [floor, kiosk]) m.updateMatrixWorld(true);
    const flat = new BlockerIndex([floor, kiosk]);
    const raised = new BlockerIndex([floor, kiosk], () => 1);
    // The kiosk's sides and top stay (its bottom face is on the floor too); the floor goes.
    expect(raised.triangleCount).toBe(10);
    expect(flat.triangleCount).toBe(14);
  });
});
