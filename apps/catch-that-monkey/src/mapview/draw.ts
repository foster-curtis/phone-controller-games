// Map viewer top-down canvas (BUILD_PLAN CTM8, CTMR0, CTMR7; SPEC §6.5–§6.7, §12.7): biome tints,
// height shading, paths with ring labels, blocks (solid ones in their biome's accent, courts dashed)
// with readable names and floor heights, ramps with uphill chevrons, ledges with teeth on the low
// side, slides with downhill arrows and their heights, junction dots, plaza, water, wall, spawns and
// the walk body. Colors are brand tokens (`theme`, `OVERVIEW_STYLE`), never literals.
import { BALANCE } from '../content/balance';
import type { BiomeId, MapDef } from '../content/maps';
import { OVERVIEW_STYLE } from '../shared/render/boundary';
import { heightAt, type Shape, type Vec2 } from '../shared/sim/geom';
import { slideDir } from '../shared/sim/slides';
import { font, theme } from '../shared/theme';
import type { MapStats } from './model';
import type { WalkView } from './walk';

export interface DrawOptions {
  /** 5 m grid and scale bar. */
  grid: boolean;
  /** Block names and heights, ring and plaza labels. */
  labels: boolean;
  /** Ground height shading (darker is higher). */
  heights: boolean;
  /** Junction dots. */
  junctions: boolean;
}

export const DEFAULT_DRAW: DrawOptions = {
  grid: false,
  labels: true,
  heights: true,
  junctions: true,
};

/** Zoom and pan: the map point at the middle of the canvas, and the zoom over "fit". */
export interface ViewState {
  zoom: number;
  cx: number;
  cz: number;
}

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;

export function initialView(mapW: number, mapD: number): ViewState {
  return { zoom: 1, cx: mapW / 2, cz: mapD / 2 };
}

export interface ViewTransform {
  /** CSS px per meter. */
  scale: number;
  /** Map origin in CSS px. */
  ox: number;
  oz: number;
}

/** Fits the map into `w`×`h` CSS px with a small margin. */
export function fitTransform(mapW: number, mapD: number, w: number, h: number): ViewTransform {
  const margin = theme.space[2];
  const scale = Math.max(1, Math.min((w - 2 * margin) / mapW, (h - 2 * margin) / mapD));
  return { scale, ox: (w - mapW * scale) / 2, oz: (h - mapD * scale) / 2 };
}

/** The fit transform with the view's zoom and pan applied. */
export function viewTransform(
  mapW: number,
  mapD: number,
  w: number,
  h: number,
  view: ViewState,
): ViewTransform {
  const fit = fitTransform(mapW, mapD, w, h);
  const scale = fit.scale * view.zoom;
  return { scale, ox: w / 2 - view.cx * scale, oz: h / 2 - view.cz * scale };
}

export function screenToWorld(t: ViewTransform, x: number, y: number): Vec2 {
  return { x: (x - t.ox) / t.scale, z: (y - t.oz) / t.scale };
}

// ---- Height shading ----

/** Samples per meter of the height raster. */
const GRID_PER_M = 2;

/** Ground height on a regular grid over the map (row-major, z then x), for the shading. */
export function heightGrid(def: MapDef): { w: number; h: number; data: Float32Array } {
  const w = Math.ceil(def.across * GRID_PER_M);
  const h = w;
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      data[j * w + i] = heightAt(def, (i + 0.5) / GRID_PER_M, (j + 0.5) / GRID_PER_M);
  return { w, h, data };
}

const shadeCache = new Map<string, HTMLCanvasElement>();

/** A canvas holding the height shading (ink, more opaque where higher), built once per map. */
function shadeLayer(stats: MapStats): HTMLCanvasElement {
  const hit = shadeCache.get(stats.def.id);
  if (hit) return hit;
  const { w, h, data } = heightGrid(stats.def);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cg = c.getContext('2d')!;
  const img = cg.createImageData(w, h);
  const ink = theme.color.brandInk.num;
  const top = Math.max(1e-6, stats.size.maxHeight);
  for (let k = 0; k < data.length; k++) {
    img.data[k * 4] = (ink >> 16) & 255;
    img.data[k * 4 + 1] = (ink >> 8) & 255;
    img.data[k * 4 + 2] = ink & 255;
    img.data[k * 4 + 3] = Math.round(255 * 0.42 * (data[k]! / top));
  }
  cg.putImageData(img, 0, 0);
  shadeCache.set(stats.def.id, c);
  return c;
}

// ---- Legend (also the panel's) ----

export interface LegendItem {
  id: string;
  label: string;
  /** CSS color of the swatch. */
  color: string;
  kind: 'fill' | 'line' | 'dot' | 'arrow' | 'dash';
}

