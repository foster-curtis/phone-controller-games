// The 3D world both pages render: the zoo, the characters and the lights, posed each frame from
// two sim snapshots and the loop's alpha (rendering only reads snapshots, SPEC §5). Characters stand
// on the map's ground (`heightAt` + the pose's lift, CTMR4); a body on a slide rides its lane.
import { lerp, lerpAngle } from '@pcg/game-kit';
import * as THREE from 'three';
import { BALANCE, ticks } from '../../content/balance';
import type { Slide } from '../../content/maps/types';
import { heightAt } from '../sim/geom';
import type { ZooMap } from '../sim/map';
import { slidePosAt } from '../sim/slides';
import type { Move } from '../sim/types';
import type { SimState } from '../sim/sim';
import {
  CATCH_GETUP_S,
  CATCH_R,
  CatchNet,
  gloatSpot,
  KeeperRig,
  MonkeyRig,
  seg,
  smooth,
  type KeeperPose,
  type MonkeyPose,
} from './characters';
import { createZooModel, type ZooModel } from './boundary';
import { FEATURE_SIZES } from './blockout/features';
import { PALETTE, PLAYER_COLORS, blobShadow } from './kit';

export interface WorldOptions {
  shadows: boolean;
  far: number;
  /** Seed for the keepers' looks where no lobby picked them (dev pages); default 0. */
  seed?: number;
  /**
   * The round's keepers in sim order: player color (CSS hex) and look from the lobby (CTM10,
   * additive). Default: brand color order and a look rolled from `seed`.
   */
  keepers?: readonly { color: string; look: 'man' | 'woman' }[];
}

export interface ActorView {
  pos: THREE.Vector3;
  facing: number;
  speed: number;
}

const DIVE_TICKS = ticks(BALANCE.diveS);
/** After a catch the split screen holds this long while the net slams down, then the catch cam. */
export const SLAM_S = 0.3;

export class World {
  readonly scene = new THREE.Scene();
  readonly zoo: ZooModel;
  readonly monkey = new MonkeyRig();
  readonly keepers: KeeperRig[];
  readonly catchNet = new CatchNet();
  readonly sun: THREE.DirectionalLight;
  /** Interpolated views this frame (cameras and HUD read them). */
  readonly monkeyView: ActorView = { pos: new THREE.Vector3(), facing: 0, speed: 0 };
  readonly keeperViews: ActorView[];
  private readonly strides: number[];
  private monkeyStride = 0;
  private lastTime = -1;
  private readonly blobs: THREE.Mesh[] = [];
  private readonly tmp = new THREE.Vector3();
  /** Ending shot: the monkey turns to face the camera so its face reads. */
  endFacing: number | null = null;
  private readonly tmp2 = new THREE.Vector3();
  private readonly catcherLie = new THREE.Vector3();
  private readonly gloatAt = new THREE.Vector3();
  private readonly slides: ReadonlyMap<string, Slide>;
  private readonly onLane = { x: 0, z: 0, y: 0 };
  /** Ground height at a map point (`heightAt`): cameras clamp to it, characters stand on it. */
  readonly ground: (x: number, z: number) => number;

