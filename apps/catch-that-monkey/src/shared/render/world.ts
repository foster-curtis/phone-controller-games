// The 3D world both pages render: the zoo, the characters and the lights, posed each frame from
// two sim snapshots and the loop's alpha (rendering only reads snapshots, SPEC §5). Characters stand
// on the map's ground (`heightAt` + the pose's lift, CTMR4); a body on a slide rides its lane.
// The director (CTM12): the scripted moments (intro, head start, GO beat, catch, time up) come from
// `./timeline` and every character call goes through the art boundary only (SPEC §6.2, §6.9, §6.10).
import { lerp, lerpAngle } from '@pcg/game-kit';
import * as THREE from 'three';
import { BALANCE, ticks } from '../../content/balance';
import type { Slide } from '../../content/maps/types';
import { theme, type PlayerColorId } from '../theme';
import { heightAt } from '../sim/geom';
import type { ZooMap } from '../sim/map';
import { slidePosAt } from '../sim/slides';
import type { Move } from '../sim/types';
import type { SimState } from '../sim/sim';
import {
  createCatchNetModel,
  createKeeperModel,
  createMonkeyModel,
  createZooModel,
  type CatchNetModel,
  type KeeperModel,
  type MonkeyModel,
  type ZooModel,
} from './boundary';
import { FEATURE_SIZES } from './blockout/features';
import {
  CATCH_NET_R,
  caughtMonkey,
  catcherAt,
  cheerKeeper,
  danceMonkey,
  endingShot,
  goBeatKeeper,
  GO_BEAT_S,
  gloatSpotOnLevel,
  headStartKeeper,
  introAt,
  introMonkeyPlace,
  INTRO_S,
  SLAM_S,
  timeUpKeeper,
  type EndingShot,
} from './timeline';

const SKY = theme.zoo.sky.num;
const PLAYER_HEX = (Object.keys(theme.players) as PlayerColorId[]).map(
  (id) => theme.players[id].fill.hex,
);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => x * x * (3 - 2 * x);

let blobTexture: THREE.CanvasTexture | null = null;
/** A soft dark disc under a character (the phone's cheap grounding, no shadow map). */
function blobShadow(radius: number): THREE.Mesh {
  if (!blobTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blobTexture = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2.4, radius * 2.4),
    new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}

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
  /**
   * Play the scripted beats (intro, hats tugged in the head start, the GO beat) from the sim's
   * state and the clock (CTM12, additive). Off for the title scene and dev pages, which show a
   * sim at tick 0 without a round behind it.
   */
  scripted?: boolean;
}

export interface ActorView {
  pos: THREE.Vector3;
  facing: number;
  speed: number;
}

const DIVE_TICKS = ticks(BALANCE.diveS);
/** After a catch the split screen holds this long while the net slams down, then the catch cam. */
export { SLAM_S };

