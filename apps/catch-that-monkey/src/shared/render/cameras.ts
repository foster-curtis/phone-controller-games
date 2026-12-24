// Follow cameras (one per keeper on the TV, one behind the monkey on the phone), their occlusion
// handling, and the catch cam angle picker (SPEC §6.9: preset angles, raycast to the monkey, first
// unblocked, top-down fallback; §6.12, §6.13, §12.1 known issues, §12.8).
//
// The follow camera (CTMR4-fix-2, SPEC §12.12 #47) sits straight behind its character at the rig's
// distance and height, always: no lag, no pull-in. Only the terrain clamp may lift it.
//
// Occlusion (CTM3): every frame each follow camera casts rays from its character's pivot back to
// where the rig wants the camera, against the zoo's blockers (`ZooModel.blockers`, through a grid
// index so the merged zoo mesh is cheap to test). `fade` (the game) dithers away the blocking object,
// on its own material instance, wherever it is in front of the character (the ground and everything
// behind stay). Debug: `pull` brings the camera in front of the first hit, never closer than the rig's
// `minDist`; `both` pulls first and fades a disc where the pull-in stops. Both are smoothed:
// in fast, out slow. Fading adds no draw calls (the material is cloned, not the mesh).
//
// Terrain (CTMR4, SPEC §5 heights, §6.5 ledges and ramps): with a `ground` lookup (`heightAt`) a
// follow camera never sits below the ground between its character and itself plus `clearance` (the
// terrain clamp), the blocker index leaves out triangles at the ground under them (court floors,
// block bases), and fading only touches fragments above the character's own ground.
import * as THREE from 'three';
import { CHASE_TURN, wrapAngle } from '../input/steering';
import { BLOCKER_INDICES } from './models/detail';

export interface FollowRig {
  back: number;
  height: number;
  lookAhead: number;
  /** Occlusion pull-in stops this far from the pivot (m); past it, fading takes over. */
  minDist: number;
}

const DEG = Math.PI / 180;

export const TV_RIG: FollowRig = { back: 7.2, height: 6.2, lookAhead: 1.8, minDist: 2.6 };
// Closer than the spike first had it: the monkey is 0.66 scale now (art pass 3).
export const PHONE_RIG: FollowRig = { back: 4.2, height: 3.2, lookAhead: 2.0, minDist: 1.7 };

/**
 * How a follow camera moves (SPEC §12.8). `locked` (the game, user 2026-12-23): always straight
 * behind the character at the rig's distance and height. `lag` (debug, the C2 camera): trails the
 * character's turns and moves, for `/camlab`'s old steering modes and the map viewer's walk camera.
 */
export type FollowMode = 'locked' | 'lag';

/** The `lag` debug camera's tuning (CTM3, C2); the locked camera uses none of it. */
export interface LagFollow {
  /** Yaw catch-up rate (1/s) toward the character's facing. */
  turnRate: number;
  /** Top yaw speed (rad/s). */
  maxYawRate: number;
  /** No swing while the character runs more than this far (rad) from the camera's forward. */
  backpedalRad: number;
  /** Position and aim follow rate (1/s). */
  followRate: number;
}
export const LAG_FOLLOW: Readonly<Record<'tv' | 'phone', LagFollow>> = {
  tv: { turnRate: 1.8, maxYawRate: 100 * DEG, backpedalRad: 120 * DEG, followRate: 8 },
  phone: { turnRate: 2.4, maxYawRate: 120 * DEG, backpedalRad: 120 * DEG, followRate: 9 },
};

/**
 * The locked camera follows any turn the character can make itself exactly. A facing that jumps
 * instead (a slide's start, a prediction snap) would whip the view round in one frame, so the jump is
 * eased out: this is its tuning.
 */
const JUMP = {
  /** Turning faster than this (rad/s) plus `slackRad` in one frame is a jump, not a turn. */
  rate: CHASE_TURN.maxRate * 1.5,
  slackRad: 6 * DEG,
  /** The leftover angle eases at this rate (1/s), never faster than `maxRate` (rad/s). */
  easeRate: 10,
  maxRate: 270 * DEG,
} as const;

/** The occlusion rays start this high above the character's feet (chest height). */
export const PIVOT_Y = 1.0;