  constructor(
    readonly map: ZooMap,
    keeperCount: number,
    opts: WorldOptions,
  ) {
    this.ground = (x, z) => heightAt(map, x, z);
    this.slides = new Map(map.slides.map((sl) => [sl.id, sl]));
    const s = this.scene;
    s.background = new THREE.Color(PALETTE.sky);
    s.fog = new THREE.Fog(PALETTE.sky, opts.far * 0.55, opts.far);
    s.add(new THREE.HemisphereLight(0xe8f4ff, 0x9a8a5a, 1.9));
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    const cx = map.width / 2;
    const cz = map.depth / 2;
    this.sun.position.set(cx - 22, 40, cz + 18);
    this.sun.target.position.set(cx, 0, cz);
    s.add(this.sun, this.sun.target);
    // Blocks sit on per-view layers (blockout/cull.ts); the one shadow map serves every view.
    this.sun.shadow.camera.layers.enableAll();
    if (opts.shadows) {
      this.sun.castShadow = true;
      const c = this.sun.shadow.camera;
      const half = Math.max(map.width, map.depth) / 2 + 4;
      c.left = -half;
      c.right = half;
      c.top = half;
      c.bottom = -half;
      c.near = 5;
      c.far = 100;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0008;
      this.sun.shadow.normalBias = 0.03;
    }

    this.zoo = createZooModel(map.def);
    s.add(this.zoo.root);

    this.keepers = Array.from(
      { length: keeperCount },
      // Keeper look (SPEC §6.0): the player picks in the lobby, random by default. The spike has
      // no lobby, so it rolls one per keeper from the seed.
      (_, i) =>
        new KeeperRig(
          opts.keepers?.[i]?.color ?? PLAYER_COLORS[i % PLAYER_COLORS.length]!,
          opts.keepers?.[i]?.look ??
            ((((opts.seed ?? 0) * 2654435761 + i * 40503) >>> 7) % 2 ? 'woman' : 'man'),
        ),
    );
    this.keeperViews = this.keepers.map(() => ({ pos: new THREE.Vector3(), facing: 0, speed: 0 }));
    this.strides = this.keepers.map(() => 0);
    s.add(this.monkey.root, this.catchNet.root, ...this.keepers.map((k) => k.root));
    if (!opts.shadows) {
      // Cheap grounding on the phone: a soft disc under each character.
      for (let i = 0; i <= keeperCount; i++) {
        const b = blobShadow(i === 0 ? BALANCE.monkeyRadius : BALANCE.keeperRadius);
        this.blobs.push(b);
        s.add(b);
      }
    }
  }

  /** Blockers for the catch cam: the static zoo and every keeper. */
  blockers(): THREE.Object3D[] {
    return [...this.zoo.blockers, ...this.keepers.map((k) => k.root)];
  }

  update(prev: SimState, cur: SimState, alpha: number, time: number): void {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, time - this.lastTime);
    this.lastTime = time;
    const tick = cur.tick - 1 + alpha;
    const since = (endTick: number) => Math.max(0, (tick - endTick) / BALANCE.tickHz);

    // Monkey.
    const m0 = prev.monkey;
    const m1 = cur.monkey;
    const mv = this.monkeyView;
    mv.facing = lerpAngle(m0.facing, m1.facing, alpha);
    mv.speed = Math.hypot(m1.vel.x, m1.vel.z);
    let pose: MonkeyPose;
    let px = lerp(m0.pos.x, m1.pos.x, alpha);
    let pz = lerp(m0.pos.z, m1.pos.z, alpha);
    const move = m1.move;
    if (cur.phase === 'caught') pose = { kind: 'caught', t: since(cur.endTick) };
    else if (cur.phase === 'timeup') pose = { kind: 'dance', t: since(cur.endTick) };
    else if (move) {
      // A slide (CTMR2 commits it; the art pass adds the clip): standing, carried along the lane.
      const lane = this.alongSlide(move, tick);
      px = lane.x;
      pz = lane.z;
      pose = { kind: 'idle' };
      mv.facing = Math.atan2(move.to.x - move.from.x, move.to.z - move.from.z);
      mv.speed = 0;
    } else if (mv.speed > 0.4) {
      this.monkeyStride += mv.speed * dt * 2.3;
      pose = { kind: 'run', speed: mv.speed, stride: this.monkeyStride };
    } else pose = { kind: 'idle' };
    if (cur.phase !== 'chase' && this.endFacing !== null) mv.facing = this.endFacing;
    this.monkey.root.rotation.y = mv.facing;
    const mGround = move && cur.phase === 'chase' ? this.onLane.y : this.ground(px, pz);
    this.monkey.root.position.set(px, mGround, pz);
    const lift = this.monkey.pose(pose, time);
    this.monkey.root.position.y = mGround + lift;
    mv.pos.set(px, mGround + lift, pz);
    this.zoo.update(time);

