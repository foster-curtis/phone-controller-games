// The v2 fixture map (BUILD_PLAN CTMR0; SPEC §6.5, §12.7): a small hand-made `MapDef` v2 with a
// plaza, one low ring, one raised ring, one ramp, one ledge, one slide and two blocks. Debug only
// (`?map=fixture`); it fills the registry for every keeper count until CTMR1's generated zoos land,
// and the sim, viewer and renderer tests run on it. Not a design: the real layout is CTMR1's.
//
// Radially from the plaza center: plaza 0–9 m (flat, fountain in the middle), ring 1 path 9–13 m
// (ground), row 1 13–21 m (ground: a solid block in the west, a shop court in the east), the ledge
// at 21 m, ring 2 path 21–25 m (one step up), the wall just outside. The ramp climbs row 1 on the
// north avenue; the slide runs down from ring 2 to ring 1 on the south.
import type { Vec2 } from '../../shared/sim/geom';
import type { MapDef } from './types';

const ACROSS = 54;
const C: Vec2 = { x: ACROSS / 2, z: ACROSS / 2 };
const STEP = 1;
/** Ring centerlines and the row band (meters from C). */
const RING1 = 11;
const RING2 = 23;
const ROW_IN = 13;
const LEDGE_R = 21;
const WALL_APOTHEM = 26.5;

const deg = (d: number): number => (d * Math.PI) / 180;
/** The point at radius r, angle a (degrees; 0 = east, 90 = south since z grows south). */
const at = (r: number, a: number): Vec2 => ({
  x: C.x + Math.cos(deg(a)) * r,
  z: C.z + Math.sin(deg(a)) * r,
});
/** An arc of points from angle a0 to a1 (degrees) every `step` degrees, ends included. */
function arc(r: number, a0: number, a1: number, step = 10): Vec2[] {
  const n = Math.max(1, Math.round(Math.abs(a1 - a0) / step));
  return Array.from({ length: n + 1 }, (_, i) => at(r, a0 + ((a1 - a0) * i) / n));
}
/** The ring sector between radii r0 < r1 and angles a0 < a1. */
const sector = (r0: number, r1: number, a0: number, a1: number): Vec2[] => [
  ...arc(r1, a0, a1),
  ...arc(r0, a1, a0),
];
const ring = (r: number, n = 24): Vec2[] => arc(r, 0, 360 - 360 / n, 360 / n);
/** The octagon with its flats facing north, east, south and west. */
const octagon = (apothem: number): Vec2[] =>
  Array.from({ length: 8 }, (_, i) => at(apothem / Math.cos(deg(22.5)), 22.5 + i * 45));

const NORTH = 270;
const SOUTH = 90;
const RAMP_HALF_DEG = 9;
/** The ramp: row 1 on the north avenue, ground at its inner end, one step up at the ledge. */
const RAMP = sector(ROW_IN, LEDGE_R, NORTH - RAMP_HALF_DEG, NORTH + RAMP_HALF_DEG);

export const FIXTURE_MAP: MapDef = {
  id: 'fixture',
  rings: [
    { index: 1, radius: RING1, height: 0 },
    { index: 2, radius: RING2, height: STEP },
  ],
  across: ACROSS,
  center: C,
  biomes: [
    {
      id: 'jungle',
      corner: 'nw',
      region: [{ x: 0, z: 0 }, { x: C.x, z: 0 }, C, { x: 0, z: C.z }],
    },
    {
      id: 'arctic',
      corner: 'ne',
      region: [{ x: C.x, z: 0 }, { x: ACROSS, z: 0 }, { x: ACROSS, z: C.z }, C],
    },
    {
      id: 'desert',
      corner: 'sw',
      region: [{ x: 0, z: C.z }, C, { x: C.x, z: ACROSS }, { x: 0, z: ACROSS }],
    },
    {
      id: 'savannah',
      corner: 'se',
      region: [C, { x: ACROSS, z: C.z }, { x: ACROSS, z: ACROSS }, { x: C.x, z: ACROSS }],
    },
  ],
  blocks: [
    {
      id: 'fixture-solid',
      biome: 'desert',
      row: 1,
      kind: 'solid',
      outline: sector(ROW_IN + 1, LEDGE_R - 1, 155, 205),
      floorHeight: 0,
      name: 'Big Rock',
      kiosks: [],
    },
    {
      id: 'fixture-court',
      biome: 'savannah',
      row: 1,
      kind: 'court',
      outline: sector(ROW_IN + 1, LEDGE_R - 1, -25, 25),
      floorHeight: 0,
      name: 'Snack Court',
      kiosks: [sector(16, 18, -6, 6)],
    },
  ],
  paths: [
    { id: 'ring-1', kind: 'ring', centerline: ring(RING1), closed: true, width: 4 },
    { id: 'ring-2', kind: 'ring', centerline: ring(RING2), closed: true, width: 4 },
    {
      id: 'avenue-n',
      kind: 'avenue',
      centerline: [at(ROW_IN, NORTH), at(LEDGE_R, NORTH)],
      closed: false,
      width: 4,
    },
  ],
  plaza: { center: C, radius: 9, height: 0, fountainRadius: 1.5 },
  water: [],
  ramps: [
    {
      id: 'ramp-n',
      region: RAMP,
      from: { at: at(ROW_IN, NORTH), h: 0 },
      to: { at: at(LEDGE_R, NORTH), h: STEP },
    },
  ],
  ledges: [
    {
      id: 'ledge-ring-2',
      // All the way round at 21 m except the ramp's gap.
      line: arc(LEDGE_R, NORTH + RAMP_HALF_DEG, NORTH - RAMP_HALF_DEG + 360),
      lowH: 0,
      highH: STEP,
    },
  ],
  slides: [
    {
      id: 'slide-s',
      top: at(LEDGE_R + 0.5, SOUTH),
      lane: [at(LEDGE_R + 0.5, SOUTH), at(ROW_IN, SOUTH)],
      bottom: at(ROW_IN - 1, SOUTH),
      fromH: STEP,
      toH: 0,
      kind: 'plaza',
      width: 2,
    },
  ],
  wall: { outline: octagon(WALL_APOTHEM), thickness: 1 },
  keeperSpawns: [45, 135, 225, 315].map((a) => at(5, a)),
  monkeySpawn: at(3, SOUTH),
  heightField: {
    base: 0,
    // Painter's order: the raised outside, then the low inside (rings 1, row 1 and the plaza).
    regions: [
      { outline: octagon(WALL_APOTHEM + 1), h: STEP },
      { outline: ring(LEDGE_R, 72), h: 0 },
    ],
  },
  waypoints: [...arc(RING1, 0, 315, 45), ...arc(RING2, 22.5, 337.5, 45)],
};