/** Ground height at a map point (`heightAt(map, x, z)` from `../sim/geom`). */
export type GroundFn = (x: number, z: number) => number;

/** The terrain clamp keeps a follow camera at least this far above the ground (m). */
export const CAMERA_CLEARANCE_M = 0.8;
/** Where the clamp samples the ground: fractions of the way from the character to the camera. */
const CLAMP_SAMPLES = [0.25, 0.5, 0.75, 1] as const;
/** How fast a clamp lift lets go once the ground falls away (1/s); it rises at once. */
const CLAMP_RELEASE_RATE = 3;

export class FollowCam {
  readonly camera: THREE.PerspectiveCamera;
  yaw: number;
  mode: FollowMode = 'locked';
  /** Used by `lag` only. */
  lag: LagFollow = LAG_FOLLOW.tv;
  /** Optional occlusion handling (CTM3); null: the camera sits where the rig says. */
  occlusion: Occlusion | null = null;
  /** Ground lookup for the terrain clamp (CTMR4); null: flat ground, no clamp. */
  ground: GroundFn | null = null;
  /** Minimum height over the ground behind the character (m). */
  clearance = CAMERA_CLEARANCE_M;
  /** The clamp's current lift above the solved position (m). */
  private lift = 0;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly solved = new THREE.Vector3();
  private primed = false;
  /** Locked: the facing last frame, and what is left of a jump in it (yaw − facing, rad). */
  private lastFacing = 0;
  private jump = 0;

  constructor(
    readonly rig: FollowRig,
    readonly fixed: boolean,
    far: number,
    startYaw = 0,
  ) {
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.3, far);
    this.yaw = fixed ? Math.PI : startYaw;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // Keep at least ~68° horizontally in narrow views (two halves side by side are 8:9).
    const minH = THREE.MathUtils.degToRad(68);
    const vFromH = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(minH / 2) / aspect));
    this.camera.fov = Math.max(55, Math.min(80, vFromH));
    this.camera.updateProjectionMatrix();
  }

  /** Forward direction on the ground. */
  forward(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  /** The point occlusion rays start from (and fading centres on) this frame. */
  pivotPoint(): THREE.Vector3 {
    return this.pivot;
  }

  update(target: THREE.Vector3, facing: number, speed: number, dt: number): void {
    const r = this.rig;
    if (!this.fixed) {
      if (this.mode === 'locked') this.lockYaw(facing, dt);
      else if (speed > 0.6) this.lagYaw(facing, dt);
    }
    const f = this.forward();
    this.desiredPos.set(target.x - f.x * r.back, target.y + r.height, target.z - f.z * r.back);
    this.desiredLook.set(
      target.x + f.x * r.lookAhead,
      target.y + 0.8,
      target.z + f.z * r.lookAhead,
    );
    const trails = this.mode === 'lag' && this.primed;
    const k = trails ? 1 - Math.exp(-dt * this.lag.followRate) : 1;
    this.primed = true;
    this.pos.lerp(this.desiredPos, k);
    this.look.lerp(this.desiredLook, k);
    this.pivot.set(target.x, target.y + PIVOT_Y, target.z);
    const at = this.occlusion
      ? this.occlusion.solve(this.pivot, this.pos, dt, this.solved)
      : this.pos;
    this.camera.position.copy(at);
    if (this.ground) this.clamp(target, dt);
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
  }

  /** Exactly the facing, except for what is left of a jump in it. */
  private lockYaw(facing: number, dt: number): void {
    const turned = this.primed ? wrapAngle(facing - this.lastFacing) : 0;
    this.lastFacing = facing;
    const cap = JUMP.maxRate * dt;
    const step = this.jump * (1 - Math.exp(-JUMP.easeRate * dt));
    this.jump -= Math.max(-cap, Math.min(cap, step));
    if (Math.abs(turned) > JUMP.rate * dt + JUMP.slackRad)
      this.jump = wrapAngle(this.jump - turned);
    if (Math.abs(this.jump) < 0.001) this.jump = 0;
    this.yaw = wrapAngle(facing + this.jump);
  }

  private lagYaw(facing: number, dt: number): void {
    const diff = wrapAngle(facing - this.yaw);
    if (Math.abs(diff) >= this.lag.backpedalRad) return;
    const cap = this.lag.maxYawRate * dt;
    const step = diff * (1 - Math.exp(-dt * this.lag.turnRate));
    this.yaw = wrapAngle(this.yaw + Math.max(-cap, Math.min(cap, step)));
  }

  /**
   * The terrain clamp: lifts the camera to `clearance` over the highest ground sampled between the
   * character and the camera. Rises at once, lets go smoothly, never below the floor.
   */
  private clamp(target: THREE.Vector3, dt: number): void {
    const cam = this.camera.position;
    let floor = -Infinity;
    for (const k of CLAMP_SAMPLES) {
      const x = target.x + (cam.x - target.x) * k;
      const z = target.z + (cam.z - target.z) * k;
      floor = Math.max(floor, this.ground!(x, z));
    }
    const need = Math.max(0, floor + this.clearance - cam.y);
    const eased = dt > 0 ? this.lift * Math.exp(-CLAMP_RELEASE_RATE * dt) : 0;
    this.lift = Math.max(need, eased);
    cam.y += this.lift;
  }

  /** The terrain clamp's lift this frame (m). */
  get clampLift(): number {
    return this.lift;
  }

  snapTo(target: THREE.Vector3, facing: number): void {
    this.primed = false;
    this.lift = 0;
    this.jump = 0;
    if (!this.fixed) this.yaw = facing;
    this.occlusion?.reset();
    this.update(target, facing, 0, 0);
  }
}

