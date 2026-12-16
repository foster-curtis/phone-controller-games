// Map viewer top-down canvas (BUILD_PLAN CTM8, CTMR0; SPEC §6.5–§6.7): biome tints, paths, blocks
// with names, static colliders, ramps, ledges, slides with arrows, the plaza, the wall, spawns and
// the walk body. A CTMR0 stub that keeps the page running on the v2 fixture; CTMR7 rebuilds it
// (height shading, junctions, map checks). Colors are brand tokens (`theme`, `OVERVIEW_STYLE`).
import { BALANCE } from '../content/balance';
import { OVERVIEW_STYLE } from '../shared/render/boundary';
import type { Shape, Vec2 } from '../shared/sim/geom';
import { font, theme } from '../shared/theme';
import type { MapStats } from './model';
import type { WalkBody } from './walk';

export interface DrawOptions {
  /** 5 m grid and scale bar. */
  grid: boolean;
  /** Block names. */
  labels: boolean;
}

export const DEFAULT_DRAW: DrawOptions = { grid: true, labels: true };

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

export function screenToWorld(t: ViewTransform, x: number, y: number): Vec2 {
  return { x: (x - t.ox) / t.scale, z: (y - t.oz) / t.scale };
}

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

function centroid(pts: readonly Vec2[]): Vec2 {
  let x = 0;
  let z = 0;
  for (const p of pts) {
    x += p.x;
    z += p.z;
  }
  return { x: x / Math.max(1, pts.length), z: z / Math.max(1, pts.length) };
}

function labelAt(
  g: CanvasRenderingContext2D,
  text: string,
  at: Vec2,
  px: number,
  color: string,
): void {
  g.font = `600 ${px}px ${font.sans}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = px * 0.28;
  g.lineJoin = 'round';
  g.strokeStyle = theme.color.brandPaper.hex;
  g.strokeText(text, at.x, at.z);
  g.fillStyle = color;
  g.fillText(text, at.x, at.z);
}

/** Draws the whole map. `cssW`×`cssH` is the canvas's CSS size; `dpr` its pixel ratio. */
export function drawMapView(
  g: CanvasRenderingContext2D,
  stats: MapStats,
  cssW: number,
  cssH: number,
  dpr: number,
  opts: DrawOptions,
  body: WalkBody | null,
): ViewTransform {
  const { map, def } = stats;
  const t = fitTransform(map.width, map.depth, cssW, cssH);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  g.fillStyle = theme.color.background.hex;
  g.fillRect(0, 0, cssW, cssH);

  g.save();
  g.translate(t.ox, t.oz);
  g.scale(t.scale, t.scale);
  const px = (cssPx: number) => cssPx / t.scale;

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

  // Ramps.
  g.fillStyle = OVERVIEW_STYLE.ramp;
  for (const r of def.ramps) {
    polyPath(g, r.region);
    g.fill();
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

  // Blocks: outlines; everything that blocks a body filled.
  g.lineWidth = px(1.5);
  g.strokeStyle = theme.color.brandInk.hex;
  for (const b of def.blocks) {
    polyPath(g, b.outline);
    g.stroke();
  }
  g.fillStyle = theme.zoo.stoneDark.hex;
  for (const s of map.colliders) fillShape(g, s);

  // Ledges.
  g.strokeStyle = OVERVIEW_STYLE.ledge;
  g.lineWidth = OVERVIEW_STYLE.ledgeWidthM;
  for (const l of def.ledges) {
    polyPath(g, l.line, false);
    g.stroke();
  }

  // Slides: the lane, then an arrow at the bottom pointing downhill.
  for (const s of def.slides) {
    g.strokeStyle = OVERVIEW_STYLE.slide;
    g.lineWidth = s.width;
    polyPath(g, [s.top, ...s.lane, s.bottom], false);
    g.stroke();
    const from = s.lane[s.lane.length - 1] ?? s.top;
    const dx = s.bottom.x - from.x;
    const dz = s.bottom.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    g.fillStyle = OVERVIEW_STYLE.slideArrow;
    g.beginPath();
    g.moveTo(s.bottom.x + ux * 0.8, s.bottom.z + uz * 0.8);
    g.lineTo(s.bottom.x - uz * 0.7, s.bottom.z + ux * 0.7);
    g.lineTo(s.bottom.x + uz * 0.7, s.bottom.z - ux * 0.7);
    g.closePath();
    g.fill();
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
    for (const b of def.blocks)
      labelAt(g, b.name, centroid(b.outline), px(12), theme.color.brandInk.hex);
  }

  // The walk body.
  if (body) {
    g.fillStyle = theme.players.cobalt.fill.hex;
    g.strokeStyle = theme.color.brandPaper.hex;
    g.lineWidth = px(2);
    g.beginPath();
    g.arc(body.pos.x, body.pos.z, BALANCE.keeperRadius, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(body.pos.x, body.pos.z);
    g.lineTo(body.pos.x + body.facing.x * 0.9, body.pos.z + body.facing.z * 0.9);
    g.stroke();
  }

  // Scale bar: 10 m.
  if (opts.grid) {
    g.strokeStyle = theme.color.brandPaper.hex;
    g.lineWidth = px(3);
    g.beginPath();
    g.moveTo(2, map.depth - 2);
    g.lineTo(12, map.depth - 2);
    g.stroke();
    labelAt(g, '10 m', { x: 7, z: map.depth - 3.4 }, px(11), theme.color.brandInk.hex);
  }
  g.restore();
  return t;
}
