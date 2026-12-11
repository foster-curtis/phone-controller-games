// The overview map (SPEC §6.7): one 2D renderer, shown in the TV's center (never the monkey) and
// in a corner of the monkey's phone (with the monkey-face icon). Gray shapes for everything you
// can't walk through, gates distinct from walls (open or closed), the boundary, keeper dots. Never
// vines. Plain canvas, no three.js: the build can share it with keeper-free pages.
import type { Vec2 } from '../sim/geom';
import {
  gateNormal,
  lineSegments,
  LINE_THICKNESS,
  GATE_WIDTH,
  type Layout,
  type ZooMap,
} from '../sim/map';
import { theme } from '../theme';

export interface OverviewOptions {
  showMonkey: boolean;
  /** CSS pixel height; width follows the map's aspect. */
  height: number;
  /** TV: semi-transparent gray. */
  translucent: boolean;
}

export class OverviewMap {
  readonly canvas: HTMLCanvasElement;
  private readonly base: HTMLCanvasElement;
  private readonly scale: number;
  private readonly dpr: number;

  constructor(
    private readonly map: ZooMap,
    layout: Layout,
    private readonly opts: OverviewOptions,
  ) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const h = opts.height;
    const w = (h * map.width) / map.depth;
    this.scale = (h / map.depth) * this.dpr;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.className = 'overview';
    this.base = document.createElement('canvas');
    this.base.width = this.canvas.width;
    this.base.height = this.canvas.height;
    this.drawBase(layout);
  }

  private drawBase(layout: Layout): void {
    const g = this.base.getContext('2d')!;
    const s = this.scale;
    const { map } = this;
    g.fillStyle = this.opts.translucent ? 'rgba(235,235,230,0.55)' : 'rgba(250,246,236,0.92)';
    g.fillRect(0, 0, this.base.width, this.base.height);
    const gray = this.opts.translucent ? 'rgba(90,90,90,0.75)' : '#8b8b8b';
    g.fillStyle = gray;
    for (const p of map.props) {
      const sh = p.shape;
      if (sh.type === 'rect')
        g.fillRect(sh.x0 * s, sh.z0 * s, (sh.x1 - sh.x0) * s, (sh.z1 - sh.z0) * s);
      else {
        g.beginPath();
        g.arc(sh.x * s, sh.z * s, sh.r * s, 0, Math.PI * 2);
        g.fill();
      }
    }
    for (const line of map.lines) {
      const t = Math.max(LINE_THICKNESS[line.kind], 0.45);
      for (const seg of lineSegments(map, line)) {
        const horizontal = seg.a.z === seg.b.z;
        const x0 = Math.min(seg.a.x, seg.b.x);
        const z0 = Math.min(seg.a.z, seg.b.z);
        if (horizontal)
          g.fillRect(x0 * s, (seg.a.z - t / 2) * s, Math.abs(seg.b.x - seg.a.x) * s, t * s);
        else g.fillRect((seg.a.x - t / 2) * s, z0 * s, t * s, Math.abs(seg.b.z - seg.a.z) * s);
      }
    }
    // Gate slots: unused ones are fence (gray); closed gates a bold red bar; open gates two green posts.
    for (const slot of map.gateSlots) {
      const state = layout.gates[slot.id];
      const n = gateNormal(slot);
      const along = { x: n.z, z: n.x };
      const half = GATE_WIDTH / 2;
      const a = { x: slot.center.x - along.x * half, z: slot.center.z - along.z * half };
      const b = { x: slot.center.x + along.x * half, z: slot.center.z + along.z * half };
      g.lineCap = 'butt';
      if (!state) {
        g.strokeStyle = gray;
        g.lineWidth = 0.45 * s;
        this.seg(g, a, b);
      } else if (state === 'closed') {
        g.strokeStyle = '#d8402f';
        g.lineWidth = 0.9 * s;
        this.seg(g, a, b);
      } else {
        g.fillStyle = '#3fae4a';
        for (const p of [a, b]) {
          g.beginPath();
          g.arc(p.x * s, p.z * s, 0.55 * s, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.strokeStyle = gray;
    g.lineWidth = 1.2 * s;
    g.strokeRect(0.6 * s, 0.6 * s, (map.width - 1.2) * s, (map.depth - 1.2) * s);
  }

  private seg(g: CanvasRenderingContext2D, a: Vec2, b: Vec2): void {
    g.beginPath();
    g.moveTo(a.x * this.scale, a.z * this.scale);
    g.lineTo(b.x * this.scale, b.z * this.scale);
    g.stroke();
  }

  draw(keepers: { pos: Vec2; color: string }[], monkey: Vec2 | null): void {
    const g = this.canvas.getContext('2d')!;
    const s = this.scale;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);
    const r = Math.max(1.1 * s, 4 * this.dpr);
    for (const k of keepers) {
      g.fillStyle = k.color;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5 * this.dpr;
      g.beginPath();
      g.arc(k.pos.x * s, k.pos.z * s, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // The monkey only on the monkey's own map (§6.7): a monkey face about a keeper dot's size.
    if (monkey && this.opts.showMonkey) drawMonkeyFace(g, monkey.x * s, monkey.z * s, r * 1.15);
  }
}

export function drawMonkeyFace(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = theme.monkey.fur.hex;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(x + s * r * 0.95, y - r * 0.1, r * 0.42, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = theme.monkey.face.hex;
  g.beginPath();
  g.ellipse(x, y + r * 0.18, r * 0.72, r * 0.62, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#222';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(x + s * r * 0.3, y - r * 0.05, r * 0.13, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = theme.monkey.mouth.hex;
  g.lineWidth = Math.max(1, r * 0.12);
  g.beginPath();
  g.arc(x, y + r * 0.25, r * 0.3, 0.2, Math.PI - 0.2);
  g.stroke();
}
