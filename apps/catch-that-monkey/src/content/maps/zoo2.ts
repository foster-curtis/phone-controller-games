// Zoo for 2 keepers (3 players), SPEC §6.5, §10.4, §12.7: 44 m × 34 m, the smallest of the three.
// North is z = 0. Monkey enclosure top center, gift shop north-west, snack stand north-east, the
// fountain in the middle, the aviary in a fenced yard south-west (3 gates), the duck pond south-east
// (vines over it), a divider fence with two gates between the plazas. Landmark list: SPEC §12.7.
import { circle, rect, v } from '../../shared/sim/geom';
import { enclosureWalls, fencePath, southDoorEnclosure, trees } from './kit';
import type { MapDef } from './types';

export const ZOO2_MAP: MapDef = {
  id: 'zoo2',
  keepers: 2,
  boundary: { width: 44, depth: 34 },
  landmarks: [
    { id: 'gift-shop', kind: 'giftShop', name: 'Gift Shop', shape: rect(3.5, 3.5, 10.5, 9.5) },
    { id: 'snack-stand', kind: 'snackStand', name: 'Snack Stand', shape: rect(34, 4.5, 39.5, 8.5) },
    { id: 'fountain', kind: 'fountain', name: 'Fountain', shape: circle(22, 22, 3) },
    { id: 'aviary', kind: 'aviary', name: 'Aviary', shape: circle(8.5, 28, 3.2) },
    { id: 'duck-pond', kind: 'pond', name: 'Duck Pond', shape: circle(36, 26, 3.6) },
    { id: 'big-rock', kind: 'rock', name: 'Big Rock', shape: circle(11.5, 16.5, 1.6) },
    { id: 'flower-beds', kind: 'planter', name: 'Flower Beds', shape: rect(30.5, 13.5, 36, 16.5) },
  ],
  props: [
    ...trees([16, 20], [28, 20], [4, 14], [40, 14], [24, 30], [30, 31], [41, 32], [17, 12.5]),
  ],
  lines: [
    ...enclosureWalls(rect(17, 3.5, 27, 11.5)),
    // Aviary yard: north and east fences, the hedge closes the rest.
    ...fencePath([0, 22.5], [16, 22.5]),
    ...fencePath([16, 22.5], [16, 34]),
    // Divider spur off the enclosure's east wall, between the plazas.
    ...fencePath([27, 11.5], [27, 21.5]),
  ],
  gates: [
    { id: 'yard-n', center: v(6, 22.5), axis: 'x' },
    { id: 'yard-e1', center: v(16, 26), axis: 'z' },
    { id: 'yard-e2', center: v(16, 31), axis: 'z' },
    { id: 'div-1', center: v(27, 14.8), axis: 'z' },
    { id: 'div-2', center: v(27, 19.8), axis: 'z' },
  ],
  closedGates: [2, 2],
  vineSlots: [
    { id: 'pond-ns', over: 'pond', a: v(36, 21.1), b: v(36, 30.9), trunkSide: 1 },
    { id: 'pond-we', over: 'pond', a: v(30.1, 26), b: v(41.9, 26), trunkSide: 1 },
    { id: 'yard-wall', over: 'yard', a: v(18.2, 27.5), b: v(13.8, 27.5), trunkSide: 1 },
    { id: 'divider', over: 'divider', a: v(24.8, 17.3), b: v(29.2, 17.3), trunkSide: -1 },
  ],
  vines: [2, 2],
  enclosure: southDoorEnclosure(17, 3.5, 27, 11.5),
  monkeySpawn: v(22, 16),
};
