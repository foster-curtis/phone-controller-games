// Map viewer `/mapview` (BUILD_PLAN CTM8, CTMR0; SPEC §6.5–§6.7, §12.7, §12.11): each map top-down
// for a layout check. `?map=fixture` (the registry's ids once CTMR1 adds them), `?3d=1` (the zoo from
// the art boundary), `?walk=1`. Rev 7 maps are fixed, so there is no seed stepper. Walk mode drives
// one body (keyboard, or drag on a touch screen). `window.__pcg` exposes the map and walk for e2e.
// CTMR7 rebuilds the page (map checks, heights, the real sim in walk mode).
import { createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../content/balance';
import '../styles/brand.css';
import './mapview.css';
import { DEFAULT_DRAW, drawMapView, type DrawOptions } from './draw';
import { mapStats, type MapStats } from './model';
import {
  mapForParams,
  mapviewSearch,
  parseMapviewParams,
  viewerMapIds,
  type MapviewParams,
} from './params';
import type { ThreeView } from './three';
import { newBody, stepWalk, walkWorld, type WalkBody, type WalkWorld } from './walk';

export interface MapviewHooks {
  mapId: string;
  /** 2D frames drawn, and 3D frames when `?3d=1`. */
  frames: number;
  threeFrames: number;
  walking(): { on: boolean; x: number; z: number; walked: number };
}

declare global {
  interface Window {
    __pcg?: MapviewHooks;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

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
let body: WalkBody = newBody(stats.map);
const world: WalkWorld = walkWorld(stats.map);
let three: ThreeView | null = null;

const hooks: MapviewHooks = {
  mapId: def.id,
  frames: 0,
  threeFrames: 0,
  walking: () => ({ on: walkOn, x: body.pos.x, z: body.pos.z, walked: body.walked }),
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

function renderPanel(): void {
  const { map } = stats;
  const rows = def.blocks
    .map(
      (b) =>
        `<tr><td>${esc(b.name)}</td><td>${esc(b.biome)}</td><td>${esc(b.kind)}</td><td>row ${b.row}</td></tr>`,
    )
    .join('');
  panel.innerHTML = `
    <h1>Map viewer</h1>
    <p class="mv-row">${mapTabs()}</p>
    <p class="mv-row mv-modes">
      ${params.threeD ? '' : `<button type="button" data-action="walk" aria-pressed="${walkOn}">${walkOn ? 'Walking' : 'Walk'}</button>`}
      ${
        params.threeD
          ? `<a class="mv-button" href="${mapviewSearch({ ...params, threeD: false, walk: false })}">Top-down</a>`
          : `<a class="mv-button" href="${mapviewSearch({ ...params, threeD: true, walk: false })}">3D</a>`
      }
      ${(['grid', 'labels'] as const)
        .map(
          (k) => `<button type="button" data-toggle="${k}" aria-pressed="${draw[k]}">${k}</button>`,
        )
        .join('')}
    </p>
    ${
      walkOn
        ? `<p class="mv-help" data-role="walk-help">WASD / arrows, or drag on the map.<br><span data-role="walk-stats"></span></p>`
        : ''
    }
    <h2>${esc(def.id)} · ${def.rings.length} rings</h2>
    <dl class="mv-stats">
      <dt>size</dt><dd>${map.width} × ${map.depth} m (${stats.areaM2} m²)</dd>
      <dt>rings</dt><dd>${def.rings.map((r) => `${r.radius} m`).join(', ')}</dd>
      <dt>blocks</dt><dd>${def.blocks.length}</dd>
      <dt>ramps · ledges · slides</dt><dd>${def.ramps.length} · ${def.ledges.length} · ${def.slides.length}</dd>
    </dl>
    <h2>Blocks</h2>
    <table class="mv-table"><thead><tr><th>name</th><th>biome</th><th>kind</th><th>row</th></tr></thead><tbody>${rows}</tbody></table>`;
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
  drawMapView(g, stats, w, h, dpr, draw, walkOn ? body : null);
  hooks.frames++;
}

function render(): void {
  renderPanel();
  root.classList.toggle('walking', walkOn);
  if (params.threeD) three?.setMap(def);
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
  walkOn = on && !params.threeD;
  if (walkOn) body = newBody(stats.map);
  history.replaceState(null, '', mapviewSearch({ ...params, walk: walkOn }));
  render();
  if (walkOn) requestAnimationFrame(walkFrame);
}

// Keys: walking keys while walk mode is on.
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (walkOn && e.code.startsWith('Arrow')) e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// Drag on the map is a floating stick (mouse or touch): 60 px is full speed.
const STICK_PX = 60;
let drag: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!walkOn) return;
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && drag.id === e.pointerId) {
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
});
const endDrag = (e: PointerEvent) => {
  if (drag && drag.id === e.pointerId) drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.style.touchAction = 'none';

function stickNow(): { x: number; z: number } {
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
  return len > 1 ? { x: x / len, z: z / len } : { x, z };
}

const loop = createFixedStep({ stepMs: 1000 / BALANCE.tickHz });
let last = 0;
function walkFrame(now: number): void {
  if (!walkOn) return;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  const stick = stickNow();
  loop.advance(dt * 1000, () => stepWalk(body, world, stick, 1 / BALANCE.tickHz));
  redraw();
  const stats = root.querySelector<HTMLElement>('[data-role=walk-stats]');
  if (stats) {
    const spawn = def.monkeySpawn;
    const d = Math.hypot(body.pos.x - spawn.x, body.pos.z - spawn.z);
    stats.textContent = `${body.walked.toFixed(1)} m walked · ${d.toFixed(1)} m from the monkey's start · ${(body.walked / BALANCE.runSpeed).toFixed(1)} s at run speed`;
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
    const tick = () => {
      hooks.threeFrames = three?.stats().frames ?? 0;
      requestAnimationFrame(tick);
    };
    tick();
  });
}

render();
if (walkOn) requestAnimationFrame(walkFrame);
