// Hold plumbing for the phone (SPEC §3, §6.7, §6.8, §12.3): a press sets the `hold` input bit and starts
// the injected `HoldEstimator` bar; the host times the real hold from the bit and corrects the bar with
// `holdStart` / `holdEnd`. The bar never reads 100% before `holdEnd complete`.
// Letting go always registers (TF5-fix-5): every hold control is a `createPress`, and rows that hold one
// change through `syncChildren`. Never imports host code.
import { createHoldButton, type HoldButton } from '@pcg/controller-kit';
import type { HoldKind } from '../shared/hold';
import type { Ctx } from './ctx';

/** How long a completed bar stays full before it clears, ms. */
export const COMPLETE_SHOW_MS = 500;

export interface Press extends HoldButton {
  /** Ends the press now, thumb still down: its control is going away. */
  drop(): void;
}

/**
 * The kit's hold button, with a release nothing on the page can swallow. The kit hears only a `pointerup`
 * or `pointercancel` on the element itself, and its `destroy()` never reports a live press (BUILD_PLAN §8
 * [TF5-fix-5]). Here a pointer going up anywhere or losing its capture ends the press, and so does `destroy()`.
 */
export function createPress(el: HTMLElement, onChange: (down: boolean) => void): Press {
  const ids = new Set<number>();
  const hb = createHoldButton(el, onChange);
  const down = (e: PointerEvent) => void ids.add(e.pointerId);
  const up = (e: Event) => {
    const p = e as PointerEvent;
    if (ids.delete(p.pointerId)) hb.release(p);
  };
  const ENDS = ['pointerup', 'pointercancel', 'lostpointercapture'];
  el.addEventListener('pointerdown', down);
  // On the window: a removed element's lost capture is reported on the document.
  for (const t of ENDS) window.addEventListener(t, up, true);
  const drop = () => {
    for (const pointerId of [...ids]) {
      ids.delete(pointerId);
      hb.release({ pointerId } as PointerEvent);
    }
  };
  return {
    isDown: hb.isDown,
    press(e) {
      hb.press(e);
      ids.add(e.pointerId);
    },
    release: up,
    drop,
    destroy() {
      drop();
      hb.destroy();
      el.removeEventListener('pointerdown', down);
      for (const t of ENDS) window.removeEventListener(t, up, true);
    },
  };
}

/**
 * Makes `want` the children of `parent`, touching only what changed and never `pinned`: an element taken
 * out and put back loses its pointer capture, and with it the thumb's release.
 */
export function syncChildren(
  parent: HTMLElement,
  want: readonly HTMLElement[],
  pinned: HTMLElement | null = null,
): void {
  const keep = new Set<Element>(want);
  for (const n of [...parent.children]) if (!keep.has(n)) n.remove();
  const fill = (part: readonly HTMLElement[], from: Element | null) => {
    let at = from;
    for (const n of part)
      if (n === at) at = at.nextElementSibling;
      else parent.insertBefore(n, at);
  };
  const i = pinned?.parentElement === parent ? want.indexOf(pinned) : -1;
  if (i < 0) return fill(want, parent.firstElementChild);
  fill(want.slice(0, i), parent.firstElementChild);
  fill(want.slice(i + 1), pinned!.nextElementSibling);
}

export function pressHold(ctx: Ctx, kind: HoldKind, slot?: number): void {
  if (ctx.state.press) return;
  ctx.state.press = { kind, ...(slot !== undefined ? { slot } : {}) };
  ctx.estimator.press(ctx.now());
  ctx.controls.hold(true);
}

export function releaseHold(ctx: Ctx): void {
  if (!ctx.state.press) return;
  ctx.state.press = null;
  ctx.estimator.release(ctx.now());
  ctx.controls.hold(false);
}

/** The control for `kind` (and tile `slot`) was let go: ends the live press only if it is that one. */
export function releasePress(ctx: Ctx, kind: HoldKind, slot?: number): void {
  const p = ctx.state.press;
  if (p && p.kind === kind && p.slot === slot) releaseHold(ctx);
}

/** True while the host is timing this hold (or showing it complete): the watched state leaves it alone. */
export function hostHolds(ctx: Ctx, kind: HoldKind, slot?: number): boolean {
  const h = ctx.state.hold;
  return !!h && h.kind === kind && (kind === 'pickpocket' || h.slot === slot);
}

/**
 * A press the host hasn't started while the watcher sees the thief is refused (SPEC §6.6, §6.17, §11
 * #49). The host answers with a `holdEnd` `cancelled` that had no `holdStart`, which spends the press
 * (state.ts); this covers the watched state arriving first. A started hold is never touched.
 */
export function dropSeenPress(ctx: Ctx): void {
  const { press, stall, mainWatched } = ctx.state;
  if (!press || press.ended || hostHolds(ctx, press.kind, press.slot)) return;
  if (press.kind === 'grab' ? stall?.watched : mainWatched) releaseHold(ctx);
}

/**
 * The bar fill for a hold of `kind` (and tile `slot` for a grab), 0..100, or null when that hold isn't
 * active. 100 only after the host ended it `complete`; the estimator's own 1.0 shows as 99.
 */
export function holdPct(
  ctx: Ctx,
  kind: HoldKind,
  slot: number | undefined,
  now: number,
): number | null {
  const { hold, press } = ctx.state;
  const mine = (k: HoldKind, s?: number) => k === kind && (kind === 'pickpocket' || s === slot);
  if (hold && mine(hold.kind, hold.slot)) {
    if (hold.result === 'complete') return 100;
    return Math.min(99, Math.floor(ctx.estimator.progress(now) * 100));
  }
  if (press && !press.ended && mine(press.kind, press.slot))
    return Math.min(99, Math.floor(ctx.estimator.progress(now) * 100));
  return null;
}

/** Clears a completed hold once its full bar has been shown. */
export function expireHold(ctx: Ctx, now: number): void {
  const h = ctx.state.hold;
  if (h?.result && h.endedAt !== undefined && now - h.endedAt > COMPLETE_SHOW_MS)
    ctx.state.hold = null;
}