// ---------------------------------------------------------------------------------------------
// Occlusion

export type OcclusionMode = 'pull' | 'fade' | 'both' | 'off';
export const OCCLUSION_MODES: readonly OcclusionMode[] = ['fade', 'both', 'pull', 'off'];
/** The game's occlusion mode (user, 2026-12-23; SPEC §12.8): the camera never moves; the rest are debug. */
export const DEFAULT_OCCLUSION_MODE: OcclusionMode = 'fade';
/**
 * `fade` clears the whole view this far (m) round the character, not just a disc on it: a fixed camera
 * can end up inside a block, where a disc would leave the path ahead hidden.
 */
export const FADE_VIEW_RADIUS_M = 60;
/** `fade` also looks from the ankles: nothing else brings back feet hidden by a low wall. */
const FADE_PROBES = [-0.85, -0.45, 0.45] as const;

export interface OcclusionConfig {
  mode: OcclusionMode;
  /** Pull-in stops this far from the pivot (m). */
  minDist: number;
  /** The camera stays this far in front of a hit (m). */
  margin: number;
  /** Distance easing (1/s): toward a closer camera, and back out once clear. */
  pullInRate: number;
  pullOutRate: number;
  /** Fade easing (1/s). */
  fadeInRate: number;
  fadeOutRate: number;
  /**
   * Radius of the see-through disc around the character, meters at its depth (`fade` defaults to
   * `FADE_VIEW_RADIUS_M`).
   */
  fadeRadius: number;
  /** Ray starts relative to the pivot (m, up): one low, one high, so a low wall still counts. */
  probes: readonly number[];
}

export const OCCLUSION_DEFAULTS: Omit<OcclusionConfig, 'minDist'> = {
  mode: DEFAULT_OCCLUSION_MODE,
  margin: 0.35,
  pullInRate: 16,
  pullOutRate: 2.5,
  fadeInRate: 10,
  fadeOutRate: 4,
  fadeRadius: 1.5,
  probes: [-0.45, 0.45],
};

/** Triangles lower than this over the ground under them never block a camera and are left out. */
const FLOOR_Y = 0.12;
const CELL_M = 2;

export interface BlockerHit {
  distance: number;
  object: THREE.Mesh;
}

/**
 * The blockers' triangles in world space, bucketed in a 2 m ground grid, for cheap camera rays
 * against the one merged zoo mesh (three.js would test every triangle). Static: build it once per
 * zoo (`rebuild()` if blockers move).
 */
