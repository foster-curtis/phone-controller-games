// The TV's 3D renderer (SPEC §6.12, §5, §12.8; BUILD_PLAN CTM9): one `WebGLRenderer`, split screen by
// viewport and scissor (halves, three quadrants + the panel quadrant, or four quadrants), one
// `FollowCam` per keeper (`TV_RIG`, locked behind the keeper, `DEFAULT_OCCLUSION_MODE`), one full-screen shot mode for the
// catch cam and dance (CTM12 picks the shot), the overview map where the views meet, shader warm-up
// and `webglcontextlost` handling. It draws from sim snapshots only (rendering only reads snapshots)
// and publishes the overlay rectangles for CTM6's HUD. Quality comes from `balance.ts`.
//
// CTMR4 (SPEC §6.2 step 5, §6.12, §6.17): during the head start every keeper view is covered by the
// HUD's countdown, so the renderer draws no 3D for covered views (the overlays are DOM); cameras still
// follow so they're settled at "GO!". Each view culls the blocks beyond its far plane on its own
// layer (`BlockCuller`), and cameras clamp to the terrain (`World.ground`).
import * as THREE from 'three';
import { BALANCE } from '../../content/balance';
import {
  BlockerIndex,
  clearFades,
  DEFAULT_OCCLUSION_MODE,
  FollowCam,
  Occlusion,
  TV_RIG,
  type OcclusionMode,
  type Shot,
} from '../../shared/render/cameras';
import { BlockCuller } from '../../shared/render/blockout';
import { PALETTE } from '../../shared/render/kit';
import type { World } from '../../shared/render/world';
import type { Vec2 } from '../../shared/sim/geom';
import type { ZooMap } from '../../shared/sim/map';
import type { SimState } from '../../shared/sim/sim';
import type { Rect } from '../ui/types';
import type { HudRects } from './hud';
import { computeLayout, isKeeperCount, type TvKeeperCount, type TvLayout } from './layout';
import { createTvOverview, type TvOverview } from './overview';

/** The TV camera's far plane (m), as the title scene and the spike's TV default. */
export const TV_FAR = 70;
export const LOST_TEXT = 'Reloading the zoo…';

/** What the TV builds its `World` with (shadows from `balance.ts`). */
export const TV_WORLD_OPTIONS = { shadows: BALANCE.tvShadows, far: TV_FAR } as const;

export interface TvKeeper {
  /** Player color as a CSS hex, for the overview dot. */
  color: string;
}

export interface TvRendererOptions {
  /** Built with `TV_WORLD_OPTIONS`, one keeper rig per entry of `keepers`. */
  world: World;
  /** The map the world was built from (the overview draws it). */
  map: ZooMap;
  /** One per keeper, sim order: 2 to 4. */
  keepers: readonly TvKeeper[];
  /** Where the overview and the "Reloading the zoo…" overlay go; default: the canvas's parent. */
  overlayParent?: HTMLElement;
  /** Pixel ratio cap; default `BALANCE.tvPixelRatio`. */
  pixelRatio?: number;
  /** Real shadows; default `BALANCE.tvShadows` (must match the world's). */
  shadows?: boolean;
  occlusion?: OcclusionMode;
}

export interface TvRendererStats {
  /** Frames actually drawn (not counted while the context is lost). */
  frames: number;
  calls: number;
  triangles: number;
  contextLosses: number;
  contextRestores: number;
  /** 3D views drawn last frame (0 while every view is covered; CTMR4, additive). */
  views: number;
  /** Blocks drawn per view last frame, summed over the views (CTMR4, additive). */
  blocksDrawn: number;
  /** Every block in the zoo (CTMR4, additive). */
  blocks: number;
}

export interface TvRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly stats: TvRendererStats;
  /** Current layout (CSS pixels). */
  readonly layout: TvLayout;
  /** The overview canvas's DOM element. */
  readonly overviewCanvas: HTMLCanvasElement;
  readonly lost: boolean;
  /** Overlay rectangles for the HUD; empty quadrants while a full-screen shot is up. */
  hudRects(): HudRects;
  /** Called with the new rectangles whenever the layout or mode changes. Returns an unsubscribe. */
  onLayout(cb: (rects: HudRects) => void): () => void;
  /** Re-reads the canvas size (also on window resize). */
  resize(width?: number, height?: number): void;
  /** One frame: poses the world from the snapshots and draws every view. */
  render(prev: SimState, cur: SimState, alpha: number, timeS: number, dtS: number): void;
  /** Puts every follow camera right behind its keeper (new round). */
  snapCameras(): void;
  /**
   * A keeper's follow-camera yaw (forward = (sin, cos) on (x, z), as `FollowCam.yaw`): the host turns
   * that keeper's stick with it in the camera-relative steering modes (SPEC §12.6; CTM10, additive).
   */
  cameraYaw(keeper: number): number;
  /**
   * Covers the keeper views (no 3D drawn there; the HUD's countdown is on top): `true` or `false`
   * to force it, `null` (default) to follow the sim, covered while its phase is `headStart`.
   */
  setCovered(covered: boolean | null): void;
  /** Whether the views were covered last frame. */
  readonly covered: boolean;
  /** One full-screen shot (catch cam, dance) or null for the split screen. `zoom` 0..1 eases in. */
  setShot(shot: Shot | null, zoom?: number): void;
  /** Compiles every material, hidden objects included (SPEC §5): call during the escape intro. */
  warmUp(): void;
  /** A ring flashes on the ground at `pos` (unused in v1, §9 prep). */
  ping(pos: Vec2, color?: number): void;
  dispose(): void;
}

