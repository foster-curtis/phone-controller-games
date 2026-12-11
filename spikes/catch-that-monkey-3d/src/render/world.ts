// The 3D world both pages render: the zoo, the characters and the lights, posed each frame from
// two sim snapshots and the loop's alpha (rendering only reads snapshots, SPEC §5).
import { lerp, lerpAngle } from '@pcg/game-kit';
import * as THREE from 'three';
import { BALANCE, ticks } from '../sim/balance';
import type { Layout, ZooMap } from '../sim/map';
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
import { PALETTE, PLAYER_COLORS, blobShadow } from './kit';
import { buildZoo, updateVine, type Zoo } from './zoo';

export interface WorldOptions {
  shadows: boolean;
  far: number;
  /** Base URL for public/ files (glTF kit props). */
  base: string;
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
  readonly zoo: Zoo;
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

  constructor(map: ZooMap, layout: Layout, keeperCount: number, opts: WorldOptions) {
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

    this.zoo = buildZoo(map, layout, opts.base);
    s.add(this.zoo.root);

    this.keepers = Array.from(
      { length: keeperCount },
      // Keeper look (SPEC §6.0): the player picks in the lobby, random by default. The spike has
      // no lobby, so it rolls one per keeper from the layout seed.
      (_, i) =>
        new KeeperRig(
          PLAYER_COLORS[i % PLAYER_COLORS.length]!,
          ((layout.seed * 2654435761 + i * 40503) >>> 7) % 2 ? 'woman' : 'man',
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
      const p = Math.min(1, Math.max(0, (tick - move.start) / (move.end - move.start)));
      px = lerp(move.from.x, move.to.x, p);
      pz = lerp(move.from.z, move.to.z, p);
      pose = { kind: move.kind, p };
      mv.facing = Math.atan2(move.to.x - move.from.x, move.to.z - move.from.z);
      mv.speed = 0;
    } else if (mv.speed > 0.4) {
      this.monkeyStride += mv.speed * dt * 2.3;
      pose = { kind: 'run', speed: mv.speed, stride: this.monkeyStride };
    } else pose = { kind: 'idle' };
    if (cur.phase !== 'chase' && this.endFacing !== null) mv.facing = this.endFacing;
    this.monkey.root.rotation.y = mv.facing;
    this.monkey.root.position.set(px, 0, pz);
    const lift = this.monkey.pose(pose, time);
    this.monkey.root.position.y = lift;
    mv.pos.set(px, lift, pz);
    // Vines: always drawn; the one being swung on follows the monkey's hands (§6.6).
    for (const [id, rig] of this.zoo.vines) {
      if (move?.kind === 'vine' && move.id === id && cur.phase === 'chase') {
        const p = (tick - move.start) / (move.end - move.start);
        const ax = rig.slot.b.x - rig.slot.a.x;
        const az = rig.slot.b.z - rig.slot.a.z;
        const u = ((px - rig.slot.a.x) * ax + (pz - rig.slot.a.z) * az) / (ax * ax + az * az);
        this.monkey.pose(pose, time);
        updateVine(rig, time, { p, hands: this.monkey.handsWorld, u });
      } else updateVine(rig, time, null);
    }

    // Keepers.
    cur.keepers.forEach((k1, i) => {
      const k0 = prev.keepers[i] ?? k1;
      const rig = this.keepers[i]!;
      const view = this.keeperViews[i]!;
      view.facing = lerpAngle(k0.facing, k1.facing, alpha);
      view.speed = Math.hypot(k1.vel.x, k1.vel.z);
      view.pos.set(lerp(k0.pos.x, k1.pos.x, alpha), 0, lerp(k0.pos.z, k1.pos.z, alpha));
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
      } else if (cur.phase === 'caught')
        kp = { kind: 'cheer', t: since(cur.endTick) + i * 0.3 };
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
      rig.root.position.y = rig.pose(kp, time + i);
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
          rig.root.position.y = rig.pose(kp, time + i);
        }
      }
    });
    if (cur.phase === 'chase') this.catcherLie.set(0, 0, 0);

    // The net over a caught monkey.
    if (cur.phase === 'caught' && cur.netPos && since(cur.endTick) >= SLAM_S) {
      const catcher = this.keepers[cur.caughtBy];
      const k = cur.keepers[cur.caughtBy];
      if (catcher && k)
        this.catchNet.update(
          new THREE.Vector3(cur.netPos.x, 0, cur.netPos.z),
          since(cur.endTick) - SLAM_S + 0.12,
          this.tmp.set(k.pos.x, 0, k.pos.z),
        );
    } else this.catchNet.hide();

    // Blob shadows (phone).
    if (this.blobs.length) {
      this.blobs[0]!.position.set(mv.pos.x, 0.03, mv.pos.z);
      this.blobs[0]!.scale.setScalar(1 / (1 + mv.pos.y * 0.4));
      this.keeperViews.forEach((v, i) => this.blobs[i + 1]?.position.set(v.pos.x, 0.03, v.pos.z));
    }
  }

  /** Reference yaw for the ending shot: toward the catcher, else the monkey's facing. */
  /** Where the catcher ends up gloating (catch cam frames the monkey and this spot). */
  catchSubject(cur: SimState): THREE.Vector3 | null {
    const k = cur.keepers[cur.caughtBy];
    if (cur.phase !== 'caught' || !k || !cur.netPos) return null;
    const net = new THREE.Vector3(cur.netPos.x, 0, cur.netPos.z);
    const dir = new THREE.Vector3(k.pos.x - net.x, 0, k.pos.z - net.z).normalize();
    gloatSpot(net, dir, this.gloatAt);
    return this.gloatAt.clone();
  }

  shotYaw(cur: SimState): number {
    const k = cur.keepers[cur.caughtBy];
    if (cur.phase === 'caught' && k)
      return Math.atan2(k.pos.x - cur.monkey.pos.x, k.pos.z - cur.monkey.pos.z);
    return this.monkeyView.facing;
  }
}
