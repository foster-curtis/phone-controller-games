// The overview map (SPEC §6.7): one 2D renderer, shown in the TV's center (never the monkey) and
// in a corner of the monkey's phone (with the monkey-face icon). v2 (CTMR4): a pale tint per biome,
// the plaza, water, ramps, court floors, solid blocks, kiosks and the fountain as plain shapes,
// ledges as lines, slides as lanes with arrows showing their direction, the octagon wall, and keeper
// dots with a white outline. Colors and widths come from `OVERVIEW_STYLE` (the art boundary). Plain
// canvas: the shapes are drawn once into a base canvas, the dots every frame.
// CTMR4-fix-1 (C3 "colors more defined"): the tints at full strength, paths edged, solid blocks in
// their biome's accent with a dark edge, ledges, slides and the wall over a dark underline, arrows
// outlined, keeper dots ringed. Extra colors come from brand tokens (`DEFINE`), never literals.
import type { BiomeId, MapDef, Slide } from '../../content/maps/types';
import type { Vec2 } from '../sim/geom';
import type { ZooMap } from '../sim/map';
import { theme } from '../theme';
import { OVERVIEW_STYLE } from './boundary';

export interface OverviewOptions {
  showMonkey: boolean;
  /** CSS pixel height; width follows the map's aspect. */
  height: number;
  /** TV: semi-transparent and muted. */
  translucent: boolean;
}

/** One arrow on a slide lane every this many meters (at least one per slide). */
const ARROW_EVERY_M = 6;

/**
 * Definition colors and widths on top of `OVERVIEW_STYLE` (CTMR4-fix-1), from the brand kit's
 * `--zoo-*` and `--brand-ink` tokens: a dark edge under every line and shape, path edges, and the
 * biome accents the block-out puts on block tops (SPEC §12.8, `blockout/colors.ts`).
 */
const DEFINE = {
  edge: theme.color.brandInk.hex,
  pathEdge: theme.zoo.pathEdge.hex,
  waterEdge: theme.zoo.waterDeep.hex,
  accent: {
    jungle: theme.zoo.jungleAccent.hex,
    arctic: theme.zoo.arcticAccent.hex,
    desert: theme.zoo.desertAccent.hex,
    savannah: theme.zoo.savannahAccent.hex,
  } satisfies Record<BiomeId, string>,
  /** Path edge line, meters each side of the path. */
  pathEdgeM: 0.5,
  /** Dark outline round blocks, water, ramps and the fountain, meters. */
  outlineM: 0.35,
  /** Dark underline each side of ledges and slide lanes, meters. */
  underlineM: 0.3,
  /** Ledges drawn at least this wide, meters. */
  ledgeWidthM: 0.9,
  /** Dark ring round a keeper dot's white outline, CSS px. */
  dotRingPx: 1.5,
  /** White dot outline, CSS px. */
  dotOutlinePx: 2.5,
} as const;

export class OverviewMap {
  readonly canvas: HTMLCanvasElement;
  private readonly base: HTMLCanvasElement;
  private readonly scale: number;
  private readonly dpr: number;
  /** Arrows drawn on slides in the base layer (tests read it). */
  slideArrows = 0;

  constructor(
    private readonly map: ZooMap,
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
    this.drawBase();
  }

