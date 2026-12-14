// Map viewer top-down canvas (BUILD_PLAN CTM8, SPEC §6.5–§6.7): walkable space, blocked shapes,
// gates by state, vine slots and trunks, landmarks with names and loops, the enclosure and its
// door, spawns, and the walk body. Colors are the brand zoo tokens (`theme`), never literals.
import { BALANCE } from '../content/balance';
import type { Shape, Vec2 } from '../shared/sim/geom';
import {
  gateNormal,
  GATE_WIDTH,
  lineSegments,
  LINE_THICKNESS,
  VINE_TRUNK_RADIUS,
  vineTrunks,
  type PropKind,
} from '../shared/sim/map';
import { CELL } from '../shared/sim/nav';
import { font, theme } from '../shared/theme';
import type { RollView } from './model';
import type { WalkBody } from './walk';

export interface DrawOptions {
  /** 5 m grid and scale bar. */
  grid: boolean;
  /** Tint ground a keeper's body cannot stand on (gaps too tight, closed gates, trunks). */
  walkArea: boolean;
  /** Landmark names, gate ids and loop notes. */
  labels: boolean;
  /** Candidate vine slots (dashed); the roll's vines are always drawn. */
  vineSlots: boolean;
}

export const DEFAULT_DRAW: DrawOptions = {
  grid: true,
  walkArea: true,
  labels: true,
  vineSlots: true,
};

const KIND_COLOR: Record<PropKind, string> = {
  giftShop: theme.zoo.giftShop.hex,
  snackStand: theme.zoo.snackStand.hex,
  fountain: theme.zoo.waterDeep.hex,
  aviary: theme.zoo.aviary.hex,
  pond: theme.zoo.water.hex,
  tree: theme.zoo.foliage.hex,
  planter: theme.zoo.foliageDark.hex,
  rock: theme.zoo.stoneDark.hex,
  barrels: theme.zoo.wood.hex,
};

const LINE_COLOR = {
  hedge: theme.zoo.hedge.hex,
  wall: theme.zoo.stoneDark.hex,
  fence: theme.zoo.wood.hex,
} as const;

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

function fillShape(g: CanvasRenderingContext2D, s: Shape): void {
  if (s.type === 'rect') g.fillRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
  else {
    g.beginPath();
    g.arc(s.x, s.z, s.r, 0, Math.PI * 2);
    g.fill();
  }
}

