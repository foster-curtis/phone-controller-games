// Zoo for 4 keepers (5 players), SPEC §6.5, §10.4, §12.7: 66 m × 50 m, the biggest. North is z = 0.
// Monkey enclosure top center, gift shop north-west, snack stand north-east, fountain south of the
// door, the aviary yard south-west (4 gates), the penguin yard east (3 gates), the duck pond
// south-east (vines), a lily pond, the reptile house and a divider spur in the open. Landmark list:
// SPEC §12.7.
import { circle, rect, v } from '../../shared/sim/geom';
import { enclosureWalls, fencePath, southDoorEnclosure, trees } from './kit';
import type { MapDef } from './types';

export const ZOO4_MAP: MapDef = {
  id: 'zoo4',
  keepers: 4,
  boundary: { width: 66, depth: 50 },
  landmarks: [
    { id: 'gift-shop', kind: 'giftShop', name: 'Gift Shop', shape: rect(4, 4, 14, 10.5) },
    { id: 'snack-stand', kind: 'snackStand', name: 'Snack Stand', shape: rect(52, 4.5, 58, 9.5) },
    { id: 'fountain', kind: 'fountain', name: 'Fountain', shape: circle(33, 25, 3.4) },
    { id: 'aviary', kind: 'aviary', name: 'Aviary', shape: circle(11, 41, 4.4) },
    { id: 'duck-pond', kind: 'pond', name: 'Duck Pond', shape: circle(53, 40, 4.8) },
    { id: 'penguin-pool', kind: 'pond', name: 'Penguin Pool', shape: circle(57, 23, 3.6) },
    { id: 'lily-pond', kind: 'pond', name: 'Lily Pond', shape: circle(21, 19, 3) },
    { id: 'reptile-house', kind: 'giftShop', name: 'Reptile House', shape: rect(5, 18, 14, 22.5) },
    { id: 'big-rock', kind: 'rock', name: 'Big Rock', shape: circle(41, 32, 1.8) },
    { id: 'flower-beds', kind: 'planter', name: 'Flower Beds', shape: rect(24, 36, 31, 39.5) },
  ],
  props: [
    { kind: 'barrels', shape: circle(61, 12, 0.9) },
    ...trees(
      [20, 6],
      [45, 6],
      [24, 2.5],
      [42, 2.5],
      [8, 14],
      [18, 27],
      [26, 28],
      [40, 20],
      [47, 33],
      [37, 40],
      [3, 28],
      [34, 46],
      [24, 46],
      [41, 46],
      [62, 33],
      [63, 3],
      [3, 46],
      [46, 12],
    ),
  ],
  lines: [
    ...enclosureWalls(rect(27, 3.5, 39, 12.5)),
    // Aviary yard (south-west): north and east fences, the hedge closes the rest.
    ...fencePath([0, 31], [21, 31]),
    ...fencePath([21, 31], [21, 50]),
    // Penguin yard (east): west, north and south fences, the hedge closes the east side.
    ...fencePath([46, 17], [46, 29]),
    ...fencePath([46, 17], [66, 17]),
    ...fencePath([46, 29], [66, 29]),
    // Divider spur off the enclosure's east wall.
    ...fencePath([39, 8.5], [47, 8.5]),
  ],
  gates: [
    { id: 'avi-n1', center: v(6, 31), axis: 'x' },
    { id: 'avi-n2', center: v(14, 31), axis: 'x' },
    { id: 'avi-e1', center: v(21, 36), axis: 'z' },
    { id: 'avi-e2', center: v(21, 44.5), axis: 'z' },
    { id: 'peng-w', center: v(46, 23), axis: 'z' },
    { id: 'peng-n', center: v(56, 17), axis: 'x' },
    { id: 'peng-s', center: v(56, 29), axis: 'x' },
    { id: 'spur', center: v(43, 8.5), axis: 'x' },
  ],
  closedGates: [3, 4],
  vineSlots: [
    { id: 'pond-ns', over: 'pond', a: v(53, 33.9), b: v(53, 46.1), trunkSide: 1 },
    { id: 'pond-we', over: 'pond', a: v(46.9, 40), b: v(59.1, 40), trunkSide: -1 },
    { id: 'penguin-yard', over: 'penguin-yard', a: v(43.8, 20), b: v(48.2, 20), trunkSide: 1 },
    { id: 'aviary-yard', over: 'aviary-yard', a: v(23.2, 40), b: v(18.8, 40), trunkSide: 1 },
    { id: 'lily-pond', over: 'lily-pond', a: v(21, 13.7), b: v(21, 24.3), trunkSide: 1 },
    { id: 'fountain', over: 'fountain', a: v(27, 25), b: v(39, 25), trunkSide: 1 },
  ],
  vines: [3, 4],
  enclosure: southDoorEnclosure(27, 3.5, 39, 12.5),
  monkeySpawn: v(33, 17),
};