export class BlockerIndex {
  readonly meshes: THREE.Mesh[] = [];
  private tris = new Float32Array(0);
  private owner = new Uint16Array(0);
  private stamp = new Uint32Array(0);
  private frame = 0;
  private cells: number[][] = [];
  private minX = 0;
  private minZ = 0;
  private cols = 0;
  private rows = 0;
  private readonly ray = new THREE.Ray();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly hit = new THREE.Vector3();

  constructor(
    private readonly blockers: readonly THREE.Object3D[],
    /** Ground lookup (CTMR4): "low" is measured from the ground under each triangle. */
    private readonly ground: GroundFn | null = null,
  ) {
    this.rebuild();
  }

  get triangleCount(): number {
    return this.owner.length;
  }

  rebuild(): void {
    this.meshes.length = 0;
    const tris: number[] = [];
    const owner: number[] = [];
    const v = new THREE.Vector3();
    for (const root of this.blockers) {
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const pos = o.geometry.getAttribute('position');
        if (!pos) return;
        const mi = this.meshes.push(o) - 1;
        const index = o.geometry.index;
        const all = index ? index.count : pos.count;
        // Dressed blocks put their small pieces last and ask rays to leave them out (detail.ts).
        const n = Math.min(all, (o.geometry.userData[BLOCKER_INDICES] as number) ?? all);
        const corner: number[] = [];
        for (let i = 0; i + 2 < n; i += 3) {
          corner.length = 0;
          let maxY = -Infinity;
          for (let j = 0; j < 3; j++) {
            const vi = index ? index.getX(i + j) : i + j;
            v.fromBufferAttribute(pos, vi).applyMatrix4(o.matrixWorld);
            corner.push(v.x, v.y, v.z);
            maxY = Math.max(maxY, v.y);
          }
          const floor = this.ground
            ? this.ground(
                (corner[0]! + corner[3]! + corner[6]!) / 3,
                (corner[2]! + corner[5]! + corner[8]!) / 3,
              )
            : 0;
          if (maxY < floor + FLOOR_Y) continue;
          tris.push(...corner);
          owner.push(mi);
        }
      });
    }
    this.tris = Float32Array.from(tris);
    this.owner = Uint16Array.from(owner);
    this.stamp = new Uint32Array(owner.length);
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < tris.length; i += 3) {
      minX = Math.min(minX, tris[i]!);
      maxX = Math.max(maxX, tris[i]!);
      minZ = Math.min(minZ, tris[i + 2]!);
      maxZ = Math.max(maxZ, tris[i + 2]!);
    }
    if (!owner.length) {
      this.cells = [];
      this.cols = this.rows = 0;
      return;
    }
    this.minX = minX;
    this.minZ = minZ;
    this.cols = Math.max(1, Math.ceil((maxX - minX) / CELL_M) + 1);
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) / CELL_M) + 1);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
    for (let t = 0; t < owner.length; t++) {
      const o = t * 9;
      const x0 = Math.min(tris[o]!, tris[o + 3]!, tris[o + 6]!);
      const x1 = Math.max(tris[o]!, tris[o + 3]!, tris[o + 6]!);
      const z0 = Math.min(tris[o + 2]!, tris[o + 5]!, tris[o + 8]!);
      const z1 = Math.max(tris[o + 2]!, tris[o + 5]!, tris[o + 8]!);
      for (let cz = this.cellZ(z0); cz <= this.cellZ(z1); cz++)
        for (let cx = this.cellX(x0); cx <= this.cellX(x1); cx++)
          this.cells[cz * this.cols + cx]!.push(t);
    }
  }

  private cellX(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.minX) / CELL_M)));
  }

  private cellZ(z: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.minZ) / CELL_M)));
  }

  /** The nearest blocker along `dir` (unit) from `origin` within `far`, or null. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far: number): BlockerHit | null {
    if (!this.cells.length) return null;
    this.frame = (this.frame + 1) >>> 0 || 1;
    this.ray.set(origin, dir);
    const ex = origin.x + dir.x * far;
    const ez = origin.z + dir.z * far;
    let best = far;
    let bestOwner = -1;
    const t = this.tris;
    for (
      let cz = this.cellZ(Math.min(origin.z, ez));
      cz <= this.cellZ(Math.max(origin.z, ez));
      cz++
    )
      for (
        let cx = this.cellX(Math.min(origin.x, ex));
        cx <= this.cellX(Math.max(origin.x, ex));
        cx++
      )
        for (const tri of this.cells[cz * this.cols + cx]!) {
          if (this.stamp[tri] === this.frame) continue;
          this.stamp[tri] = this.frame;
          const o = tri * 9;
          this.a.set(t[o]!, t[o + 1]!, t[o + 2]!);
          this.b.set(t[o + 3]!, t[o + 4]!, t[o + 5]!);
          this.c.set(t[o + 6]!, t[o + 7]!, t[o + 8]!);
          if (!this.ray.intersectTriangle(this.a, this.b, this.c, false, this.hit)) continue;
          const d = this.hit.distanceTo(origin);
          if (d < best) {
            best = d;
            bestOwner = this.owner[tri]!;
          }
        }
    return bestOwner < 0 ? null : { distance: best, object: this.meshes[bestOwner]! };
  }
}

export interface FadeUniforms {
  uCtmFade: { value: number };
  /** World height below which nothing fades: the faded character's ground plus FLOOR_Y. */
  uCtmFloor: { value: number };
  uCtmTarget: { value: THREE.Vector3 };
  uCtmRadius: { value: number };
}

