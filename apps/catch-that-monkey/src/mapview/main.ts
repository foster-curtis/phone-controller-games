// Map viewer `/mapview` (BUILD_PLAN CTM8, checkpoint C3; SPEC §6.5–§6.7, §12.7, §12.11): the three
// zoos top-down for a layout check. `?map=zoo2|zoo3|zoo4|test`, `?seed=`, `?3d=1` (the zoo from the
// art boundary), `?walk=1`. A seed stepper shows each roll's gate states, vines, the validator's
// verdict and its re-rolls; walk mode drives one body (keyboard, or drag on a touch screen).
// `window.__pcg` exposes the roll for e2e: seed, gate states and positions, vines, validation.
import { createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../content/balance';
import { LOOP_MIN_WIDTH_M } from '../content/maps/analysis';
import type { GateState, RoundLayout } from '../content/maps';
import '../styles/brand.css';
import './mapview.css';
import { DEFAULT_DRAW, drawMapView, type DrawOptions } from './draw';
import { rollView, type RollView } from './model';
import {
  mapForParams,
  mapviewSearch,
  parseMapviewParams,
  viewerMapIds,
  type MapviewParams,
} from './params';
import type { ThreeView } from './three';
import { newBody, stepWalk, walkClimb, walkWorld, type WalkBody, type WalkWorld } from './walk';

export interface MapviewHooks {
  mapId: string;
  seed: number;
  /** 2D frames drawn, and 3D frames when `?3d=1`. */
  frames: number;
  threeFrames: number;
  layout(): RoundLayout;
  gateStates(): Record<string, GateState>;
  gatePositions(): { id: string; x: number; z: number; axis: 'x' | 'z' }[];
  vines(): string[];
  validation(): { ok: boolean; problems: string[]; rolls: number };
  walking(): { on: boolean; x: number; z: number; walked: number };
  next(): void;
  prev(): void;
  setSeed(seed: number): void;
}

declare global {
  interface Window {
    __pcg?: MapviewHooks;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const params: MapviewParams = parseMapviewParams(location.search);
const def = mapForParams(params);
let seed = params.seed;
let walkOn = params.walk;
const draw: DrawOptions = { ...DEFAULT_DRAW };

const root = document.getElementById('mapview') ?? document.body;
root.className = 'mv';
root.dataset['view'] = params.threeD ? '3d' : '2d';
root.innerHTML = `
  <div class="mv-stage" data-role="stage">
    <canvas class="mv-canvas" data-role="canvas"></canvas>
    <div class="mv-touch" data-role="touch" hidden>
      <button type="button" class="mv-pad-button" data-action="climb">Climb</button>
    </div>
  </div>
  <aside class="mv-panel" data-role="panel"></aside>`;
const stage = root.querySelector<HTMLElement>('[data-role=stage]')!;
const canvas = root.querySelector<HTMLCanvasElement>('[data-role=canvas]')!;
const panel = root.querySelector<HTMLElement>('[data-role=panel]')!;
const touchBar = root.querySelector<HTMLElement>('[data-role=touch]')!;
const g = canvas.getContext('2d')!;

let roll: RollView = rollView(def, seed);
let body: WalkBody = newBody(roll.stats.map);
let world: WalkWorld = walkWorld(roll.stats.map, roll.layout);
let three: ThreeView | null = null;
let message = '';

const hooks: MapviewHooks = {
  mapId: def.id,
  seed,
  frames: 0,
  threeFrames: 0,
  layout: () => roll.layout,
  gateStates: () => ({ ...roll.layout.gates }),
  gatePositions: () =>
    roll.stats.map.gateSlots.map((s) => ({ id: s.id, x: s.center.x, z: s.center.z, axis: s.axis })),
  vines: () => [...roll.layout.vines],
  validation: () => ({
    ok: roll.validation.ok,
    problems: roll.validation.problems,
    rolls: roll.layout.attempts,
  }),
  walking: () => ({ on: walkOn, x: body.pos.x, z: body.pos.z, walked: body.walked }),
  next: () => setSeed(seed + 1),
  prev: () => setSeed(seed - 1),
  setSeed: (n) => setSeed(n),
};
window.__pcg = hooks;

function setSeed(next: number): void {
  seed = Math.max(1, Math.trunc(next));
  roll = rollView(def, seed);
  world = walkWorld(roll.stats.map, roll.layout);
  hooks.seed = seed;
  history.replaceState(null, '', mapviewSearch({ ...params, seed, walk: walkOn }));
  // A new roll can put a closed gate or a trunk where the body stands: restart the walk.
  body = newBody(roll.stats.map);
  message = '';
  render();
}

function mapTabs(): string {
  return viewerMapIds()
    .map((id) =>
      id === params.map || (id === 'test' && def.id === 'test-zoo-4')
        ? `<b>${esc(id)}</b>`
        : `<a href="${mapviewSearch({ ...params, map: id, seed, walk: false })}">${esc(id)}</a>`,
    )
    .join(' · ');
}

function renderPanel(): void {
  const { stats } = roll;
  const m = stats.map;
  const ok = roll.validation.ok;
  const closed = Object.entries(roll.layout.gates).filter(([, s]) => s === 'closed').length;
  const gates = m.gateSlots
    .map((s) => {
      const st = roll.layout.gates[s.id];
      return `<li class="mv-${st}">${esc(s.id)} <span>${st}</span></li>`;
    })
    .join('');
  const vines = roll.layout.vines
    .map(
      (id) =>
        `<li>${esc(id)} <span>over ${esc(m.vineSlots.find((v) => v.id === id)?.over ?? '?')}</span></li>`,
    )
    .join('');
  const rows = stats.structures
    .filter((s) => s.kind !== 'prop')
    .map((s) => {
      const open = stats.open.perStructure.get(s.id);
      const now = roll.bands.get(s.id);
      const fmt = (b: number | null | undefined) => (b == null ? 'none' : `${b} m`);
      const need = s.widthM >= LOOP_MIN_WIDTH_M;
      const bad = need && open == null;
      return `<tr class="${bad ? 'mv-bad' : ''}"><td>${esc(s.name)}</td><td>${s.kind === 'landmark' ? esc(def.landmarks.find((l) => l.id === s.id)?.kind ?? '') : 'pen'}</td><td>${s.widthM.toFixed(1)} m</td><td>${fmt(open)}</td><td>${fmt(now)}</td></tr>`;
    })
    .join('');
  const [cMin, cMax] = m.closedGates;
  const [vMin, vMax] = m.vines;
  panel.innerHTML = `
    <h1>Map viewer</h1>
    <p class="mv-row">${mapTabs()}</p>
    <p class="mv-row mv-seed">
      <button type="button" data-action="prev" aria-label="Previous seed">&larr; prev</button>
      <label>seed <input type="number" min="1" step="1" value="${seed}" data-role="seed" /></label>
      <button type="button" data-action="next" aria-label="Next seed">next &rarr;</button>
    </p>
    <p class="mv-verdict ${ok ? 'mv-ok' : 'mv-bad'}" data-role="verdict">
      ${ok ? 'valid' : 'INVALID'} · ${roll.layout.attempts} roll${roll.layout.attempts === 1 ? '' : 's'}
      (${roll.layout.attempts - 1} re-roll${roll.layout.attempts === 2 ? '' : 's'})
      ${ok ? '' : `<br>${roll.validation.problems.map(esc).join('<br>')}`}
    </p>
    <p class="mv-row mv-modes">
      ${params.threeD ? '' : `<button type="button" data-action="walk" aria-pressed="${walkOn}">${walkOn ? 'Walking' : 'Walk'}</button>`}
      ${
        params.threeD
          ? `<a class="mv-button" href="${mapviewSearch({ ...params, seed, threeD: false, walk: false })}">Top-down</a>`
          : `<a class="mv-button" href="${mapviewSearch({ ...params, seed, threeD: true, walk: false })}">3D</a>`
      }
      ${(['grid', 'walkArea', 'labels', 'vineSlots'] as const)
        .map(
          (k) =>
            `<button type="button" data-toggle="${k}" aria-pressed="${draw[k]}">${{ grid: 'grid', walkArea: 'walkable', labels: 'labels', vineSlots: 'vine slots' }[k]}</button>`,
        )
        .join('')}
    </p>
    ${
      walkOn
        ? `<p class="mv-help" data-role="walk-help">WASD / arrows, or drag on the map. Space (or Climb) hops a closed gate or swings a vine end when you're next to it. ${esc(message)}<br><span data-role="walk-stats"></span></p>`
        : ''
    }
    <h2>${esc(def.id)} · ${def.keepers} keepers</h2>
    <dl class="mv-stats">
      <dt>size</dt><dd>${m.width} × ${m.depth} m (${stats.areaM2} m²; walkable ${Math.round(stats.walkableM2)} m²)</dd>
      <dt>gates</dt><dd>${m.gateSlots.length} fixed · ${cMin}–${cMax} closed (${closed} now)</dd>
      <dt>vines</dt><dd>${m.vineSlots.length} slots · ${vMin}–${vMax} per round (${roll.layout.vines.length} now)</dd>
      <dt>landmarks</dt><dd>${def.landmarks.length}</dd>
      <dt>small loops</dt><dd>${stats.loopsOpen} (gates open) · ${roll.loops} (this roll)</dd>
      <dt>farthest from a loop</dt><dd>${stats.open.maxRunToLoopM.toFixed(1)} m (limit ${BALANCE.maxRunToLoopM} m)</dd>
    </dl>
    <h2>Gates</h2><ul class="mv-list">${gates}</ul>
    <h2>Vines</h2><ul class="mv-list">${vines || '<li>none</li>'}</ul>
    <h2>Landmarks</h2>
    <table class="mv-table"><thead><tr><th>name</th><th>kind</th><th>width</th><th>loop (gates open)</th><th>loop (this roll)</th></tr></thead><tbody>${rows}</tbody></table>`;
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
  drawMapView(g, roll, w, h, dpr, draw, walkOn ? body : null);
  hooks.frames++;
}

function render(): void {
  renderPanel();
  touchBar.hidden = !walkOn;
  root.classList.toggle('walking', walkOn);
  if (params.threeD) three?.setRoll(def, roll.layout);
  else redraw();
}

// Panel clicks: stepper, walk, toggles.
panel.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-toggle]');
  if (!el) return;
  const action = el.dataset['action'];
  const toggle = el.dataset['toggle'] as keyof DrawOptions | undefined;
  if (action === 'next') setSeed(seed + 1);
  else if (action === 'prev') setSeed(seed - 1);
  else if (action === 'walk') setWalk(!walkOn);
  else if (toggle) {
    draw[toggle] = !draw[toggle];
    render();
  }
});
panel.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset['role'] === 'seed') setSeed(Number(el.value) || 1);
});
touchBar.addEventListener('click', () => climb());

function setWalk(on: boolean): void {
  walkOn = on && !params.threeD;
  if (walkOn) body = newBody(roll.stats.map);
  history.replaceState(null, '', mapviewSearch({ ...params, seed, walk: walkOn }));
  render();
  if (walkOn) requestAnimationFrame(walkFrame);
}

function climb(): void {
  const did = walkClimb(body, world);
  message = did ? `You ${did === 'gate' ? 'hopped a gate' : 'swung a vine'}.` : 'Nothing in reach.';
  redraw();
}

// Keys: seed stepping always; walking keys while walk mode is on.
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === ']' || e.key === '.') setSeed(seed + 1);
  else if (e.key === '[' || e.key === ',') setSeed(seed - 1);
  else if (walkOn && e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) climb();
  } else if (walkOn && e.code.startsWith('Arrow')) e.preventDefault();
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
    const spawn = roll.stats.def.monkeySpawn;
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
    three.setRoll(def, roll.layout);
    const tick = () => {
      hooks.threeFrames = three?.stats().frames ?? 0;
      requestAnimationFrame(tick);
    };
    tick();
  });
}

render();
if (walkOn) requestAnimationFrame(walkFrame);
