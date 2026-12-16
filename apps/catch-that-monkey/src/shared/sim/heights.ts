// The zoo's height table (SPEC §6.5 "Heights", decisions #75, #76, #80) in height steps; the map
// generator builds the nested-outline height field from it. Plain TS. `heightAt(map, x, z)` (geom.ts)
// reads the field; this file only says which ring and row stands how high.
/** Ground height of path rings 1–4 in steps: rings 1 and 2 low, ring 3 one up, ring 4 two up. */
export const RING_HEIGHT_STEPS: readonly number[] = [0, 0, 1, 2];

/** The central plaza stands one step up (level with ring 3). */
export const PLAZA_HEIGHT_STEPS = 1;

/** A ring's height in steps (rings past the table stay at its last value). */
export function ringHeightSteps(ring: number): number {
  const i = Math.min(Math.max(ring, 1), RING_HEIGHT_STEPS.length) - 1;
  return RING_HEIGHT_STEPS[i]!;
}

/** A row's floor in steps: it matches the higher of the two rings it lies between (#76). */
export function rowFloorSteps(row: number): number {
  return Math.max(ringHeightSteps(row), ringHeightSteps(row + 1));
}

/** Is a row's floor above the ring on its plaza side (so a ledge runs along that side)? */
export function rowIsRaised(row: number): boolean {
  return rowFloorSteps(row) > ringHeightSteps(row);
}
