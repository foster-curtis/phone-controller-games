// HUD components (SPEC §6.9 distance meter #58, §6.12 TV presentation incl. the covered head start
// #78/#84, §6.14 "Reconnecting…").
// Each component is a DOM element the host positions by a rectangle it is given (CTM9 supplies the
// rectangles; BUILD_PLAN CTM6). Updates happen in place so a per-frame call leaves the DOM alone.
// Quadrants get no borders: the keeper's color lives only in the name tag (§6.0, §6.12).
import wordmarkUrl from '../../../brand/wordmark.svg?url';
import { title } from '../../../game.meta';
import type { PlayerColorId } from '../../shared/theme';
import { h, place, setText } from './dom';
import { formatClock, formatMeters, meterState, type MeterState } from './format';
import type { HudModel, QuadrantOverlay, QuadrantVM, Rect } from './types';

/** Head start (#78): the hats are over the keepers' eyes, so the quadrant is fully covered. */
export const COUNTDOWN_TEXT = 'Hats off in…';
export const GO_TEXT = 'GO!';
export const RECONNECTING_TEXT = 'Reconnecting…';

const METER_CLASS: Record<MeterState, string> = {
  plain: 'meter',
  near: 'meter meter-near',
  close: 'meter meter-close',
};

/** Name tag in the keeper's player color (§6.0): a player-color block with a Titan One name. */
export function createNameTag(): {
  el: HTMLElement;
  update(name: string, color: PlayerColorId): void;
} {
  const el = h('div', 'tv-tag');
  el.dataset.role = 'name-tag';
  return {
    el,
    update(name, color) {
      setText(el, name);
      el.dataset.color = color;
      el.className = `tv-tag pc-${color}`;
    },
  };
}

/** Distance meter (§6.9): the number, plain / red glow / brighter glow + shake by distance. */
export function createDistanceMeter(): {
  el: HTMLElement;
  update(distanceM: number | null): MeterState;
} {
  const el = h('div', 'tv-meter block-surface');
  const readout = h('span', METER_CLASS.plain);
  readout.dataset.role = 'meter';
  el.append(readout);
  return {
    el,
    update(distanceM) {
      const state = distanceM === null ? 'plain' : meterState(distanceM);
      setText(readout, formatMeters(distanceM));
      if (readout.dataset.meter !== state) {
        readout.dataset.meter = state;
        readout.className = METER_CLASS[state];
      }
      return state;
    },
  };
}

/** Round timer chip (top center for 2 and 4 keepers, §6.12). */
export function createRoundTimer(): { el: HTMLElement; update(ms: number): void } {
  const el = h('div', 'tv-timer block-surface meter');
  el.dataset.role = 'timer';
  return { el, update: (ms) => setText(el, formatClock(ms)) };
}

/** Head-start cover ("Hats off in… 7", full quadrant, no view) and the GO! banner (§6.12). */
export function createQuadrantOverlay(): { el: HTMLElement; update(o: QuadrantOverlay): void } {
  const el = h('div', 'tv-overlay');
  el.dataset.role = 'overlay';
  const label = h('p', 'h2 tv-overlay-label');
  const big = h('p', 'title tv-overlay-big raised');
  el.append(label, big);
  return {
    el,
    update(o) {
      el.hidden = o.kind === 'none';
      el.dataset.overlay = o.kind;
      el.classList.toggle('tv-cover', o.kind === 'countdown');
      setText(label, o.kind === 'countdown' ? COUNTDOWN_TEXT : '');
      setText(big, o.kind === 'countdown' ? String(o.seconds) : o.kind === 'go' ? GO_TEXT : '');
    },
  };
}

