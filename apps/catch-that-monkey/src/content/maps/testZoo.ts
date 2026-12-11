// The spike's one test zoo (SPEC §6.5, §12.7) in the map data format: fixed, hand-built, sized for
// 4 keepers (5 players). 64 m × 48 m. North (z = 0) is the top of the overview map. Monkey
// enclosure top center; gift shop north-west, snack stand north-east, fountain in the middle, aviary
// in the fenced south-west wing, the pond in the fenced south-east wing. The two wings and two short
// fences carry the gates; the enclosure walls and the pond carry the vine slots. The registry serves
// it for every keeper count until CTM8 draws the three real zoos.
import { circle, rect, v } from '../../shared/sim/geom';
import type { MapDef } from './types';

export const TEST_ZOO_MAP: MapDef = {
  id: 'test-zoo-4',
  keepers: 4,
  boundary: { width: 64, depth: 48 },
  landmarks: [
    { id: 'gift-shop', kind: 'giftShop', name: 'gift shop', shape: rect(8, 4, 16, 12) },
    { id: 'snack-stand', kind: 'snackStand', name: 'snack stand', shape: rect(49, 8, 55, 13) },
    { id: 'fountain', kind: 'fountain', name: 'fountain', shape: circle(32, 27, 3) },
    { id: 'aviary', kind: 'aviary', name: 'aviary', shape: circle(10, 33, 4.2) },
    { id: 'pond', kind: 'pond', name: 'pond', shape: circle(54, 35, 4.2) },
  ],
  props: [
    { kind: 'planter', shape: rect(29, 38, 35, 41) },
    { kind: 'rock', shape: circle(28.2, 5.6, 1.1) },
    { kind: 'barrels', shape: circle(57.2, 9.5, 0.7) },
    // Trees: small structures that make small loops (§6.5).
    { kind: 'tree', shape: circle(24, 19, 0.7) },
    { kind: 'tree', shape: circle(40, 18, 0.7) },
    { kind: 'tree', shape: circle(25, 34, 0.7) },
    { kind: 'tree', shape: circle(39, 34, 0.7) },
    { kind: 'tree', shape: circle(4, 25, 0.7) },
    { kind: 'tree', shape: circle(16, 43, 0.7) },
    { kind: 'tree', shape: circle(61, 27, 0.7) },
    { kind: 'tree', shape: circle(48, 44, 0.7) },
    { kind: 'tree', shape: circle(3.5, 15, 0.7) },
    { kind: 'tree', shape: circle(60, 4, 0.7) },
    { kind: 'tree', shape: circle(26, 45, 0.7) },
    { kind: 'tree', shape: circle(39, 45, 0.7) },
  ],
  lines: [
    // Monkey enclosure (stone walls), door in the south wall.
    { kind: 'wall', a: v(26, 3.5), b: v(38, 3.5) },
    { kind: 'wall', a: v(26, 13.5), b: v(38, 13.5) },
    { kind: 'wall', a: v(26, 3.5), b: v(26, 13.5) },
    { kind: 'wall', a: v(38, 3.5), b: v(38, 13.5) },
    // Short fences from the enclosure to the gift shop and the snack stand (one gate each).
    { kind: 'fence', a: v(16, 10), b: v(26, 10) },
    { kind: 'fence', a: v(38, 10), b: v(49, 10) },
    // South-west wing (aviary).
    { kind: 'fence', a: v(0, 18), b: v(20, 18) },
    { kind: 'fence', a: v(20, 18), b: v(20, 48) },
    // South-east wing (pond).
    { kind: 'fence', a: v(44, 22), b: v(64, 22) },
    { kind: 'fence', a: v(44, 22), b: v(44, 48) },
  ],
  // The spike's ten slots, all kept as fixed gates (CTM0): the scaffold roll still places 5–7 of
  // them per round (BALANCE.gatesPerRound) until CTM1 rolls every gate open or closed.
  gates: [
    { id: 'north-w', center: v(21, 10), axis: 'x' },
    { id: 'north-e', center: v(43.5, 10), axis: 'x' },
    { id: 'sw-top-1', center: v(6, 18), axis: 'x' },
    { id: 'sw-top-2', center: v(14, 18), axis: 'x' },
    { id: 'sw-side-1', center: v(20, 28), axis: 'z' },
    { id: 'sw-side-2', center: v(20, 40), axis: 'z' },
    { id: 'se-top-1', center: v(50, 22), axis: 'x' },
    { id: 'se-top-2', center: v(59, 22), axis: 'x' },
    { id: 'se-side-1', center: v(44, 30), axis: 'z' },
    { id: 'se-side-2', center: v(44, 41), axis: 'z' },
  ],
  closedGates: [3, 5],
  vineSlots: [
    { id: 'enclosure-w', over: 'enclosure', a: v(28.4, 8.5), b: v(23.5, 7), trunkSide: -1 },
    { id: 'enclosure-e', over: 'enclosure', a: v(35.6, 8.5), b: v(40.5, 7), trunkSide: 1 },
    { id: 'pond-ns', over: 'pond', a: v(54, 29.4), b: v(54, 40.6), trunkSide: 1 },
    { id: 'pond-we', over: 'pond', a: v(48.4, 35), b: v(59.6, 35), trunkSide: 1 },
  ],
  vines: [2, 2],
  enclosure: {
    area: rect(26, 3.5, 38, 13.5),
    door: v(32, 13.5),
    doorAxis: 'x',
    keeperSpawns: [v(29.5, 7.5), v(34.5, 7.5), v(29.5, 11), v(34.5, 11)],
  },
  monkeySpawn: v(32, 18),
  waypoints: [
    v(4, 2.2),
    v(20, 2.2),
    v(32, 1.8),
    v(44, 2.2),
    v(60, 14),
    v(46, 18),
    v(32, 20),
    v(20, 14),
    v(4, 21),
    v(10, 25),
    v(4, 44),
    v(14, 46),
    v(24, 40),
    v(32, 32),
    v(42, 26),
    v(40, 41),
    v(50, 28),
    v(61, 32),
    v(60, 45),
    v(49, 41),
  ],
};