export function legendItems(): LegendItem[] {
  const z = theme.zoo;
  return [
    { id: 'jungle', label: 'jungle ground', color: OVERVIEW_STYLE.biomeTint.jungle, kind: 'fill' },
    { id: 'arctic', label: 'arctic ground', color: OVERVIEW_STYLE.biomeTint.arctic, kind: 'fill' },
    { id: 'desert', label: 'desert ground', color: OVERVIEW_STYLE.biomeTint.desert, kind: 'fill' },
    {
      id: 'savannah',
      label: 'savannah ground',
      color: OVERVIEW_STYLE.biomeTint.savannah,
      kind: 'fill',
    },
    { id: 'path', label: 'path', color: z.path.hex, kind: 'fill' },
    { id: 'solid', label: 'solid block (biome accent)', color: z.jungleAccent.hex, kind: 'fill' },
    { id: 'court', label: 'court (open, dashed)', color: z.plaza.hex, kind: 'dash' },
    { id: 'water', label: 'water', color: OVERVIEW_STYLE.water, kind: 'fill' },
    { id: 'ramp', label: 'ramp (chevrons point uphill)', color: OVERVIEW_STYLE.ramp, kind: 'fill' },
    {
      id: 'ledge',
      label: 'ledge (teeth on the low side)',
      color: OVERVIEW_STYLE.ledge,
      kind: 'line',
    },
    {
      id: 'slide',
      label: 'slide (arrows point downhill)',
      color: OVERVIEW_STYLE.slide,
      kind: 'arrow',
    },
    { id: 'junction', label: 'junction', color: theme.color.brandInk.hex, kind: 'dot' },
    { id: 'monkey', label: 'monkey start', color: theme.monkey.fur.hex, kind: 'dot' },
    { id: 'keeper', label: 'keeper start', color: theme.color.brandInk.hex, kind: 'dot' },
  ];
}

// ---- Drawing helpers ----

function polyPath(g: CanvasRenderingContext2D, pts: readonly Vec2[], close = true): void {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
  if (close) g.closePath();
}

function fillShape(g: CanvasRenderingContext2D, s: Shape): void {
  if (s.type === 'rect') g.fillRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
  else if (s.type === 'circle') {
    g.beginPath();
    g.arc(s.x, s.z, s.r, 0, Math.PI * 2);
    g.fill();
  } else {
    polyPath(g, s.pts);
    g.fill();
  }
}

/** Area centroid of a simple polygon (falls back to the vertex mean for a degenerate one). */
export function polyCentroid(pts: readonly Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const f = p.x * q.z - q.x * p.z;
    a += f;
    cx += (p.x + q.x) * f;
    cz += (p.z + q.z) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(1, pts.length);
    return { x: pts.reduce((s, p) => s + p.x, 0) / n, z: pts.reduce((s, p) => s + p.z, 0) / n };
  }
  return { x: cx / (3 * a), z: cz / (3 * a) };
}