/** Every see-through material instance, so each view can zero the ones it isn't fading. */
const fadeRegistry = new Set<FadeUniforms>();
const FADE_KEY = 'ctmFade';

/**
 * A clone of `src` that dithers itself away in front of the faded character. `perInstance`: for a
 * `BatchedMesh`, each instance's own fade is read from that one-row texture instead of `uCtmFade`,
 * so the things standing on a block fade with it (the zoo's animals, models/animals.ts).
 */
export function seeThroughMaterial(
  src: THREE.Material,
  u: FadeUniforms,
  perInstance?: { value: THREE.DataTexture },
): THREE.Material {
  const m = src.clone();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    if (perInstance) shader.uniforms['uCtmFades'] = perInstance;
    const varyings =
      'varying vec3 vCtmView;\nvarying float vCtmWorldY;\n' +
      (perInstance ? 'varying float vCtmFade;\n' : '');
    shader.vertexShader =
      varyings +
      (perInstance ? 'uniform highp sampler2D uCtmFades;\n' : '') +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  vCtmView = mvPosition.xyz;
  vec4 ctmAt = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    ctmAt = batchingMatrix * ctmAt;
  #endif
  vCtmWorldY = (modelMatrix * ctmAt).y;` +
          (perInstance
            ? '\n  vCtmFade = texelFetch(uCtmFades, ivec2(int(getIndirectIndex(gl_DrawID)), 0), 0).r;'
            : ''),
      );
    shader.fragmentShader =
      varyings +
      'uniform float uCtmFade;\nuniform float uCtmFloor;\n' +
      'uniform vec3 uCtmTarget;\nuniform float uCtmRadius;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
  float ctmFade = ${perInstance ? 'vCtmFade' : 'uCtmFade'};
  if (ctmFade > 0.0 && vCtmWorldY > uCtmFloor) {
    float tz = -uCtmTarget.z;
    float fz = -vCtmView.z;
    if (fz > 0.05 && fz < tz - 0.4) {
      vec2 d = vCtmView.xy / fz - uCtmTarget.xy / tz;
      float lateral = length(d) * tz;
      float edge = 1.0 - smoothstep(uCtmRadius * 0.55, uCtmRadius, lateral);
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      // A thin ghost stays far off; right in front of the lens it would only be noise.
      float ghost = 0.12 * smoothstep(3.0, 6.0, fz);
      if (n < ctmFade * edge * (1.0 - ghost)) discard;
    }
  }`,
      );
  };
  m.customProgramCacheKey = () => (perInstance ? 'ctm-see-through-batched' : 'ctm-see-through');
  return m;
}

export function fadeUniforms(): FadeUniforms {
  return {
    uCtmFade: { value: 0 },
    uCtmFloor: { value: FLOOR_Y },
    uCtmTarget: { value: new THREE.Vector3(0, 0, -1) },
    uCtmRadius: { value: 1 },
  };
}