/** One keeper's quadrant: tag in the outer top corner, meter bottom center, countdown center, "Reconnecting…". */
export function createQuadrant(): {
  el: HTMLElement;
  update(rect: Rect, vm: QuadrantVM, overlay: QuadrantOverlay, screenW?: number): void;
} {
  const el = h('div', 'tv-quad');
  el.dataset.role = 'quadrant';
  const tag = createNameTag();
  const meter = createDistanceMeter();
  const overlay = createQuadrantOverlay();
  const reconnect = h('div', 'tv-reconnect banner raised-paper', RECONNECTING_TEXT);
  reconnect.dataset.role = 'reconnecting';
  el.append(tag.el, overlay.el, meter.el, reconnect);
  return {
    el,
    update(rect, vm, o, screenW = rect.x * 2 + rect.w) {
      place(el, rect);
      // Right-half views carry the tag in their top-right corner, clear of the timer and the
      // central overview map (C3 note, CTMR5-fix-2).
      el.dataset.side = rect.x + rect.w / 2 > screenW / 2 ? 'right' : 'left';
      tag.update(vm.name, vm.color);
      meter.update(vm.distanceM);
      // The meter stays off until "GO!" (§6.9, #84): the head start shows only the cover.
      meter.el.hidden = o.kind === 'countdown';
      overlay.update(o);
      reconnect.hidden = !vm.reconnecting;
    },
  };
}

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/**
 * The panel quadrant (3 keepers, decision #47): a big round clock, the logo and the room code. Calm
 * and mostly static.
 */
export function createPanel(): {
  el: HTMLElement;
  update(rect: Rect, timerMs: number, code: string | null, overview?: Rect | null): void;
} {
  const el = h('div', 'tv-panel block-surface');
  el.dataset.role = 'panel';
  const clock = h('div', 'tv-clock title meter');
  clock.dataset.role = 'panel-clock';
  const logo = h('img', 'tv-panel-logo');
  logo.src = wordmarkUrl;
  logo.alt = title;
  const codeEl = h('div', 'tv-panel-code code');
  codeEl.dataset.role = 'panel-code';
  el.append(clock, logo, codeEl);
  return {
    el,
    update(rect, timerMs, code, overview = null) {
      place(el, rect);
      // The overview map (drawn on the stage canvas, under the DOM) shows through a hole in the
      // panel where they overlap, so the map sits above the panel (CTMR5-fix-3).
      const hole = overview ? intersect(rect, overview) : null;
      el.style.setProperty('--hole-x', `${hole ? hole.x - rect.x : 0}px`);
      el.style.setProperty('--hole-y', `${hole ? hole.y - rect.y : 0}px`);
      el.style.setProperty('--hole-w', `${hole ? hole.w : 0}px`);
      el.style.setProperty('--hole-h', `${hole ? hole.h : 0}px`);
      setText(clock, formatClock(timerMs));
      setText(codeEl, code ?? '');
    },
  };
}

export interface Hud {
  readonly el: HTMLElement;
  update(model: HudModel, overlay: QuadrantOverlay): void;
}

/** All in-round overlays for one `HudModel` (§6.12), rebuilt only when the quadrant count changes. */
export function createHud(): Hud {
  const el = h('div', 'tv-hud');
  el.dataset.role = 'hud';
  const timer = createRoundTimer();
  const panel = createPanel();
  const corner = h('div', 'tv-corner-code code');
  corner.dataset.role = 'corner-code';
  const quads: ReturnType<typeof createQuadrant>[] = [];
  el.append(timer.el, panel.el, corner);
  return {
    el,
    update(model, overlay) {
      while (quads.length < model.quadrants.length) {
        const q = createQuadrant();
        quads.push(q);
        el.insertBefore(q.el, timer.el);
      }
      for (const extra of quads.splice(model.quadrants.length)) extra.el.remove();
      // The quadrants tile the screen, so its width is the far edge of the rects given.
      const screenW = Math.max(
        ...model.quadrants.map((q) => q.rect.x + q.rect.w),
        model.panel ? model.panel.x + model.panel.w : 0,
      );
      model.quadrants.forEach((q, i) => quads[i]!.update(q.rect, q.vm, overlay, screenW));

      el.dataset.keepers = String(model.keepers);
      panel.el.hidden = model.panel === null;
      if (model.panel) panel.update(model.panel, model.timerMs, model.code, model.overview);

      // The timer: top center for 2 and 4 keepers; large in the panel for 3 (§6.12).
      timer.el.hidden = model.timerRect === null;
      if (model.timerRect) {
        place(timer.el, model.timerRect);
        timer.update(model.timerMs);
      }

      corner.hidden = model.panel !== null || model.code === null;
      setText(corner, model.code ?? '');
    },
  };
}