interface Ping {
  mesh: THREE.Mesh;
  age: number;
}
const PING_S = 0.8;

export function createTvRenderer(canvas: HTMLCanvasElement, opts: TvRendererOptions): TvRenderer {
  const { world, map } = opts;
  if (!isKeeperCount(opts.keepers.length))
    throw new Error(`TV renderer: 2 to 4 keepers, got ${opts.keepers.length}`);
  const keepers: TvKeeperCount = opts.keepers.length;
  const parent = opts.overlayParent ?? canvas.parentElement ?? document.body;
  const shadows = opts.shadows ?? BALANCE.tvShadows;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, opts.pixelRatio ?? BALANCE.tvPixelRatio),
  );
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The sun's shadow map is the same for every view: render it once a frame, not once per view.
  renderer.shadowMap.autoUpdate = false;
  renderer.setScissorTest(true);
  // Several renders a frame: count them all (render() resets the counters once per frame).
  renderer.info.autoReset = false;

  // One follow camera per keeper, all testing the same static blocker index; each its own cull layer.
  const index = new BlockerIndex(world.zoo.blockers, world.ground);
  const culler = new BlockCuller(world.zoo.blocks.values());
  const cams = opts.keepers.map((_, i) => {
    const cam = new FollowCam(TV_RIG, false, TV_FAR, 0);
    cam.ground = world.ground;
    cam.occlusion = new Occlusion(index, {
      mode: opts.occlusion ?? DEFAULT_OCCLUSION_MODE,
      minDist: TV_RIG.minDist,
    });
    BlockCuller.setupCamera(cam.camera, i);
    return cam;
  });
  const shotCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, TV_FAR);
  // The full-screen shot culls on a view of its own, after the keepers'.
  const SHOT_VIEW = opts.keepers.length;
  BlockCuller.setupCamera(shotCam, SHOT_VIEW);

  // Overlays: the overview map where the views meet, and the context-loss notice.
  let overview: TvOverview | null = null;
  const overviewHost = document.createElement('div');
  overviewHost.dataset.role = 'tv-overview';
  Object.assign(overviewHost.style, { position: 'absolute', pointerEvents: 'none' });
  const lostEl = document.createElement('div');
  lostEl.className = 'banner raised tv-lost';
  lostEl.dataset.role = 'tv-lost';
  lostEl.textContent = LOST_TEXT;
  lostEl.hidden = true;
  Object.assign(lostEl.style, {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--scrim)',
    color: 'var(--foreground)',
    pointerEvents: 'none',
  });
  parent.append(overviewHost, lostEl);

  const stats: TvRendererStats = {
    frames: 0,
    calls: 0,
    triangles: 0,
    contextLosses: 0,
    contextRestores: 0,
    views: 0,
    blocksDrawn: 0,
    blocks: culler.count,
  };
  let coverOverride: boolean | null = null;
  let covered = false;
  const listeners = new Set<(r: HudRects) => void>();
  let layout: TvLayout = computeLayout(1920, 1080, keepers);
  let shot: Shot | null = null;
  let shotZoom = 0;
  let lost = false;
  let needsSnap = true;
  const pings: Ping[] = [];

  function rects(): HudRects {
    const quadrants: Rect[] = [];
    if (!shot) for (const v of layout.viewports) quadrants[v.keeper] = v.rect;
    return {
      keepers,
      quadrants,
      panel: shot ? null : layout.panel,
      timerRect: shot ? null : layout.timerRect,
      overview: shot ? null : layout.overview,
    };
  }
  function publish(): void {
    const r = rects();
    for (const cb of listeners) cb(r);
  }

  function resize(width?: number, height?: number): void {
    const w = width ?? (canvas.clientWidth || window.innerWidth);
    const h = height ?? (canvas.clientHeight || window.innerHeight);
    renderer.setSize(Math.max(2, w), Math.max(2, h), false);
    const aspect = map.width / map.depth;
    layout = computeLayout(w, h, keepers, { overviewAspect: aspect });
    for (const v of layout.viewports) cams[v.keeper]!.setAspect(v.rect.w / v.rect.h);
    shotCam.aspect = layout.width / layout.height;
    shotCam.updateProjectionMatrix();
    // The overview's canvas is sized at construction, so rebuild it for the new height.
    overview = createTvOverview(map, layout.overview.h);
    overviewHost.replaceChildren(overview.canvas);
    const o = layout.overview;
    Object.assign(overviewHost.style, {
      left: `${o.x}px`,
      top: `${o.y}px`,
      width: `${o.w}px`,
      height: `${o.h}px`,
    });
    publish();
  }
  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);

  // Context loss (§12.8): stop drawing and show the notice; three.js rebuilds its GPU state when
  // the context comes back (its own listeners run first), then we re-warm. The sim never stops.
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    stats.contextLosses++;
    lostEl.hidden = false;
  };
  const onRestored = () => {
    lost = false;
    stats.contextRestores++;
    lostEl.hidden = true;
    warmUp();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  function warmUp(): void {
    const hidden: THREE.Object3D[] = [];
    world.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    renderer.compile(world.scene, cams[0]!.camera);
    for (const o of hidden) o.visible = false;
    renderer.shadowMap.needsUpdate = shadows;
  }

  function snapCameras(): void {
    world.keeperViews.forEach((v, i) => cams[i]?.snapTo(v.pos, v.facing));
    needsSnap = false;
  }

  function updatePings(dt: number): void {
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i]!;
      p.age += dt;
      const k = p.age / PING_S;
      if (k >= 1) {
        world.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        pings.splice(i, 1);
        continue;
      }
      p.mesh.scale.setScalar(1 + k * 2.5);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
  }

  const tmpShot = new THREE.Vector3();
  function render(prev: SimState, cur: SimState, alpha: number, timeS: number, dtS: number): void {
    if (lost) return;
    world.update(prev, cur, alpha, timeS);
    if (needsSnap) snapCameras();
    const dt = Math.min(0.1, Math.max(0, dtS));
    updatePings(dt);

    renderer.info.reset();
    covered = !shot && (coverOverride ?? cur.simPhase === 'headStart');
    // Covered views draw nothing, so the shadow map needn't update either.
    renderer.shadowMap.needsUpdate = shadows && !covered;
    stats.views = 0;
    stats.blocksDrawn = 0;
    const { width: W, height: H } = layout;
    // Clear everything first: the panel quadrant (3 keepers) has no 3D, the HUD fills it.
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.clear();

    if (shot) {
      tmpShot.copy(shot.position).lerp(shot.target, 0.08 * shotZoom);
      shotCam.position.copy(tmpShot);
      shotCam.lookAt(shot.target);
      clearFades(); // the full-screen shot picks a clear angle: nothing is see-through
      stats.blocksDrawn += culler.update(SHOT_VIEW, shotCam.position, TV_FAR);
      renderer.render(world.scene, shotCam);
      stats.views = 1;
      overviewHost.hidden = true;
    } else {
      overviewHost.hidden = false;
      for (const v of layout.viewports) {
        const view = world.keeperViews[v.keeper]!;
        const cam = cams[v.keeper]!;
        cam.update(view.pos, view.facing, view.speed, dt);
        // Covered (head start): the camera keeps following, nothing is drawn under the cover.
        if (covered) continue;
        cam.occlusion?.prepareRender(cam.camera);
        stats.blocksDrawn += culler.update(v.keeper, cam.camera.position, TV_FAR);
        stats.views++;
        const r = v.rect;
        const glY = H - r.y - r.h;
        renderer.setViewport(r.x, glY, r.w, r.h);
        renderer.setScissor(r.x, glY, r.w, r.h);
        renderer.render(world.scene, cam.camera);
      }
      // Keeper dots only: the TV never shows the monkey (§6.7).
      overview?.draw(cur.keepers.map((k, i) => ({ pos: k.pos, color: opts.keepers[i]!.color })));
    }
    stats.frames++;
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
  }

  resize();

  return {
    renderer,
    stats,
    get layout() {
      return layout;
    },
    get overviewCanvas() {
      return overview!.canvas;
    },
    get lost() {
      return lost;
    },
    hudRects: rects,
    onLayout(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    resize,
    render,
    snapCameras,
    cameraYaw: (keeper) => cams[keeper]?.yaw ?? 0,
    setCovered(c) {
      coverOverride = c;
    },
    get covered() {
      return covered;
    },
    setShot(s, zoom = 0) {
      const changed = (s === null) !== (shot === null);
      shot = s;
      shotZoom = zoom;
      if (changed) publish();
    },
    warmUp,
    ping(pos, color = PALETTE.yellow) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.9, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
      );
      mesh.position.set(pos.x, 0.08, pos.z);
      world.scene.add(mesh);
      pings.push({ mesh, age: 0 });
    },
    dispose() {
      window.removeEventListener('resize', onWindowResize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      overviewHost.remove();
      lostEl.remove();
      listeners.clear();
      for (const p of pings) world.scene.remove(p.mesh);
      renderer.dispose();
    },
  };
}
