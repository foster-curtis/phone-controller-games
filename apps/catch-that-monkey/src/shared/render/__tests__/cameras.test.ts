// Follow-camera occlusion (SPEC §12.1 known issues, §12.8; BUILD_PLAN CTM3 acceptance), three.js in
// node with no renderer: a blocker between camera and target pulls the camera in or marks the blocker
// faded; with no blocker the camera returns to the rig distance.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockerIndex, FollowCam, Occlusion, TV_RIG, type OcclusionMode } from '../cameras';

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

describe('FollowCam', () => {
  it('settles behind a running character and returns to the rig distance', () => {
    const cam = new FollowCam(TV_RIG, false, 100, 0);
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
    const target = new THREE.Vector3();
    cam.snapTo(target, 0);
    cam.update(target, Math.PI / 2, 5, 0.5);
    expect(Math.abs(cam.yaw)).toBeLessThanOrEqual(TV_RIG.maxYawRate * 0.5 + 1e-9);
    const cam2 = new FollowCam(TV_RIG, false, 100, 0);
    cam2.snapTo(target, 0);
    for (let i = 0; i < 120; i++) cam2.update(target, Math.PI, 5, DT);
    expect(cam2.yaw).toBe(0);
  });

  it('a camera pulled in by a wall behind the character', () => {
    const cam = new FollowCam(TV_RIG, false, 100, 0);
    cam.occlusion = new Occlusion(new BlockerIndex([wall(-3)]), { minDist: TV_RIG.minDist });
    const target = new THREE.Vector3();
    cam.snapTo(target, 0);
    for (let i = 0; i < 30; i++) cam.update(target, 0, 0, DT);
    expect(cam.camera.position.z).toBeGreaterThan(-2.8);
  });
});
