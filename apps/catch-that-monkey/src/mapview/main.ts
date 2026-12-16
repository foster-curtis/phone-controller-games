// Map viewer `/mapview` (BUILD_PLAN CTM8, CTMR0, CTMR7; SPEC §6.5–§6.7, §12.7, §12.11): the C3 review
// page. `?map=zoo-r2|zoo-r3|zoo-r4|fixture`: top-down canvas (heights, ramps, ledges, slides,
// junctions, block names; wheel zooms, drag pans), a size and legend panel with the CTMR1 map-check
// results, a walk mode on the real sim (WASD / arrows, or drag), and `?3d=1` the block-out with an
// orbit camera and a "walk camera" on the TV rig. Rev 7 maps are fixed, so there is no seed stepper.
// `window.__pcg` exposes the map and the walk for e2e.
import { createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../content/balance';
import { slideDir } from '../shared/sim/slides';
import '../styles/brand.css';
import './mapview.css';
import {
  DEFAULT_DRAW,
  drawMapView,
  initialView,
  legendItems,
  viewTransform,
  ZOOM_MAX,
  ZOOM_MIN,
  type DrawOptions,
  type ViewState,
} from './draw';
import { mapStats, type MapStats } from './model';
import {
  mapForParams,
  mapviewSearch,
  parseMapviewParams,
  viewerMapIds,
  type MapviewParams,
} from './params';
import type { ThreeView } from './three';
import { createWalk, placeAt, resetWalk, runSeconds, stepWalk, walkView, type Walk } from './walk';

export interface MapviewHooks {
  mapId: string;
  /** 2D frames drawn, and 3D frames when `?3d=1`. */
  frames: number;
  threeFrames: number;
  walking(): {
    on: boolean;
    x: number;
    z: number;
    y: number;
    walked: number;
    sliding: string | null;
  };
  /** Each slide: id, top, bottom and the unit downhill direction at the top (e2e). */
  slides(): {
    id: string;
    top: { x: number; z: number };
    bottom: { x: number; z: number };
    dir: { x: number; z: number };
  }[];
  /** Puts the walk body at (x, z), at rest (e2e). */
  place(x: number, z: number): void;
  /** Overrides the keyboard with a fixed stick (null: back to the keyboard) (e2e). */
  autoStick(stick: { x: number; z: number } | null): void;
  /** Check rows: id and pass (e2e). */
  checks(): { id: string; ok: boolean }[];
}

declare global {
  interface Window {
    __pcg?: MapviewHooks;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const m1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const params: MapviewParams = parseMapviewParams(location.search);
const def = mapForParams(params);
let walkOn = params.walk;
const draw: DrawOptions = { ...DEFAULT_DRAW };

const root = document.getElementById('mapview') ?? document.body;
root.className = 'mv';
root.dataset['view'] = params.threeD ? '3d' : '2d';
root.innerHTML = `
  <div class="mv-stage" data-role="stage">
    <canvas class="mv-canvas" data-role="canvas"></canvas>
  </div>
  <aside class="mv-panel" data-role="panel"></aside>`;
const stage = root.querySelector<HTMLElement>('[data-role=stage]')!;
const canvas = root.querySelector<HTMLCanvasElement>('[data-role=canvas]')!;
const panel = root.querySelector<HTMLElement>('[data-role=panel]')!;
const g = canvas.getContext('2d')!;

const stats: MapStats = mapStats(def);
const walk: Walk = createWalk(stats.map);
let three: ThreeView | null = null;
const view: ViewState = initialView(stats.map.width, stats.map.depth);
let autoStick: { x: number; z: number } | null = null;

const hooks: MapviewHooks = {
  mapId: def.id,
  frames: 0,
  threeFrames: 0,
  walking: () => {
    const v = walkView(walk);
    return { on: walkOn, x: v.x, z: v.z, y: v.y, walked: v.walked, sliding: v.sliding };
  },
  slides: () =>
    stats.map.slides.map((s) => ({ id: s.id, top: s.top, bottom: s.bottom, dir: slideDir(s) })),
  place: (x, z) => placeAt(walk, x, z),
  autoStick: (s) => (autoStick = s),
  checks: () => stats.checks.map((c) => ({ id: c.id, ok: c.ok })),
};
window.__pcg = hooks;

function mapTabs(): string {
  return viewerMapIds()
    .map((id) =>
      id === def.id
        ? `<b>${esc(id)}</b>`
        : `<a href="${mapviewSearch({ ...params, map: id, walk: false })}">${esc(id)}</a>`,
    )
    .join(' · ');
}

function swatch(kind: string, color: string): string {
  const style =
    kind === 'line'
      ? `border-top:4px solid ${color}`
      : kind === 'dash'
        ? `border:2px dashed ${color}`
        : kind === 'dot'
          ? `background:${color};border-radius:50%`
          : kind === 'arrow'
            ? `background:${color}`
            : `background:${color}`;
  return `<i class="mv-sw mv-sw-${kind}" style="${style}"></i>${kind === 'arrow' ? '<span class="mv-arrow">▶</span>' : ''}`;
}

const DRAW_TOGGLES: { key: keyof DrawOptions; label: string }[] = [
  { key: 'labels', label: 'names' },
  { key: 'heights', label: 'heights' },
  { key: 'junctions', label: 'junctions' },
  { key: 'grid', label: 'grid' },
];

function renderPanel(): void {
  const { size } = stats;
  const walkStats = walkOn
    ? panel.querySelector<HTMLElement>('[data-role=walk-stats]')?.textContent
    : '';
  const rows = def.blocks
    .map(
      (b) =>
        `<tr><td>${esc(b.name)}</td><td>${esc(b.biome)}</td><td>${esc(b.kind)}</td><td>row ${b.row}</td><td>${m1(b.floorHeight)} m</td></tr>`,
    )
    .join('');
  const checks = stats.checks
    .map(
      (c) =>
        `<li class="${c.ok ? 'mv-ok' : 'mv-bad'}" data-check="${c.id}" data-ok="${c.ok}"><b>${c.ok ? '✓' : '✗'}</b> ${esc(c.label)}<br><span>${esc(c.detail)}</span></li>`,
    )
    .join('');
  const legend = legendItems()
    .map((l) => `<li>${swatch(l.kind, l.color)} ${esc(l.label)}</li>`)
    .join('');
  panel.innerHTML = `
    <h1>Map viewer</h1>
    <p class="mv-row">${mapTabs()}</p>
    <p class="mv-row mv-modes">
      <button type="button" data-action="walk" aria-pressed="${walkOn}">${walkOn ? (params.threeD ? 'Walk camera' : 'Walking') : params.threeD ? 'Walk camera' : 'Walk'}</button>
      ${
        params.threeD
          ? `<a class="mv-button" href="${mapviewSearch({ ...params, threeD: false, walk: false })}">Top-down</a>`
          : `<a class="mv-button" href="${mapviewSearch({ ...params, threeD: true, walk: false })}">3D</a>`
      }
      ${
        params.threeD
          ? ''
          : DRAW_TOGGLES.map(
              (t) =>
                `<button type="button" data-toggle="${t.key}" aria-pressed="${draw[t.key]}">${t.label}</button>`,
            ).join('')
      }
    </p>
    ${
      walkOn
        ? `<p class="mv-help" data-role="walk-help">WASD / arrows${params.threeD ? ' (camera-relative)' : ', or drag on the map'}; R resets.<br><span data-role="walk-stats">${esc(walkStats ?? '')}</span></p>`
        : params.threeD
          ? '<p class="mv-help">Drag to orbit, wheel to zoom. Walk camera: the TV follow rig.</p>'
          : '<p class="mv-help">Wheel zooms, drag pans.</p>'
    }
    <h2 data-role="size-title">${esc(def.id)} · ${def.rings.length} rings</h2>
    <dl class="mv-stats" data-role="size">
      <dt>across</dt><dd>${m1(size.across)} m (${stats.areaM2} m²)</dd>
      <dt>ring radii</dt><dd>${size.ringRadii.map((r, i) => `${r} m (${m1(size.ringHeights[i]!)} m high)`).join(', ')}</dd>
      <dt>slides</dt><dd>${size.slides}</dd>
      <dt>ramps · ledges</dt><dd>${size.ramps} · ${size.ledges}</dd>
      <dt>blocks</dt><dd>${size.blocks}</dd>
      <dt>junctions</dt><dd>${size.junctions}</dd>
      <dt>junction spacing</dt><dd>min ${size.junctionMin.toFixed(1)} m · max ${size.junctionMax.toFixed(1)} m (limit ${size.junctionLimit.toFixed(1)} m, ${runSeconds(size.junctionMin).toFixed(1)}–${runSeconds(size.junctionMax).toFixed(1)} s at run speed)</dd>
      <dt>highest ground</dt><dd>${m1(size.maxHeight)} m</dd>
    </dl>
    <h2>Map checks</h2>
    <ul class="mv-checks" data-role="checks">${checks}</ul>
    <h2>Legend</h2>
    <ul class="mv-legend">${legend}</ul>
    <h2>Blocks</h2>
    <table class="mv-table"><thead><tr><th>name</th><th>biome</th><th>kind</th><th>row</th><th>floor</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function sizeCanvas(): { w: number; h: number; dpr: number } {
  const w = Math.max(1, Math.floor(stage.clientWidth));
  const h = Math.max(1, Math.floor(stage.clientHeight));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  return { w, h, dpr };
}

function redraw(): void {
  if (params.threeD) return;
  const { w, h, dpr } = sizeCanvas();
  drawMapView(g, stats, w, h, dpr, draw, walkOn ? walkView(walk) : null, view);
  hooks.frames++;
}

function render(): void {
  renderPanel();
  root.classList.toggle('walking', walkOn);
  if (params.threeD) three?.setWalkCamera(walkOn);
  else redraw();
}

// Panel clicks: walk, toggles.
panel.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-toggle]');
  if (!el) return;
  const action = el.dataset['action'];
  const toggle = el.dataset['toggle'] as keyof DrawOptions | undefined;
  if (action === 'walk') setWalk(!walkOn);
  else if (toggle) {
    draw[toggle] = !draw[toggle];
    render();
  }
});

function setWalk(on: boolean): void {
  walkOn = on;
  if (walkOn) resetWalk(walk);
  history.replaceState(null, '', mapviewSearch({ ...params, walk: walkOn }));
  render();
  if (walkOn) {
    last = 0;
    requestAnimationFrame(walkFrame);
  }
}

// Keys: walking keys while walk mode is on.
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (walkOn && e.code.startsWith('Arrow')) e.preventDefault();
  if (walkOn && e.code === 'KeyR') resetWalk(walk);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// Pointer on the 2D map: while walking a drag is a floating stick (60 px is full speed); otherwise
// a drag pans and the wheel zooms about the cursor.
const STICK_PX = 60;
let drag: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
let pan: { id: number; x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (walkOn) drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  else pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && drag.id === e.pointerId) {
    drag.x = e.clientX;
    drag.y = e.clientY;
  } else if (pan && pan.id === e.pointerId) {
    const t = viewTransform(
      stats.map.width,
      stats.map.depth,
      stage.clientWidth,
      stage.clientHeight,
      view,
    );
    view.cx -= (e.clientX - pan.x) / t.scale;
    view.cz -= (e.clientY - pan.y) / t.scale;
    pan.x = e.clientX;
    pan.y = e.clientY;
    redraw();
  }
});
const endDrag = (e: PointerEvent) => {
  if (drag && drag.id === e.pointerId) drag = null;
  if (pan && pan.id === e.pointerId) pan = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.style.touchAction = 'none';
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = viewTransform(stats.map.width, stats.map.depth, rect.width, rect.height, view);
    const wx = (sx - before.ox) / before.scale;
    const wz = (sy - before.oz) / before.scale;
    view.zoom = Math.min(
      ZOOM_MAX,
      Math.max(ZOOM_MIN, view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)),
    );
    // Keep the point under the cursor fixed.
    const after = viewTransform(stats.map.width, stats.map.depth, rect.width, rect.height, view);
    view.cx += (before.ox + wx * before.scale - (after.ox + wx * after.scale)) / after.scale;
    view.cz += (before.oz + wz * before.scale - (after.oz + wz * after.scale)) / after.scale;
    if (view.zoom <= ZOOM_MIN) Object.assign(view, initialView(stats.map.width, stats.map.depth));
    redraw();
  },
  { passive: false },
);

function stickNow(): { x: number; z: number } {
  if (autoStick) return autoStick;
  let x =
    (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
    (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let z =
    (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
    (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  if (drag) {
    x += (drag.x - drag.x0) / STICK_PX;
    z += (drag.y - drag.y0) / STICK_PX;
  }
  const len = Math.hypot(x, z);
  const s = len > 1 ? { x: x / len, z: z / len } : { x, z };
  // The walk camera turns with the body, so its stick is relative to the camera (up = forward).
  if (three && !autoStick) {
    const f = three.forward();
    return { x: -f.z * s.x - f.x * s.z, z: f.x * s.x - f.z * s.z };
  }
  return s;
}

const loop = createFixedStep({ stepMs: 1000 / BALANCE.tickHz });
let last = 0;
function walkFrame(now: number): void {
  if (!walkOn) return;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  const stick = stickNow();
  loop.advance(dt * 1000, () => stepWalk(walk, stick));
  const v = walkView(walk);
  if (three) {
    three.followWalk(v, dt);
    hooks.threeFrames = three.stats().frames;
  } else {
    if (view.zoom > 1) {
      view.cx += (v.x - view.cx) * Math.min(1, dt * 6);
      view.cz += (v.z - view.cz) * Math.min(1, dt * 6);
    }
    redraw();
  }
  const el = root.querySelector<HTMLElement>('[data-role=walk-stats]');
  if (el) {
    const d = Math.hypot(v.x - def.monkeySpawn.x, v.z - def.monkeySpawn.z);
    el.textContent = `${v.walked.toFixed(1)} m moved · ${d.toFixed(1)} m from the start · ${runSeconds(v.walked).toFixed(1)} s at run speed · height ${m1(v.y)} m${v.sliding ? ' · sliding' : ''}`;
  }
  requestAnimationFrame(walkFrame);
}

// Size changes redraw (or resize the 3D view).
new ResizeObserver(() => {
  if (three) {
    three.resize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight));
    hooks.threeFrames = three.stats().frames;
  } else redraw();
}).observe(stage);

if (params.threeD) {
  canvas.hidden = true;
  void import('./three').then(({ createThreeView }) => {
    three = createThreeView(stage);
    three.resize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight));
    three.setMap(def);
    three.setWalkCamera(walkOn);
    const tick = () => {
      hooks.threeFrames = three?.stats().frames ?? 0;
      requestAnimationFrame(tick);
    };
    tick();
    if (walkOn) requestAnimationFrame(walkFrame);
  });
}

render();
if (walkOn && !params.threeD) requestAnimationFrame(walkFrame);