export class World {
  readonly scene = new THREE.Scene();
  readonly zoo: ZooModel;
  readonly monkey: MonkeyModel = createMonkeyModel();
  readonly keepers: KeeperModel[];
  readonly catchNet: CatchNetModel = createCatchNetModel();
  readonly sun: THREE.DirectionalLight;
  /** Interpolated views this frame (cameras and HUD read them). */
  readonly monkeyView: ActorView = { pos: new THREE.Vector3(), facing: 0, speed: 0 };
  readonly keeperViews: ActorView[];
  private readonly strides: number[];
  private monkeyStride = 0;
  private lastTime = -1;
  private readonly blobs: THREE.Mesh[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly catcherLie = new THREE.Vector3();
  private readonly slides: ReadonlyMap<string, Slide>;
  private readonly onLane = { x: 0, z: 0, y: 0 };
  private readonly scripted: boolean;
  /** Seconds the intro has played (accumulated frame time, while the sim stands at tick 0). */
  private introT = 0;
  /** Seconds since "GO!" (-1 before it): the hats pop for `GO_BEAT_S`. */
  private goT = -1;
  private wasHeadStart = false;
  private endingFor = -2;
  private endingShotCache: EndingShot | null = null;
  /** Ground height at a map point (`heightAt`): cameras clamp to it, characters stand on it. */
  readonly ground: (x: number, z: number) => number;

  constructor(
    readonly map: ZooMap,
    keeperCount: number,
    opts: WorldOptions,
  ) {
    this.ground = (x, z) => heightAt(map, x, z);
    this.scripted = opts.scripted ?? false;
    this.slides = new Map(map.slides.map((sl) => [sl.id, sl]));
    const s = this.scene;
    s.background = new THREE.Color(SKY);
    s.fog = new THREE.Fog(SKY, opts.far * 0.55, opts.far);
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
        createKeeperModel(
          opts.keepers?.[i]?.color ?? PLAYER_HEX[i % PLAYER_HEX.length]!,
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

  /**
   * The full-screen ending shot for a state with an ending (§6.9, §6.10), picked from the sim state
   * and the static zoo alone, so the TV and the monkey's phone get the same angle. Cached by
   * `endTick`. Null while the round runs.
   */
  ending(cur: SimState): EndingShot | null {
    if (cur.phase === 'chase') {
      this.endingFor = -2;
      return null;
    }
    if (this.endingFor !== cur.endTick || !this.endingShotCache) {
      this.endingFor = cur.endTick;
      this.endingShotCache = endingShot(this.map, cur, this.zoo.blockers);
    }
    return this.endingShotCache;
  }

  update(prev: SimState, cur: SimState, alpha: number, time: number): void {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, time - this.lastTime);
    this.lastTime = time;
    const tick = cur.tick - 1 + alpha;
    const since = (endTick: number) => Math.max(0, (tick - endTick) / BALANCE.tickHz);

    // Scripted beats: the intro runs while the sim stands at tick 0; "GO!" starts when the sim
    // leaves its head start (§6.2 steps 4–6).
    const introActive = this.scripted && cur.tick <= 0 && cur.simPhase === 'headStart';
    if (introActive) this.introT += dt;
    const inIntro = introActive && this.introT < INTRO_S;
    const headStart = this.scripted && cur.simPhase === 'headStart' && !inIntro;
    if (this.scripted) {
      if (this.wasHeadStart && cur.simPhase === 'chase') this.goT = 0;
      else if (this.goT >= 0) this.goT += dt;
      if (cur.simPhase !== 'chase') this.goT = -1;
      this.wasHeadStart = cur.simPhase === 'headStart';
    }
    const goBeat = this.goT >= 0 && this.goT < GO_BEAT_S;
    const ending = this.ending(cur);
    const intro = inIntro ? introAt(this.introT, cur.keepers.length) : null;

    // Monkey.
    const m0 = prev.monkey;
    const m1 = cur.monkey;
    const mv = this.monkeyView;
    mv.facing = lerpAngle(m0.facing, m1.facing, alpha);
    mv.speed = Math.hypot(m1.vel.x, m1.vel.z);
    let px = lerp(m0.pos.x, m1.pos.x, alpha);
    let pz = lerp(m0.pos.z, m1.pos.z, alpha);
    const move = m1.move;
    let mClip: ReturnType<typeof caughtMonkey>;
    if (cur.phase === 'caught') mClip = caughtMonkey(since(cur.endTick));
    else if (cur.phase === 'timeup') mClip = danceMonkey(since(cur.endTick));
    else if (intro) {
      // The dash is presentation: hop from hat to hat, then dart to the spawn (never sim movement).
      const place = introMonkeyPlace(
        this.introT,
        cur.keepers.map((k) => k.pos),
        m1.pos,
        this.map.def.plaza.center,
      );
      px = place.x;
      pz = place.z;
      mv.facing = place.facing;
      mv.speed = place.speed;
      mClip = intro.monkey;
    } else if (move) {
      // A slide (CTMR2 commits it; the art pass adds the clip): standing, carried along the lane.
      const lane = this.alongSlide(move, tick);
      px = lane.x;
      pz = lane.z;
      mClip = { clip: 'slide', params: { p: 0 }, t: time };
      mv.facing = Math.atan2(move.to.x - move.from.x, move.to.z - move.from.z);
      mv.speed = 0;
    } else if (mv.speed > 0.4) {
      this.monkeyStride += mv.speed * dt * 2.3;
      mClip = { clip: 'run', params: { speed: mv.speed, stride: this.monkeyStride }, t: time };
    } else mClip = { clip: 'idle', params: {}, t: time };
    if (intro && mClip.clip === 'run') this.monkeyStride += mv.speed * dt * 2.3;
    // At an ending the monkey turns to face the shot's camera so its face reads.
    if (ending) {
      const cp = ending.shot.position;
      mv.facing = Math.atan2(cp.x - px, cp.z - pz);
    }
    this.monkey.root.rotation.y = mv.facing;
    const mGround = move && cur.phase === 'chase' ? this.onLane.y : this.ground(px, pz);
    this.monkey.root.position.set(px, mGround, pz);
    const lift = this.monkey.pose(
      mClip.clip,
      mClip.clip === 'run' ? { ...mClip.params, stride: this.monkeyStride } : mClip.params,
      mClip.t,
    );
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
      let kc: ReturnType<typeof cheerKeeper>;
      const catcher = cur.phase === 'caught' && i === cur.caughtBy;
      if (catcher) {
        // THWOMP: finish the swing; then let go, get up and gloat (§6.9).
        const p0 = (cur.endTick - k1.modeStart) / DIVE_TICKS;
        kc = catcherAt(since(cur.endTick), p0).call;
      } else if (cur.phase === 'caught') kc = cheerKeeper(since(cur.endTick), i);
      else if (cur.phase === 'timeup') {
        const d = Math.hypot(k1.pos.x - cur.monkey.pos.x, k1.pos.z - cur.monkey.pos.z);
        kc = timeUpKeeper(since(cur.endTick), d);
      } else if (intro) kc = intro.keepers[i]!;
      else if (headStart) kc = headStartKeeper(time, i);
      else if (k1.mode === 'dive')
        kc = {
          clip: 'dive',
          params: { p: Math.min(1, (tick - k1.modeStart) / DIVE_TICKS) },
          t: time,
        };
      else if (k1.mode === 'down') {
        // A miss: straight into getting up, over the whole recovery (no lying still).
        kc = {
          clip: 'getUp',
          params: { p: clamp01((tick - k1.modeStart) / Math.max(1, k1.modeEnd - k1.modeStart)) },
          t: time,
        };
      } else if (goBeat && view.speed <= 0.4) kc = goBeatKeeper(this.goT, i) ?? idleCall(time + i);
      else if (view.speed > 0.4) {
        this.strides[i]! += view.speed * dt * 2.0;
        kc = { clip: 'run', params: { speed: view.speed, stride: this.strides[i]! }, t: time };
      } else kc = idleCall(time + i);
      rig.root.rotation.y = view.facing;
      rig.root.position.copy(view.pos);
      rig.root.position.y = view.pos.y + rig.pose(kc.clip, kc.params, kc.t);
      if (catcher && cur.netPos) {
        const dx = view.pos.x - cur.netPos.x;
        const dz = view.pos.z - cur.netPos.z;
        const len = Math.hypot(dx, dz) || 1;
        const dir = this.tmp2.set(dx / len, 0, dz / len);
        const s = since(cur.endTick);
        if (s < SLAM_S) {
          // The catcher slides back as the net comes down, so the big net (it covers the whole
          // monkey) lands just past the hands instead of over the catcher's head.
          const hands = rig.hands(this.tmp);
          const reach = Math.hypot(hands.x - cur.netPos.x, hands.z - cur.netPos.z);
          const short = Math.max(0, CATCH_NET_R + 0.3 - reach);
          const k = smooth(Math.min(1, s / SLAM_S));
          rig.root.position.x += dir.x * short * k;
          rig.root.position.z += dir.z * short * k;
          this.catcherLie.copy(rig.root.position);
        } else {
          // Get up and step over to the handle, turning to face the net; then gloat there.
          if (this.catcherLie.lengthSq() === 0) this.catcherLie.copy(view.pos);
          const spot = ending?.gloat ?? gloatSpotOnLevel(this.map, cur.netPos, k1.pos);
          const k = catcherAt(s, 0).step;
          rig.root.position.x = lerp(this.catcherLie.x, spot.x, k);
          rig.root.position.z = lerp(this.catcherLie.z, spot.z, k);
          rig.root.rotation.y = lerpAngle(view.facing, spot.yaw, k);
          rig.root.position.y =
            this.ground(rig.root.position.x, rig.root.position.z) +
            rig.pose(kc.clip, kc.params, kc.t);
        }
      }
    });
    if (cur.phase === 'chase') this.catcherLie.set(0, 0, 0);

    // The net over a caught monkey, its handle toward the gloat spot.
    if (cur.phase === 'caught' && cur.netPos && since(cur.endTick) >= SLAM_S) {
      const k = cur.keepers[cur.caughtBy];
      if (k) {
        const spot = ending?.gloat ?? gloatSpotOnLevel(this.map, cur.netPos, k.pos);
        this.catchNet.update(
          this.tmp.set(cur.netPos.x, 0, cur.netPos.z),
          since(cur.endTick) - SLAM_S + 0.12,
          this.tmp2.set(spot.x, 0, spot.z),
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
}

function idleCall(t: number) {
  return { clip: 'idle' as const, params: {}, t };
}