/** The see-through state of a blocker, if a follow camera has prepared it. */
export function fadeStateOf(mesh: THREE.Object3D): FadeUniforms | undefined {
  return mesh.userData[FADE_KEY] as FadeUniforms | undefined;
}

/** Makes every blocker solid again: call before drawing a camera that fades nothing (the catch cam). */
export function clearFades(): void {
  for (const u of fadeRegistry) u.uCtmFade.value = 0;
}

/**
 * Gives `mesh` its own material instance with the see-through disc (fade 0 until a view sets it).
 * Done up front for every blocker, so the shader compiles in the warm-up (§12.8), not mid-chase.
 */
export function prepareFade(mesh: THREE.Mesh): FadeUniforms {
  const existing = fadeStateOf(mesh);
  if (existing) return existing;
  const u = fadeUniforms();
  mesh.material = Array.isArray(mesh.material)
    ? mesh.material.map((m) => seeThroughMaterial(m, u))
    : seeThroughMaterial(mesh.material, u);
  mesh.userData[FADE_KEY] = u;
  fadeRegistry.add(u);
  return u;
}

/** One follow camera's occlusion state. */
export class Occlusion {
  readonly config: OcclusionConfig;
  /** Current camera distance from the pivot (m); NaN until the first solve. */
  distance = Number.NaN;
  /** The rig's unoccluded distance last frame. */
  rigDistance = 0;
  /** Blocking meshes being faded, with their fade 0..1. */
  readonly faded = new Map<THREE.Mesh, number>();
  private readonly dir = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private readonly hitNow = new Set<THREE.Mesh>();

  constructor(
    readonly index: BlockerIndex,
    config: Partial<OcclusionConfig> & { minDist: number },
  ) {
    this.config = { ...OCCLUSION_DEFAULTS, ...config };
    if (this.config.mode === 'fade') {
      this.config.fadeRadius = config.fadeRadius ?? FADE_VIEW_RADIUS_M;
      this.config.probes = config.probes ?? FADE_PROBES;
    }
    if (this.config.mode === 'fade' || this.config.mode === 'both')
      for (const m of index.meshes) prepareFade(m);
  }

  reset(): void {
    this.distance = Number.NaN;
    this.faded.clear();
  }

  /** Where the camera goes this frame, given where the rig wants it (`desired`). */
  solve(
    pivot: THREE.Vector3,
    desired: THREE.Vector3,
    dt: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    const c = this.config;
    this.pivot.copy(pivot);
    this.dir.subVectors(desired, pivot);
    const full = this.dir.length();
    this.rigDistance = full;
    if (full < 1e-6 || c.mode === 'off') {
      this.distance = full;
      this.fadeStep(dt);
      return out.copy(desired);
    }
    this.dir.divideScalar(full);
    let nearest = Infinity;
    this.hitNow.clear();
    for (const h of c.probes) {
      this.from.set(pivot.x, pivot.y + h, pivot.z);
      const hit = this.index.raycast(this.from, this.dir, full);
      if (!hit) continue;
      nearest = Math.min(nearest, hit.distance);
      this.hitNow.add(hit.object);
    }
    const pulls = c.mode === 'pull' || c.mode === 'both';
    const minDist = Math.min(c.minDist, full);
    const allowed = nearest - c.margin;
    const target = pulls && nearest < Infinity ? Math.max(minDist, Math.min(full, allowed)) : full;
    // Fade where the pull-in can't clear the view (or always, in `fade` mode).
    const fadeAll = c.mode === 'fade';
    const fadeShort = c.mode === 'both' && allowed < minDist;
    if (!fadeAll && !fadeShort) this.hitNow.clear();
    if (!pulls || Number.isNaN(this.distance) || dt <= 0) this.distance = target;
    else {
      const rate = target < this.distance ? c.pullInRate : c.pullOutRate;
      this.distance += (target - this.distance) * (1 - Math.exp(-rate * dt));
    }
    this.fadeStep(dt);
    return out.copy(pivot).addScaledVector(this.dir, this.distance);
  }

