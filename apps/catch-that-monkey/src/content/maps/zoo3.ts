// Zoo for 3 keepers (4 players), SPEC §6.5, §10.4, §12.7: 54 m × 40 m. North is z = 0. The monkey
// enclosure stands in the middle of the park (a loop all the way around it), gift shop north-west,
// snack stand north-east, fountain south of the door, the aviary yard south-west and the penguin
// yard east (3 gates each), the duck pond south-east (vines), a divider spur with one gate west of
// the enclosure. Landmark list: SPEC §12.7.
import { circle, rect, v } from '../../shared/sim/geom';
import { enclosureWalls, fencePath, southDoorEnclosure, trees } from './kit';
import type { MapDef } from './types';

export const ZOO3_MAP: MapDef = {
  id: 'zoo3',
  keepers: 3,
  boundary: { width: 54, depth: 40 },
  landmarks: [
    { id: 'gift-shop', kind: 'giftShop', name: 'Gift Shop', shape: rect(4, 3.5, 13, 9.5) },
    { id: 'snack-stand', kind: 'snackStand', name: 'Snack Stand', shape: rect(41, 4, 46.5, 8.5) },
    { id: 'fountain', kind: 'fountain', name: 'Fountain', shape: circle(27, 33, 3) },
    { id: 'aviary', kind: 'aviary', name: 'Aviary', shape: circle(9, 32, 3.6) },
    { id: 'duck-pond', kind: 'pond', name: 'Duck Pond', shape: circle(44, 32, 4) },
    { id: 'penguin-pool', kind: 'pond', name: 'Penguin Pool', shape: circle(46.5, 17, 2.8) },
    { id: 'big-rock', kind: 'rock', name: 'Big Rock', shape: circle(16, 10.5, 1.7) },
    { id: 'flower-beds', kind: 'planter', name: 'Flower Beds', shape: rect(5, 14, 10.5, 17) },
  ],
  props: [
    { kind: 'barrels', shape: circle(27, 7, 1.1) },
    ...trees(
      [19, 5],
      [35, 5],
      [24, 2.5],
      [31, 2.5],
      [20, 25],
      [34, 25],
      [37, 10],
      [14, 20],
      [38, 29],
      [24, 38],
      [31, 38],
      [51, 5],
      [51, 37],
      [3, 20.5],
    ),
  ],
  lines: [
    ...enclosureWalls(rect(22, 13.5, 32, 21.5)),
    // Aviary yard (south-west): north and east fences, the hedge closes the rest.
    ...fencePath([0, 24], [17, 24]),
    ...fencePath([17, 24], [17, 40]),
    // Penguin yard (east): west, north and south fences, the hedge closes the east side.
    ...fencePath([38, 12], [38, 22]),
    ...fencePath([38, 12], [54, 12]),
    ...fencePath([38, 22], [54, 22]),
    // Divider spur off the enclosure's west wall.
    ...fencePath([22, 17.5], [15, 17.5]),
  ],
  gates: [
    { id: 'avi-n', center: v(6.5, 24), axis: 'x' },
    { id: 'avi-e1', center: v(17, 28), axis: 'z' },
    { id: 'avi-e2', center: v(17, 35), axis: 'z' },
    { id: 'peng-w', center: v(38, 17), axis: 'z' },
    { id: 'peng-n', center: v(46, 12), axis: 'x' },
    { id: 'peng-s', center: v(46, 22), axis: 'x' },
    { id: 'spur', center: v(18.5, 17.5), axis: 'x' },
  ],
  closedGates: [2, 3],
  vineSlots: [
    { id: 'pond-ns', over: 'pond', a: v(44, 26.7), b: v(44, 37.3), trunkSide: 1 },
    { id: 'pond-we', over: 'pond', a: v(38.7, 32), b: v(49.3, 32), trunkSide: -1 },
    { id: 'penguin-yard', over: 'penguin-yard', a: v(35.8, 15), b: v(40.2, 15), trunkSide: 1 },
    { id: 'aviary-yard', over: 'aviary-yard', a: v(19.2, 31.5), b: v(14.8, 31.5), trunkSide: 1 },
    { id: 'fountain', over: 'fountain', a: v(21.7, 33), b: v(32.3, 33), trunkSide: 1 },
  ],
  vines: [2, 3],
  enclosure: southDoorEnclosure(22, 13.5, 32, 21.5),
  monkeySpawn: v(27, 26),
};
