// How to play scene scripts (SPEC §6.19): the data model. A script is a pure description of one
// card's looping scene: actors with position tracks and step cues, stalls, props, effect cues, guard
// cones, labels and the phone-controls timeline. Nothing here imports Phaser or the sim, and nothing
// reads a clock or `Math.random`: every field is a function of loop time or a sorted cue list, so a
// scene loops identically every time and tests in node (`__tests__/scripts.test.ts`). `runner.ts`
// plays a script with the real TF1 renderer.
import type { RulesControl } from '../../../content/rules';
import type { Outfit, ShopId } from '../../../content/types';
import type { EffectKind, EffectOptions, RigId, Tints, ViewId } from '../../render/types';
import type { Point } from './timeline';

/**
 * The scene's world box, px, at the live game's scale (stall ~3 px per unit, citizens 1.8 per rig
 * unit). The runner's camera fits it into the card's 16:9 slot, zooming everything uniformly.
 */
export const BOX_W = 1088;
export const BOX_H = 612;
/** The first-draft 720 × 405 box's scale to this one: label sizes and the card-1 layout use it. */
export const UI_K = BOX_W / 720;

export type Pt = Point;
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Controls a card can highlight (the phone's real controls, SPEC §6.17). `ask` is the dialog's. */
export type Highlight = RulesControl;

/** One moment of an actor's life: from `t` on, this view / clip / held item (until the next step). */
export interface ActorStep {
  t: number;
  view?: ViewId;
  mirror?: boolean;
  clip?: string;
  /** Item id shown in the hand (`holdItem`), or null to drop it. */
  hold?: string | null;
  /** Clip playback rate. */
  speed?: number;
}

export interface ActorDef {
  id: string;
  rig: RigId;
  outfit?: Outfit;
  tints?: Tints;
  /** Extra uniform scale on the rig. */
  scale?: number;
  /** Foot point in the box. A stalled merchant ignores it (the stall places him). */
  pos: (t: number) => Pt;
  /** Sorted by `t`; the first step must be at 0. */
  steps: readonly ActorStep[];
  /** 0 hides the actor entirely (default 1). */
  alpha?: (t: number) => number;
  /** A merchant standing in this stall (depth 0 counter .. 1 back shelf). */
  stall?: { id: string; depth: (t: number) => number };
  /** Draws a player-colored ring at his feet, `[from, to)` ms (the "this is you" mark). */
  ring?: { from: number; to: number };
}

export interface StallDef {
  id: string;
  shop: ShopId;
  /** The layout slot this stall is (its scale and counter position come from there; `stage.ts`). */
  slot: number;
  x: number;
  y: number;
  /** Screen px per stall unit: the live game's for `slot` (`stage.ts`). */
  unit: number;
  counter: readonly (string | null)[];
  shelf: readonly (string | null)[];
  /** The counter at `t`, when an item leaves it (a grab). Default: `counter`. */
  counterAt?: (t: number) => readonly (string | null)[];
}

/** A point, or an actor's attach point (default: his chest) plus an offset. */
export type Anchor = Pt | { actor: string; attach?: string; dx?: number; dy?: number };

export interface FxCue {
  t: number;
  kind: EffectKind;
  at: Anchor;
  opts?: EffectOptions;
}

/**
 * A coin tossed from one anchor to another (drawn by the runner as a pure function of time, so it
 * scrubs and loops): it flips along an arc for `ms`, then lies flat for `restMs`.
 */
export interface CoinCue {
  t: number;
  from: Anchor;
  to: Anchor;
  ms: number;
  restMs?: number;
}

/** A loose item icon or coin (a stolen item flying to a pack, a sale). */
export interface PropDef {
  id: string;
  /** An item id, or 'coin'. */
  frame: string;
  /** Screen px per item unit (an item icon is 32 units). */
  size: number;
  /** null hides it. */
  pos: (t: number) => Pt | null;
}

export type LabelTone = 'gold' | 'travertine' | 'danger' | 'muted';

export interface LabelDef {
  text: string | ((t: number) => string);
  at: Pt | ((t: number) => Pt);
  from: number;
  to: number;
  size: number;
  tone: LabelTone;
}

export interface ConeDef {
  /** The guard whose feet are the cone's apex. */
  actor: string;
  /** Facing, radians (0 = screen right, y down). */
  dir: (t: number) => number;
  half: number;
  /** Reach, screen px (along the ground, before the ground factor). */
  range: number;
  /** Red while true. */
  alert: (t: number) => boolean;
  /** Drawn only while this returns true (default always). */
  visible?: (t: number) => boolean;
  /** Boxes the cone is cut at (stalls block sight). */
  blockers: readonly Box[];
}

export interface DecorDef {
  kind: 'disc' | 'ground';
  x: number;
  y: number;
  r: number;
}

/** The real phone's banner copy (`controller/screens/stall.ts`, `play.ts`; a unit test pins it). */
export const WATCH_BANNER = {
  stall: 'The merchant is watching',
  play: 'They\u2019re watching you',
} as const;

/** The phone panel's state at one moment (SPEC §6.17 layout). */
export interface ControlsState {
  /** `play`: the controller; `stall`: the stall view (GRAB on a tile); `dialog`: the merchant's sheet. */
  mode: 'play' | 'stall' | 'dialog';
  /** The widget the card is about (pulsing outline). */
  highlight: Highlight;
  /** Control held down now (pressed look, finger dot). */
  press: Highlight | null;
  /** Floating-stick knob, -1..1 each axis; null while untouched. */
  stick: Pt | null;
  /** The main button's label; '' = blank and disabled. */
  main: string;
  /** Hold bar, 0..1. */
  hold: number;
  /** The watcher sees the thief: the button is greyed under its banner (SPEC §6.17, §11 #49). */
  watched?: boolean;
}

export interface PhoneDef {
  /** Item ids of the stall view's counter tiles (`mode: 'stall'`); tile 0 is the one grabbed. */
  items?: readonly string[];
  state: (t: number) => ControlsState;
}

export interface RulesScript {
  id: string;
  /** Loop length, ms, including the hold at the end. Every cue ends before it. */
  loopMs: number;
  /** The key frame shown under reduced motion: mid-action, the widget visible. */
  stillMs: number;
  actors: readonly ActorDef[];
  stalls: readonly StallDef[];
  props: readonly PropDef[];
  fx: readonly FxCue[];
  coins: readonly CoinCue[];
  cones: readonly ConeDef[];
  labels: readonly LabelDef[];
  decor: readonly DecorDef[];
  /** The phone-controls panel; null = a card with no action to perform. */
  phone: PhoneDef | null;
}

/** The step in force at `t`. */
export function stepAt(steps: readonly ActorStep[], t: number): number {
  let i = 0;
  for (let k = 0; k < steps.length; k++) if (steps[k]!.t <= t) i = k;
  return i;
}

/** Every widget a phone panel highlights over a loop (a card that names an action must have one). */
export function highlightsOf(def: PhoneDef, loopMs: number, stepMs = 50): Set<Highlight> {
  const out = new Set<Highlight>();
  for (let t = 0; t < loopMs; t += stepMs) out.add(def.state(t).highlight);
  return out;
}