    // Keepers.
    cur.keepers.forEach((k1, i) => {
      const k0 = prev.keepers[i] ?? k1;
      const rig = this.keepers[i]!;
      const view = this.keeperViews[i]!;
      view.facing = lerpAngle(k0.facing, k1.facing, alpha);
      view.speed = Math.hypot(k1.vel.x, k1.vel.z);
      if (k1.slide && cur.phase === 'chase') {
        const lane = this.alongSlide(k1.slide, tick);
        view.pos.set(lane.x, lane.y, lane.z);
        view.facing = Math.atan2(k1.slide.to.x - k1.slide.from.x, k1.slide.to.z - k1.slide.from.z);
      } else {
        const x = lerp(k0.pos.x, k1.pos.x, alpha);
        const z = lerp(k0.pos.z, k1.pos.z, alpha);
        view.pos.set(x, this.ground(x, z), z);
      }
      let kp: KeeperPose;
      if (cur.phase === 'caught' && i === cur.caughtBy && since(cur.endTick) < SLAM_S) {
        // Finish the swing: the net comes down over the monkey (THWOMP).
        const p0 = (cur.endTick - k1.modeStart) / DIVE_TICKS;
        kp = { kind: 'dive', p: p0 + (1 - p0) * (since(cur.endTick) / SLAM_S) };
      } else if (cur.phase === 'caught' && i === cur.caughtBy) {
        // After the THWOMP the catcher lets go, gets up, and gloats (§6.9).
        const after = since(cur.endTick) - SLAM_S;
        kp =
          after < CATCH_GETUP_S
            ? { kind: 'getUp', p: after / CATCH_GETUP_S, net: false }
            : { kind: 'gloat', t: after - CATCH_GETUP_S };
      } else if (cur.phase === 'caught') kp = { kind: 'cheer', t: since(cur.endTick) + i * 0.3 };
      else if (cur.phase === 'timeup') kp = { kind: 'slump', t: since(cur.endTick) };
      else if (k1.mode === 'dive')
        kp = { kind: 'dive', p: Math.min(1, (tick - k1.modeStart) / DIVE_TICKS) };
      else if (k1.mode === 'down') {
        // A miss: straight into getting up, over the whole recovery (no lying still).
        kp = {
          kind: 'getUp',
          p: seg(tick, k1.modeStart, k1.modeEnd),
        };
      } else if (view.speed > 0.4) {
        this.strides[i]! += view.speed * dt * 2.0;
        kp = { kind: 'run', speed: view.speed, stride: this.strides[i]! };
      } else kp = { kind: 'idle' };
      rig.root.rotation.y = view.facing;
      rig.root.position.copy(view.pos);
      rig.root.position.y = view.pos.y + rig.pose(kp, time + i);
      if (cur.phase === 'caught' && i === cur.caughtBy && cur.netPos) {
        const dx = view.pos.x - cur.netPos.x;
        const dz = view.pos.z - cur.netPos.z;
        const len = Math.hypot(dx, dz) || 1;
        const dir = this.tmp2.set(dx / len, 0, dz / len);
        const s = since(cur.endTick);
        if (s < SLAM_S) {
          // The catcher slides back as the net comes down, so the big net (it covers the whole
          // monkey) lands just past the hands instead of over the catcher's head.
          const hands = rig.handsWorld(this.tmp);
          const reach = Math.hypot(hands.x - cur.netPos.x, hands.z - cur.netPos.z);
          const short = Math.max(0, CATCH_R + 0.3 - reach);
          const k = smooth(Math.min(1, s / SLAM_S));
          rig.root.position.x += dir.x * short * k;
          rig.root.position.z += dir.z * short * k;
          this.catcherLie.copy(rig.root.position);
        } else {
          // Get up and step over to the handle, turning to face the net; then gloat there.
          if (this.catcherLie.lengthSq() === 0) this.catcherLie.copy(view.pos);
          const net = this.tmp.set(cur.netPos.x, 0, cur.netPos.z);
          const yaw = gloatSpot(net, dir, this.gloatAt);
          const k = smooth(seg(s - SLAM_S, CATCH_GETUP_S * 0.45, CATCH_GETUP_S));
          rig.root.position.x = lerp(this.catcherLie.x, this.gloatAt.x, k);
          rig.root.position.z = lerp(this.catcherLie.z, this.gloatAt.z, k);
          rig.root.rotation.y = lerpAngle(view.facing, yaw, k);
          rig.root.position.y =
            this.ground(rig.root.position.x, rig.root.position.z) + rig.pose(kp, time + i);
        }
      }
    });
    if (cur.phase === 'chase') this.catcherLie.set(0, 0, 0);

