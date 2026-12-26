// What the scene's reveal module draws (SPEC §6.14): the DOM UI publishes the reveal here and the scene
// (scene/reveal.ts) reads it every frame, so no wiring file has to carry it. Plain TS (no Phaser), so
// jsdom tests can import the UI. `null` = no reveal on screen.
import type { RevealEntry } from '../sim/snapshot';

export interface RevealStageState {
  readonly round: number;
  /** Lowest haul first (SPEC §6.14). */
  readonly entries: readonly RevealEntry[];
  /** How many cards have popped. */
  readonly step: number;
}

let state: RevealStageState | null = null;

export function setRevealStage(next: RevealStageState | null): void {
  state = next;
}

export function getRevealStage(): RevealStageState | null {
  return state;
}
