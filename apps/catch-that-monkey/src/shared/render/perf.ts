// Measuring (`?hud=1`, `?bench=1`): frame times from requestAnimationFrame deltas, draw calls and
// triangles summed over every viewport rendered in a frame, the pixel ratio in use and the GPU
// string. The bench card is readable on a phone without dev tools.
import type * as THREE from 'three';

export function gpuString(renderer: THREE.WebGLRenderer): string {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return String(r ?? 'unknown');
}

function pct(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]!;
}

export interface FrameStats {
  frames: number;
  fps: number;
  median: number;
  p95: number;
  p99: number;
  max: number;
  over33: number;
  calls: number;
  triangles: number;
}

export class FrameMeter {
  private times: number[] = [];
  private calls = 0;
  private tris = 0;
  private last = -1;

  constructor(private readonly keep = Infinity) {}

  /** Call once per rAF with its timestamp, after rendering, with this frame's draw stats. */
  frame(now: number, calls: number, triangles: number): void {
    if (this.last >= 0) {
      this.times.push(now - this.last);
      if (this.times.length > this.keep) this.times.shift();
    }
    this.last = now;
    this.calls = calls;
    this.tris = triangles;
  }

  reset(): void {
    this.times = [];
    this.last = -1;
  }

  stats(): FrameStats {
    const sorted = this.times.slice().sort((a, b) => a - b);
    const total = this.times.reduce((a, b) => a + b, 0);
    return {
      frames: this.times.length,
      fps: total > 0 ? (this.times.length * 1000) / total : 0,
      median: pct(sorted, 0.5),
      p95: pct(sorted, 0.95),
      p99: pct(sorted, 0.99),
      max: sorted[sorted.length - 1] ?? 0,
      over33: this.times.filter((t) => t > 33.4).length,
      calls: this.calls,
      triangles: this.tris,
    };
  }
}

export class Hud {
  readonly el: HTMLDivElement;
  private readonly meter = new FrameMeter(180);
  private nextPaint = 0;

  constructor(
    private readonly lines: () => string[],
    parent: HTMLElement = document.body,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    parent.appendChild(this.el);
  }

  frame(now: number, calls: number, triangles: number): void {
    this.meter.frame(now, calls, triangles);
    if (now < this.nextPaint) return;
    this.nextPaint = now + 400;
    const s = this.meter.stats();
    this.el.textContent = [
      `FPS ${s.fps.toFixed(0)}  median ${s.median.toFixed(1)} ms  p95 ${s.p95.toFixed(1)} ms`,
      `draw calls ${s.calls}  triangles ${(s.triangles / 1000).toFixed(1)}k`,
      ...this.lines(),
    ].join('\n');
  }
}

export interface BenchInfo {
  page: string;
  settings: string;
  viewport: string;
  gpu: string;
  extra: string[];
}

export function showBenchCard(stats: FrameStats, info: BenchInfo): HTMLDivElement {
  const verdict = stats.p95 <= 20 ? 'smooth' : stats.p95 <= 34 ? 'playable, some drops' : 'janky';
  const rows: [string, string][] = [
    ['Page', info.page],
    ['Average FPS', stats.fps.toFixed(1)],
    ['Frame time median', `${stats.median.toFixed(1)} ms`],
    ['Frame time p95', `${stats.p95.toFixed(1)} ms`],
    ['Frame time p99', `${stats.p99.toFixed(1)} ms`],
    ['Worst frame', `${stats.max.toFixed(0)} ms`],
    ['Frames over 33 ms', `${stats.over33} of ${stats.frames}`],
    ['Draw calls / frame', String(stats.calls)],
    ['Triangles / frame', `${(stats.triangles / 1000).toFixed(1)}k`],
    ['Viewport', info.viewport],
    ['Settings', info.settings],
    ['GPU', info.gpu],
    ...info.extra.map((e): [string, string] => ['', e]),
  ];
  const card = document.createElement('div');
  card.className = 'bench-card';
  card.innerHTML = `<h2>Bench: ${verdict}</h2><table>${rows
    .map(([k, v]) => `<tr><th>${k}</th><td>${v.replace(/</g, '&lt;')}</td></tr>`)
    .join(
      '',
    )}</table><div class="bench-actions"><button data-act="copy">Copy</button><button data-act="again">Run again</button></div>`;
  const text = rows.map(([k, v]) => (k ? `${k}: ${v}` : v)).join('\n');
  card.querySelector<HTMLButtonElement>('[data-act=copy]')!.onclick = () => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };
  card.querySelector<HTMLButtonElement>('[data-act=again]')!.onclick = () => location.reload();
  card.dataset.summary = text;
  document.body.appendChild(card);
  return card;
}
