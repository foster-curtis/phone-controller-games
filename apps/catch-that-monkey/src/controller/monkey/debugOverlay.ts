// The monkey phone's `?debug=1` overlay (SPEC §10.1, §12.11; BUILD_PLAN CTM2, checkpoint C1): RTT,
// snapshot rate and size, prediction error (now and p95), FPS and frame p95, plus a Copy button so
// a player can paste the numbers without dev tools. DOM only.
export interface DebugNumbers {
  rttMs: number | null;
  snapHz: number;
  snapBytes: number;
  errorM: number;
  errorP95M: number;
  fps: number;
  frameP95Ms: number;
  /** Free-form extra lines (quality, GPU, resyncs, …). */
  extra: string[];
}

export interface DebugOverlay {
  readonly el: HTMLElement;
  update(n: DebugNumbers): void;
  text(): string;
  destroy(): void;
}

const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');

export function lines(n: DebugNumbers): string[] {
  return [
    `RTT ${n.rttMs === null ? '–' : `${Math.round(n.rttMs)} ms`}`,
    `snapshots ${f(n.snapHz)} Hz · ${n.snapBytes} B`,
    `prediction error ${f(n.errorM, 2)} m · p95 ${f(n.errorP95M, 2)} m`,
    `FPS ${f(n.fps, 0)} · frame p95 ${f(n.frameP95Ms)} ms`,
    ...n.extra,
  ];
}

export function createDebugOverlay(parent: HTMLElement): DebugOverlay {
  const el = document.createElement('div');
  el.className = 'm-debug';
  el.dataset.debug = 'overlay';
  const pre = document.createElement('pre');
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy';
  el.append(pre, copy);
  parent.append(el);
  let last: DebugNumbers | null = null;
  const text = () => (last ? [...lines(last), navigator.userAgent].join('\n') : '');
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(text()).then(
      () => (copy.textContent = 'Copied'),
      () => (copy.textContent = 'Copy failed'),
    );
  });
  return {
    el,
    update(n) {
      last = n;
      pre.textContent = lines(n).join('\n');
      el.dataset.snapHz = n.snapHz.toFixed(1);
      el.dataset.snapBytes = String(n.snapBytes);
      el.dataset.error = n.errorM.toFixed(3);
      el.dataset.errorP95 = n.errorP95M.toFixed(3);
      el.dataset.rtt = n.rttMs === null ? '' : String(Math.round(n.rttMs));
    },
    text,
    destroy: () => el.remove(),
  };
}

/** p95 of a list (0 when empty). */
export function p95(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * 0.95))]!;
}