function labelAt(
  g: CanvasRenderingContext2D,
  text: string,
  at: Vec2,
  px: number,
  color: string,
  weight = 600,
): void {
  g.font = `${weight} ${px}px ${font.sans}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = px * 0.3;
  g.lineJoin = 'round';
  g.strokeStyle = theme.color.brandPaper.hex;
  g.strokeText(text, at.x, at.z);
  g.fillStyle = color;
  g.fillText(text, at.x, at.z);
}

const accentOf = (b: BiomeId): string => theme.zoo[`${b}Accent` as const].hex;

/** A triangle at `at` pointing along unit `d`, `size` meters long. */
function arrowHead(g: CanvasRenderingContext2D, at: Vec2, d: Vec2, size: number): void {
  g.beginPath();
  g.moveTo(at.x + d.x * size, at.z + d.z * size);
  g.lineTo(at.x - d.z * size * 0.7 - d.x * size * 0.4, at.z + d.x * size * 0.7 - d.z * size * 0.4);
  g.lineTo(at.x + d.z * size * 0.7 - d.x * size * 0.4, at.z - d.x * size * 0.7 - d.z * size * 0.4);
  g.closePath();
  g.fill();
}

/** Points along a polyline every `step` meters with the unit direction there. */
function alongLine(pts: readonly Vec2[], step: number): { p: Vec2; d: Vec2 }[] {
  const out: { p: Vec2; d: Vec2 }[] = [];
  let next = step / 2;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 1e-9) continue;
    const d = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
    for (; next <= acc + l; next += step) {
      const s = next - acc;
      out.push({ p: { x: a.x + d.x * s, z: a.z + d.z * s }, d });
    }
    acc += l;
  }
  return out;
}

const fmtH = (h: number): string =>
  h === 0 ? '0 m' : `+${Number.isInteger(h) ? h : h.toFixed(1)} m`;

/** Draws the whole map. `cssW`×`cssH` is the canvas's CSS size; `dpr` its pixel ratio. */
export function drawMapView(
  g: CanvasRenderingContext2D,
  stats: MapStats,
  cssW: number,
  cssH: number,
  dpr: number,
  opts: DrawOptions,
  body: WalkView | null,
  view: ViewState = initialView(stats.map.width, stats.map.depth),
): ViewTransform {
  const { map, def } = stats;
  const t = viewTransform(map.width, map.depth, cssW, cssH, view);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  g.fillStyle = theme.color.background.hex;
  g.fillRect(0, 0, cssW, cssH);

  g.save();
  g.translate(t.ox, t.oz);
  g.scale(t.scale, t.scale);
  const px = (cssPx: number) => cssPx / t.scale;
  const textPx = Math.max(11, Math.min(18, t.scale * 2.4));

  // Ground, then each biome's tint.
  g.fillStyle = theme.zoo.sand.hex;
  g.fillRect(0, 0, map.width, map.depth);
  for (const b of def.biomes) {
    g.fillStyle = OVERVIEW_STYLE.biomeTint[b.id];
    polyPath(g, b.region);
    g.fill();
  }

  // Paths as wide strokes along their centerlines.
  g.strokeStyle = theme.zoo.path.hex;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const p of def.paths) {
    g.lineWidth = p.width;
    polyPath(g, p.centerline, p.closed);
    g.stroke();
  }

  // Plaza and water.
  g.fillStyle = theme.zoo.path.hex;
  g.beginPath();
  g.arc(def.plaza.center.x, def.plaza.center.z, def.plaza.radius, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = OVERVIEW_STYLE.water;
  for (const w of def.water) {
    polyPath(g, w);
    g.fill();
  }

  // Height shading: darker is higher (ramps blend, as `heightAt` does).
  if (opts.heights && typeof document !== 'undefined') {
    g.imageSmoothingEnabled = false;
    g.drawImage(shadeLayer(stats), 0, 0, map.width, map.depth);
  }

  // Ramps: the region, with chevrons pointing uphill.
  g.fillStyle = OVERVIEW_STYLE.ramp;
  g.globalAlpha = 0.7;
  for (const r of def.ramps) {
    polyPath(g, r.region);
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = theme.color.brandInk.hex;
  g.lineWidth = px(1);
  for (const r of def.ramps) {
    polyPath(g, r.region);
    g.stroke();
    const up = r.to.h >= r.from.h ? [r.from.at, r.to.at] : [r.to.at, r.from.at];
    g.fillStyle = theme.color.brandInk.hex;
    for (const { p, d } of alongLine(up, 1.8)) arrowHead(g, p, d, 0.6);
  }

  if (opts.grid) {
    g.strokeStyle = theme.zoo.pathEdge.hex;
    g.globalAlpha = 0.45;
    g.lineWidth = px(1);
    g.beginPath();
    for (let x = 5; x < map.width; x += 5) {
      g.moveTo(x, 0);
      g.lineTo(x, map.depth);
    }
    for (let z = 5; z < map.depth; z += 5) {
      g.moveTo(0, z);
      g.lineTo(map.width, z);
    }
    g.stroke();
    g.globalAlpha = 1;
  }

  // Everything that blocks a body, then solid blocks in their biome's accent, courts dashed.
  g.fillStyle = theme.zoo.stoneDark.hex;
  for (const s of map.colliders) fillShape(g, s);
  for (const b of def.blocks) {
    polyPath(g, b.outline);
    if (b.kind === 'solid') {
      g.fillStyle = accentOf(b.biome);
      g.globalAlpha = 0.8;
      g.fill();
      g.globalAlpha = 1;
      g.setLineDash([]);
    } else g.setLineDash([px(5), px(3)]);
    g.lineWidth = px(1.5);
    g.strokeStyle = theme.color.brandInk.hex;
    g.stroke();
  }
  g.setLineDash([]);
  g.fillStyle = theme.zoo.stoneDark.hex;
  for (const b of def.blocks) {
    for (const k of b.kiosks) {
      polyPath(g, k);
      g.fill();
    }
  }

  // Ledges: a thick line with teeth toward the low side.
  g.strokeStyle = OVERVIEW_STYLE.ledge;
  g.lineWidth = Math.max(OVERVIEW_STYLE.ledgeWidthM, px(3));
  g.lineCap = 'butt';
  for (const l of def.ledges) {
    polyPath(g, l.line, false);
    g.stroke();
  }
  g.lineWidth = px(1.5);
  for (const l of def.ledges) {
    g.beginPath();
    for (const { p, d } of alongLine(l.line, 1.4)) {
      let n = { x: -d.z, z: d.x };
      if (
        heightAt(map, p.x + n.x * 0.6, p.z + n.z * 0.6) >
        heightAt(map, p.x - n.x * 0.6, p.z - n.z * 0.6)
      )
        n = { x: -n.x, z: -n.z };
      g.moveTo(p.x, p.z);
      g.lineTo(p.x + n.x * 0.7, p.z + n.z * 0.7);
    }
    g.stroke();
  }

  // Slides: the lane, arrows every 2.5 m pointing downhill, the heights at the top.
  g.lineCap = 'round';
  for (const s of def.slides) {
    const lane = [s.top, ...s.lane, s.bottom];
    g.strokeStyle = OVERVIEW_STYLE.slide;
    g.lineWidth = s.width;
    polyPath(g, lane, false);
    g.stroke();
    g.fillStyle = OVERVIEW_STYLE.slideArrow;
    for (const { p, d } of alongLine(lane, 2.5)) arrowHead(g, p, d, 0.7);
  }

  // Junction dots.
  if (opts.junctions) {
    g.fillStyle = theme.color.brandInk.hex;
    g.strokeStyle = theme.color.brandPaper.hex;
    g.lineWidth = px(1);
    for (const j of stats.junctions) {
      g.beginPath();
      g.arc(j.x, j.z, px(3.5), 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }

  // Spawns: keepers on the plaza, the monkey.
  g.fillStyle = theme.color.brandInk.hex;
  for (const k of def.keeperSpawns) {
    g.beginPath();
    g.arc(k.x, k.z, BALANCE.keeperRadius * 0.55, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = theme.monkey.fur.hex;
  g.strokeStyle = theme.color.brandPaper.hex;
  g.lineWidth = px(1.5);
  g.beginPath();
  g.arc(def.monkeySpawn.x, def.monkeySpawn.z, BALANCE.monkeyRadius, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  if (opts.labels) {
    for (const b of def.blocks) {
      const c = polyCentroid(b.outline);
      labelAt(
        g,
        b.name,
        { x: c.x, z: c.z - px(textPx * 0.4) },
        px(textPx),
        theme.color.brandInk.hex,
      );
      labelAt(
        g,
        fmtH(b.floorHeight),
        { x: c.x, z: c.z + px(textPx * 0.75) },
        px(textPx * 0.8),
        theme.color.brandInk.hex,
        400,
      );
    }
    for (const r of def.rings) {
      const at = { x: def.center.x, z: def.center.z - r.radius };
      labelAt(
        g,
        `ring ${r.index} · r ${r.radius} m · ${fmtH(r.height)}`,
        at,
        px(textPx * 0.8),
        theme.color.brandInk.hex,
        400,
      );
    }
    labelAt(
      g,
      `plaza ${fmtH(def.plaza.height)}`,
      { x: def.center.x, z: def.center.z + def.plaza.fountainRadius + 1.6 },
      px(textPx * 0.8),
      theme.color.brandInk.hex,
      400,
    );
    for (const s of def.slides) {
      // Beside the lane's middle, so it never sits on a block name.
      const mid = { x: (s.top.x + s.bottom.x) / 2, z: (s.top.z + s.bottom.z) / 2 };
      const d = slideDir(s);
      labelAt(
        g,
        `${fmtH(s.fromH)} → ${fmtH(s.toH)}`,
        { x: mid.x - d.z * 2.2, z: mid.z + d.x * 2.2 },
        px(textPx * 0.7),
        theme.color.brandInk.hex,
        400,
      );
    }
  }

  // The walk body, with its height.
  if (body) {
    g.fillStyle = theme.players.cobalt.fill.hex;
    g.strokeStyle = theme.color.brandPaper.hex;
    g.lineWidth = px(2);
    g.beginPath();
    g.arc(body.x, body.z, BALANCE.monkeyRadius, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(body.x, body.z);
    g.lineTo(body.x + body.facing.x * 0.9, body.z + body.facing.z * 0.9);
    g.stroke();
    labelAt(g, fmtH(body.y), { x: body.x, z: body.z - 1.4 }, px(12), theme.color.brandInk.hex);
  }

  // Scale bar: 10 m.
  g.restore();
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.strokeStyle = theme.color.brandInk.hex;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(16, cssH - 16);
  g.lineTo(16 + 10 * t.scale, cssH - 16);
  g.stroke();
  labelAt(g, '10 m', { x: 16 + 5 * t.scale, z: cssH - 28 }, 12, theme.color.brandInk.hex);
  g.restore();
  return t;
}