    // The net over a caught monkey.
    if (cur.phase === 'caught' && cur.netPos && since(cur.endTick) >= SLAM_S) {
      const catcher = this.keepers[cur.caughtBy];
      const k = cur.keepers[cur.caughtBy];
      if (catcher && k) {
        this.catchNet.update(
          new THREE.Vector3(cur.netPos.x, 0, cur.netPos.z),
          since(cur.endTick) - SLAM_S + 0.12,
          this.tmp.set(k.pos.x, 0, k.pos.z),
        );
        // The art's net drops to y = 0: stand it on the ground there.
        this.catchNet.root.position.y += this.ground(cur.netPos.x, cur.netPos.z);
      }
    } else this.catchNet.hide();

    // Blob shadows (phone).
    if (this.blobs.length) {
      this.blobs[0]!.position.set(mv.pos.x, mGround + 0.03, mv.pos.z);
      this.blobs[0]!.scale.setScalar(1 / (1 + lift * 0.4));
      this.keeperViews.forEach((v, i) =>
        this.blobs[i + 1]?.position.set(v.pos.x, v.pos.y + 0.03, v.pos.z),
      );
    }
  }

  /**
   * A body on a committed slide: where the sim puts it (`slidePosAt`, fractional ticks), at the
   * lane's height by the move's progress (kept in `onLane`). Without a known lane, on the ground.
   */
  private alongSlide(move: Move, tick: number): { x: number; z: number; y: number } {
    const at = slidePosAt(this.map, move, tick);
    const sl = this.slides.get(move.id);
    const o = this.onLane;
    o.x = at.x;
    o.z = at.z;
    if (sl) {
      const p = Math.min(1, Math.max(0, (tick - move.start) / Math.max(1, move.end - move.start)));
      o.y = Math.max(lerp(sl.fromH, sl.toH, p), this.ground(o.x, o.z)) + FEATURE_SIZES.laneLiftM;
    } else o.y = this.ground(o.x, o.z);
    return o;
  }

  /** Where the catcher ends up gloating (catch cam frames the monkey and this spot). */
  catchSubject(cur: SimState): THREE.Vector3 | null {
    const k = cur.keepers[cur.caughtBy];
    if (cur.phase !== 'caught' || !k || !cur.netPos) return null;
    const net = new THREE.Vector3(cur.netPos.x, 0, cur.netPos.z);
    const dir = new THREE.Vector3(k.pos.x - net.x, 0, k.pos.z - net.z).normalize();
    gloatSpot(net, dir, this.gloatAt);
    return this.gloatAt.clone();
  }

  /** Reference yaw for the ending shot: toward the catcher, else the monkey's facing. */
  shotYaw(cur: SimState): number {
    const k = cur.keepers[cur.caughtBy];
    if (cur.phase === 'caught' && k)
      return Math.atan2(k.pos.x - cur.monkey.pos.x, k.pos.z - cur.monkey.pos.z);
    return this.monkeyView.facing;
  }
}