function strokeShape(g: CanvasRenderingContext2D, s: Shape): void {
  if (s.type === 'rect') g.strokeRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
  else {
    g.beginPath();
    g.arc(s.x, s.z, s.r, 0, Math.PI * 2);
    g.stroke();
  }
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

function shapeCenter(s: Shape): Vec2 {
  return s.type === 'circle' ? { x: s.x, z: s.z } : { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 };
}

/** Draws the whole map for a roll. `cssW`×`cssH` is the canvas's CSS size; `dpr` its pixel ratio. */
export function drawMapView(
  g: CanvasRenderingContext2D,
  roll: RollView,
  cssW: number,
  cssH: number,
  dpr: number,
  opts: DrawOptions,
  body: WalkBody | null,
): ViewTransform {
  const { map, def } = roll.stats;
  const t = fitTransform(map.width, map.depth, cssW, cssH);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  g.fillStyle = theme.color.background.hex;
  g.fillRect(0, 0, cssW, cssH);

  g.save();
  g.translate(t.ox, t.oz);
  g.scale(t.scale, t.scale);
  const px = (cssPx: number) => cssPx / t.scale;

  // Ground.
  g.fillStyle = theme.zoo.sand.hex;
  g.fillRect(0, 0, map.width, map.depth);

  // Walkable space: where a keeper's body can stand; the rest is shaded.
  if (opts.walkArea) {
    g.fillStyle = theme.zoo.grass.hex;
    const { grid } = roll;
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (grid.free[r * grid.cols + c]) g.fillRect(c * CELL, r * CELL, CELL + 0.01, CELL + 0.01);
      }
    }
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

  // Lines (boundary hedge, walls, fences) with the gate and door gaps cut out.
  for (const line of map.lines) {
    g.fillStyle = LINE_COLOR[line.kind];
    const th = LINE_THICKNESS[line.kind];
    for (const seg of lineSegments(map, line)) {
      const x0 = Math.min(seg.a.x, seg.b.x);
      const z0 = Math.min(seg.a.z, seg.b.z);
      if (seg.a.z === seg.b.z) g.fillRect(x0, seg.a.z - th / 2, Math.abs(seg.b.x - seg.a.x), th);
      else g.fillRect(seg.a.x - th / 2, z0, th, Math.abs(seg.b.z - seg.a.z));
    }
  }

  // Props, then landmarks (blockers with their kind's color).
  for (const p of def.props) {
    g.fillStyle = KIND_COLOR[p.kind];
    fillShape(g, p.shape);
  }
  g.lineWidth = px(1.5);
  g.strokeStyle = theme.color.brandInk.hex;
  for (const l of def.landmarks) {
    g.fillStyle = KIND_COLOR[l.kind];
    fillShape(g, l.shape);
    strokeShape(g, l.shape);
  }

  // Enclosure: its floor, a padlock outline, the door and the keepers' spots.
  const e = def.enclosure;
  g.setLineDash([px(6), px(4)]);
  g.strokeStyle = theme.zoo.padlock.hex;
  g.lineWidth = px(2);
  g.strokeRect(
    e.area.x0 + 0.4,
    e.area.z0 + 0.4,
    e.area.x1 - e.area.x0 - 0.8,
    e.area.z1 - e.area.z0 - 0.8,
  );
  g.setLineDash([]);
  g.fillStyle = theme.zoo.padlock.hex;
  const dw = 2.6 / 2;
  if (e.doorAxis === 'x') g.fillRect(e.door.x - dw, e.door.z - 0.35, 2 * dw, 0.7);
  else g.fillRect(e.door.x - 0.35, e.door.z - dw, 0.7, 2 * dw);
  g.fillStyle = theme.color.brandInk.hex;
  for (const k of e.keeperSpawns) {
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

  // Vine slots: candidates dashed, this roll's vines solid with their trunks.
  const filled = new Set(roll.layout.vines);
  if (opts.vineSlots) {
    g.setLineDash([px(5), px(4)]);
    g.strokeStyle = theme.zoo.vine.hex;
    g.globalAlpha = 0.6;
    g.lineWidth = px(1.5);
    for (const s of def.vineSlots) {
      if (filled.has(s.id)) continue;
      g.beginPath();
      g.moveTo(s.a.x, s.a.z);
      g.lineTo(s.b.x, s.b.z);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.setLineDash([]);
  }
  for (const s of def.vineSlots) {
    if (!filled.has(s.id)) continue;
    g.strokeStyle = theme.zoo.vine.hex;
    g.lineWidth = px(3.5);
    g.beginPath();
    g.moveTo(s.a.x, s.a.z);
    g.lineTo(s.b.x, s.b.z);
    g.stroke();
    g.fillStyle = theme.zoo.vineLight.hex;
    for (const end of [s.a, s.b]) {
      g.beginPath();
      g.arc(end.x, end.z, 0.45, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = theme.zoo.trunk.hex;
    for (const tr of vineTrunks(s)) {
      g.beginPath();
      g.arc(tr.x, tr.z, Math.max(VINE_TRUNK_RADIUS, px(3)), 0, Math.PI * 2);
      g.fill();
    }
  }

  // Gates by state: closed a heavy red bar, open two green posts.
  for (const slot of map.gateSlots) {
    const state = roll.layout.gates[slot.id];
    const n = gateNormal(slot);
    const along = { x: n.z, z: n.x };
    const half = GATE_WIDTH / 2;
    const a = { x: slot.center.x - along.x * half, z: slot.center.z - along.z * half };
    const b = { x: slot.center.x + along.x * half, z: slot.center.z + along.z * half };
    if (state === 'closed') {
      g.strokeStyle = theme.color.danger.hex;
      g.lineWidth = 0.9;
      g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(a.x, a.z);
      g.lineTo(b.x, b.z);
      g.stroke();
    } else {
      g.fillStyle = theme.color.success.hex;
      for (const p of [a, b]) {
        g.beginPath();
        g.arc(p.x, p.z, 0.45, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (opts.labels)
      labelAt(
        g,
        slot.id,
        { x: slot.center.x, z: slot.center.z - 1.1 },
        px(10),
        theme.color.brandInk.hex,
      );
  }

  // Labels: landmark names (with this roll's loop note), the enclosure.
  if (opts.labels) {
    const note = (id: string): string => {
      const band = roll.bands.get(id);
      return band === undefined ? '' : band === null ? '  no loop' : '';
    };
    for (const l of def.landmarks) {
      labelAt(g, l.name + note(l.id), shapeCenter(l.shape), px(12), theme.color.brandInk.hex);
    }
    labelAt(
      g,
      'Enclosure',
      { x: (e.area.x0 + e.area.x1) / 2, z: e.area.z0 + 1.2 },
      px(12),
      theme.color.brandInk.hex,
    );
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
