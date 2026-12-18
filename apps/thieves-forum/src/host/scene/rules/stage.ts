// Live-game scale and counter positions for the How to play scenes (SPEC §6.3, §6.6, §6.19; BUILD_PLAN
// [TF15-fix-2]). A scene stall is a real layout slot: its px-per-unit scale comes from the same
// `placement.stallBox` the world scene uses, its merchant is scaled `unitPx / MAP_UNIT_PX` as in
// `market.ts`, citizens and guards keep the rig's native scale (`CHAR_UNIT_PX`), and a browsing
// character stands where the layout puts a customer (`slot.customer`, in front of the counter).
// Pure and Phaser-free so a unit test can compare it to the layout.
import { CONTENT } from '../../../content';
import type { StallSlotDef } from '../../../content/types';
import { GROUND_FACTOR, MAP_UNIT_PX, TILE_PX } from '../../render/camera';
import { stallBox } from '../placement';
import type { Pt } from './types';

export interface StallStage {
  slot: StallSlotDef;
  /** Top-left of the stall box in the scene, px. */
  x: number;
  y: number;
  /** Screen px per stall unit (the live game's, per slot). */
  unit: number;
  /** Rig scale of this stall's merchant (live: `unitPx / MAP_UNIT_PX`). */
  merchantScale: number;
  /** The stall box size, px. */
  w: number;
  h: number;
  /** A customer's foot point along the counter: `f` 0 = left end of the browse range, 1 = right. */
  at(f: number): Pt;
  /** A scene point in stall units (x, y), e.g. an item spot. */
  unitPt(ux: number, uy: number): Pt;
}

export function stallStage(slotId: number, x: number, y: number): StallStage {
  const slot = CONTENT.layout.stalls[slotId]!;
  const box = stallBox(slot);
  const unit = box.unitPx;
  const f = slot.footprint;
  const frontY = y + (box.sortY - box.y);
  const footY = frontY + (slot.customer.y - slot.counterY) * TILE_PX * GROUND_FACTOR;
  const px = (tx: number) => x + (tx - f.x) * TILE_PX;
  return {
    slot,
    x,
    y,
    unit,
    merchantScale: unit / MAP_UNIT_PX,
    w: 104 * unit,
    h: 96 * unit,
    at: (k) => ({ x: px(slot.customer.x0 + (slot.customer.x1 - slot.customer.x0) * k), y: footY }),
    unitPt: (ux, uy) => ({ x: x + ux * unit, y: y + uy * unit }),
  };
}