  private fadeStep(dt: number): void {
    const c = this.config;
    for (const m of this.hitNow) if (!this.faded.has(m)) this.faded.set(m, 0);
    for (const [m, a] of this.faded) {
      const on = this.hitNow.has(m);
      const goal = on ? 1 : 0;
      const k = dt <= 0 ? (on ? 1 : 0) : 1 - Math.exp(-(on ? c.fadeInRate : c.fadeOutRate) * dt);
      const next = a + (goal - a) * k;
      if (!on && next < 0.01) this.faded.delete(m);
      else this.faded.set(m, next);
    }
    if (c.mode !== 'fade' && c.mode !== 'both') this.faded.clear();
  }

  /** How faded `mesh` is for this camera (0..1). */
  fadeOf(mesh: THREE.Object3D): number {
    return mesh instanceof THREE.Mesh ? (this.faded.get(mesh) ?? 0) : 0;
  }

  /**
   * Writes this view's fade into the see-through materials. Call right before rendering with
   * `camera` (each split-screen view in turn): materials this camera isn't fading are zeroed.
   */
  prepareRender(camera: THREE.Camera): void {
    clearFades();
    if (!this.faded.size) return;
    camera.updateMatrixWorld();
    this.view.copy(this.pivot).applyMatrix4(camera.matrixWorldInverse);
    for (const [m, a] of this.faded) {
      const u = prepareFade(m);
      u.uCtmFade.value = a;
      u.uCtmFloor.value = this.pivot.y - PIVOT_Y + FLOOR_Y;
      u.uCtmTarget.value.copy(this.view);
      u.uCtmRadius.value = this.config.fadeRadius;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Catch cam

export interface Shot {
  position: THREE.Vector3;
  target: THREE.Vector3;
  label: string;
}

const raycaster = new THREE.Raycaster();
// Block meshes live on per-view layers (blockout/cull.ts): the catch cam tests them all.
raycaster.layers.enableAll();

/**
 * Catch cam / victory dance angle (§6.9, §6.10): preset angles around the monkey, starting side-on
 * to the catcher (so both read: the monkey in the net and the keeper on the ground); the first
 * whose rays to the monkey hit nothing wins; else straight down.
 */
export function pickShot(
  monkey: THREE.Vector3,
  baseYaw: number,
  blockers: THREE.Object3D[],
  /** The catcher's gloat spot: framed with the monkey, side-on, at a similar depth. */
  also: THREE.Vector3 | null = null,
): Shot {
  const centre = also ? monkey.clone().lerp(also, 0.5) : monkey.clone();
  const span = also ? Math.hypot(also.x - monkey.x, also.z - monkey.z) : 0;
  // Aim a little high with the catcher in shot, so the "Caught!" title sits above both heads.
  const target = centre.add(new THREE.Vector3(0, also ? 1.35 : 0.55, 0));
  const subjects = also ? [monkey.clone().setY(0.6), also.clone().setY(1.2)] : [target];
  const offsets = [
    Math.PI / 2,
    -Math.PI / 2,
    Math.PI / 4,
    -Math.PI / 4,
    (3 * Math.PI) / 4,
    (-3 * Math.PI) / 4,
    0,
    Math.PI,
  ];
  const probes = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.45, 0),
    new THREE.Vector3(0, -0.35, 0),
  ];
  const near = Math.max(4.6, span * 1.15 + 2.6);
  for (const [dist, height] of [
    [near, 1.9],
    [near * 0.85, 3.2],
  ] as const) {
    for (const o of offsets) {
      const yaw = baseYaw + o;
      const pos = new THREE.Vector3(
        target.x + Math.sin(yaw) * dist,
        monkey.y + height,
        target.z + Math.cos(yaw) * dist,
      );
      const blocked = subjects
        .flatMap((s) => probes.map((off) => s.clone().add(off)))
        .some((aim) => {
          const dir = aim.clone().sub(pos);
          const len = dir.length();
          raycaster.set(pos, dir.normalize());
          raycaster.far = len - 0.8;
          return raycaster.intersectObjects(blockers, true).length > 0;
        });
      if (!blocked)
        return {
          position: pos,
          target,
          label: `angle ${Math.round(THREE.MathUtils.radToDeg(o))}°/${dist}m`,
        };
    }
  }
  return {
    position: monkey.clone().add(new THREE.Vector3(0.01, 8, 0.6)),
    target,
    label: 'top-down fallback',
  };
}