  private drawBase(): void {
    const g = this.base.getContext('2d')!;
    const st = OVERVIEW_STYLE;
    const s = this.scale;
    const def: MapDef = this.map.def;
    const tv = this.opts.translucent;
    const lineW = (m: number) => Math.max(m, st.minLineWidthM) * s;
    const outline = lineW(DEFINE.outlineM);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.fillStyle = tv ? st.background.tv : st.background.phone;
    g.fillRect(0, 0, this.base.width, this.base.height);

    // Ground inside the wall: biome tints (full strength), paths with a darker edge, the plaza,
    // court floors, ramps, water.
    g.save();
    this.path(g, def.wall.outline);
    g.clip();
    for (const b of def.biomes) {
      g.fillStyle = st.biomeTint[b.id];
      this.fillPoly(g, b.region);
    }
    g.strokeStyle = DEFINE.pathEdge;
    for (const p of def.paths) {
      g.lineWidth = (p.width + 2 * DEFINE.pathEdgeM) * s;
      this.stroke(g, p.centerline, p.closed);
    }
    // The path itself in its biome's tint, so the edge reads as two lines along it.
    for (const b of def.biomes) {
      g.save();
      this.path(g, b.region);
      g.clip();
      g.strokeStyle = st.biomeTint[b.id];
      for (const p of def.paths) {
        g.lineWidth = p.width * s;
        this.stroke(g, p.centerline, p.closed);
      }
      g.restore();
    }
    const plaza = st.plaza ?? theme.zoo.plaza.hex;
    g.fillStyle = plaza;
    g.strokeStyle = DEFINE.pathEdge;
    g.lineWidth = outline;
    g.beginPath();
    g.arc(def.plaza.center.x * s, def.plaza.center.z * s, def.plaza.radius * s, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    for (const b of def.blocks) {
      if (b.kind !== 'court') continue;
      g.fillStyle = plaza;
      g.strokeStyle = DEFINE.accent[b.biome];
      this.fillPoly(g, b.outline);
      g.stroke();
    }
    g.fillStyle = st.ramp;
    g.strokeStyle = DEFINE.pathEdge;
    for (const r of def.ramps) {
      this.fillPoly(g, r.region);
      g.stroke();
    }
    g.fillStyle = st.water;
    g.strokeStyle = DEFINE.waterEdge;
    for (const w of def.water) {
      this.fillPoly(g, w);
      g.stroke();
    }
    g.restore();

    // Everything you can't walk through: solid blocks and kiosks in their biome's accent (the
    // color of their tops in 3D), the fountain, each with a dark edge.
    g.strokeStyle = DEFINE.edge;
    g.lineWidth = outline;
    for (const b of def.blocks) {
      g.fillStyle = DEFINE.accent[b.biome];
      if (b.kind === 'solid') {
        this.fillPoly(g, b.outline);
        g.stroke();
      }
      for (const k of b.kiosks) {
        this.fillPoly(g, k);
        g.stroke();
      }
    }
    g.fillStyle = tv ? st.blocked.tv : st.blocked.phone;
    g.beginPath();
    g.arc(
      def.plaza.center.x * s,
      def.plaza.center.z * s,
      def.plaza.fountainRadius * s,
      0,
      Math.PI * 2,
    );
    g.fill();
    g.stroke();

    // Ledges as lines, slides as lanes with arrows, the wall round it all, each over a dark
    // underline so it reads on every tint.
    const ledgeW = Math.max(st.ledgeWidthM, DEFINE.ledgeWidthM);
    for (const l of def.ledges) {
      g.strokeStyle = DEFINE.edge;
      g.lineWidth = lineW(ledgeW + 2 * DEFINE.underlineM);
      this.stroke(g, l.line, false);
      g.strokeStyle = st.ledge;
      g.lineWidth = lineW(ledgeW);
      this.stroke(g, l.line, false);
    }
    for (const sl of def.slides) {
      g.strokeStyle = DEFINE.edge;
      g.lineWidth = lineW(sl.width + 2 * DEFINE.underlineM);
      this.stroke(g, sl.lane, false);
      g.strokeStyle = st.slide;
      g.lineWidth = lineW(sl.width);
      this.stroke(g, sl.lane, false);
      this.slideArrows += this.arrows(g, sl);
    }
    g.strokeStyle = DEFINE.edge;
    g.lineWidth = lineW(st.boundaryWidthM);
    this.stroke(g, def.wall.outline, true);
  }

  /** Arrowheads along a slide's lane pointing downhill; the last one at the bottom. */
  private arrows(g: CanvasRenderingContext2D, sl: Slide): number {
    const s = this.scale;
    const lane = sl.lane;
    let total = 0;
    for (let i = 1; i < lane.length; i++)
      total += Math.hypot(lane[i]!.x - lane[i - 1]!.x, lane[i]!.z - lane[i - 1]!.z);
    const count = Math.max(1, Math.round(total / ARROW_EVERY_M));
    const size = Math.max(sl.width * 1.1, 1.8) * s;
    g.fillStyle = OVERVIEW_STYLE.slideArrow;
    g.strokeStyle = DEFINE.edge;
    g.lineWidth = Math.max(1, size * 0.12);
    for (let n = 0; n < count; n++) {
      // Spread along the lane, the last one near the bottom.
      let at = ((n + 1) / count) * total * 0.92;
      for (let i = 1; i < lane.length; i++) {
        const a = lane[i - 1]!;
        const b = lane[i]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (at > len && i < lane.length - 1) {
          at -= len;
          continue;
        }
        const k = len > 1e-6 ? Math.min(1, at / len) : 0;
        const dx = (b.x - a.x) / (len || 1);
        const dz = (b.z - a.z) / (len || 1);
        const x = (a.x + (b.x - a.x) * k) * s;
        const z = (a.z + (b.z - a.z) * k) * s;
        g.beginPath();
        g.moveTo(x + dx * size * 0.6, z + dz * size * 0.6);
        g.lineTo(x - dx * size * 0.4 - dz * size * 0.5, z - dz * size * 0.4 + dx * size * 0.5);
        g.lineTo(x - dx * size * 0.4 + dz * size * 0.5, z - dz * size * 0.4 - dx * size * 0.5);
        g.closePath();
        g.fill();
        g.stroke();
        break;
      }
    }
    return count;
  }

  private path(g: CanvasRenderingContext2D, pts: readonly Vec2[]): void {
    const s = this.scale;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x * s, p.z * s) : g.moveTo(p.x * s, p.z * s)));
    g.closePath();
  }

  private fillPoly(g: CanvasRenderingContext2D, pts: readonly Vec2[]): void {
    this.path(g, pts);
    g.fill();
  }

  private stroke(g: CanvasRenderingContext2D, pts: readonly Vec2[], closed: boolean): void {
    if (pts.length < 2) return;
    const s = this.scale;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x * s, p.z * s) : g.moveTo(p.x * s, p.z * s)));
    if (closed) g.closePath();
    g.stroke();
  }

  draw(keepers: { pos: Vec2; color: string }[], monkey: Vec2 | null): void {
    const g = this.canvas.getContext('2d')!;
    const s = this.scale;
    const st = OVERVIEW_STYLE;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);
    const r = Math.max(st.dotRadiusM * s, st.dotMinPx * this.dpr);
    const ring = DEFINE.dotRingPx * this.dpr;
    const white = DEFINE.dotOutlinePx * this.dpr;
    for (const k of keepers) {
      // A thin dark ring, then the white outline, then the player color: reads on every tint.
      g.fillStyle = DEFINE.edge;
      g.beginPath();
      g.arc(k.pos.x * s, k.pos.z * s, r + white + ring, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = st.dotOutline;
      g.beginPath();
      g.arc(k.pos.x * s, k.pos.z * s, r + white, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = k.color;
      g.beginPath();
      g.arc(k.pos.x * s, k.pos.z * s, r, 0, Math.PI * 2);
      g.fill();
    }
    // The monkey only on the monkey's own map (§6.7): a monkey face about a keeper dot's size.
    if (monkey && this.opts.showMonkey)
      drawMonkeyFace(g, monkey.x * s, monkey.z * s, r * st.monkeyIconScale);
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
