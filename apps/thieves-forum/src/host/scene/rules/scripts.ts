// The seven How to play scene scripts (SPEC §6.19), one per card in `src/content/rules.ts`. Each is
// pure data and functions of loop time (no clock, no `Math.random`): the runner plays it with the real
// rigs, stalls and effects. Glances use the game's own choreography (`render/glance.ts`), so the
// merchant's wind-up, look and settle match the market. Positions are px in the 720 × 405 box; the
// phone panel owns the lower right (x ≥ 392, y ≥ 222), so action there stays above or left of it.
import type { Outfit } from '../../../content/types';
import { GROUND_FACTOR } from '../../render/camera';
import { facingView, glanceSteps as planSteps, planGlance } from '../../render/glance';
import { guardTints, merchantTints } from '../../render/tones';
import type { Facing4, GlanceOutcome, GlanceRig } from '../../render/types';
import { clamp01, easeInOutQuad, easeOutQuad, phase, track, type Keyframe } from './timeline';
import {
  BOX_H,
  BOX_W,
  type ActorDef,
  type ActorStep,
  type Box,
  type ControlsState,
  type FxCue,
  type LabelDef,
  type Pt,
  type RulesScript,
  type StallDef,
} from './types';

// ---- shared helpers ---------------------------------------------------------------------------

const pt = (x: number, y: number): Pt => ({ x, y });
const GF = GROUND_FACTOR;

/** A position track from `[t, x, y]` keys (linear between them; eased when `ease` is given). */
function path(
  keys: readonly (readonly [number, number, number])[],
  ease = false,
): (t: number) => Pt {
  const frames: Keyframe<Pt>[] = keys.map(([t, x, y]) =>
    ease ? [t, pt(x, y), easeInOutQuad] : [t, pt(x, y)],
  );
  return track(frames);
}

const still = (x: number, y: number) => (): Pt => pt(x, y);

/** Fades in and out at the ends of the loop so the wrap never shows a pop. */
const edgeFade =
  (loopMs: number, ms = 300) =>
  (t: number): number =>
    Math.min(1, t / ms, (loopMs - t) / ms);

/** 1 inside `[from, to]`, fading over `ms` at each end. */
const within =
  (from: number, to: number, ms = 200) =>
  (t: number): number =>
    clamp01(Math.min((t - from) / ms, (to - t) / ms));

const facing = (f: Facing4): Pick<ActorStep, 'view' | 'mirror'> => facingView(f);
const step = (t: number, f: Facing4, clip: string, more: Partial<ActorStep> = {}): ActorStep => ({
  t,
  ...facing(f),
  clip,
  ...more,
});

const OUTFITS = {
  you: { tunic: 'woad', mantle: 'linen', hair: 2, skin: 1 },
  a: { tunic: 'woad', mantle: 'umber', hair: 0, skin: 3 },
  b: { tunic: 'terracotta', mantle: 'linen', hair: 3, skin: 2 },
  c: { tunic: 'olive', mantle: 'linen', hair: 1, skin: 0 },
  d: { tunic: 'mulberry', mantle: 'sage', hair: 5, skin: 4 },
  e: { tunic: 'sage', mantle: 'umber', hair: 4, skin: 1 },
  f: { tunic: 'madder', mantle: 'linen', hair: 1, skin: 5 },
  thief: { tunic: 'madder', mantle: 'umber', hair: 0, skin: 2 },
} as const satisfies Record<string, Outfit>;

const MERCHANT = merchantTints({ tunic: 'terracotta', wrap: 'linen', hair: 2, skin: 1 });
const MERCHANT_2 = merchantTints({ tunic: 'olive', wrap: 'sage', hair: 5, skin: 3 });
const GUARD = guardTints(2);

const citizen = (
  id: string,
  outfit: Outfit,
  a: Partial<ActorDef> & Pick<ActorDef, 'pos' | 'steps'>,
) => ({ id, rig: 'citizen', outfit, ...a }) satisfies ActorDef;

/** Stall box, for cone blockers. */
const stallBox = (s: StallDef): Box => ({ x: s.x, y: s.y, w: 104 * s.unit, h: 96 * s.unit });

/** Merchant foot inside a stall (stall units 52, 73.8), for glance geometry. */
const merchantFoot = (s: StallDef): Pt => pt(s.x + 52 * s.unit, s.y + 73.8 * s.unit);

/** A glance from `from` toward `to` (screen px): its steps from `t0`, swoosh cue and stage times. */
function glance(
  actor: string,
  rig: GlanceRig,
  f: Facing4,
  from: Pt,
  to: Pt,
  outcome: GlanceOutcome,
  t0: number,
  seed = 0,
) {
  // The planner wants world units: the ground is squashed on screen.
  const plan = planGlance(rig, f, pt(to.x - from.x, (to.y - from.y) / GF), { seed });
  const steps: ActorStep[] = [];
  let t = t0;
  for (const s of planSteps(plan, outcome)) {
    steps.push({ t, view: s.view, mirror: s.mirror, clip: s.clip });
    t += s.ms ?? 0;
  }
  const windupEnd = t0 + plan.windup.ms!;
  const lookEnd = windupEnd + plan.look.ms!;
  const swoosh: FxCue = {
    t: t0,
    kind: 'glanceSwoosh',
    at: { actor, attach: 'head-top' },
    opts: { angle: plan.aim!.angle, ms: plan.windup.ms! },
  };
  return { steps, swoosh, windupEnd, lookEnd, end: outcome === 'clear' ? t : lookEnd };
}

const label = (l: LabelDef): LabelDef => l;

const NO_STICK = null;

/** Controls at rest: the given highlight, nothing pressed. */
const ctl = (c: Partial<ControlsState> & Pick<ControlsState, 'highlight'>): ControlsState => ({
  mode: 'play',
  press: null,
  stick: NO_STICK,
  main: '',
  hold: 0,
  ...c,
});

/** A hold bar that fills over `[from, to]`, drains in `drain` ms after `to`. */
function hold(from: number, to: number, fillTo: number, drain = 220) {
  return (t: number): number => {
    if (t < from) return 0;
    if (t <= to) return fillTo * phase(t, from, from + (to - from) / fillTo);
    return Math.max(0, hold(from, to, fillTo)(to) * (1 - (t - to) / drain));
  };
}

const EMPTY = {
  stalls: [] as StallDef[],
  props: [] as RulesScript['props'],
  fx: [] as FxCue[],
  coins: [] as RulesScript['coins'],
  cones: [] as RulesScript['cones'],
  labels: [] as LabelDef[],
  decor: [] as RulesScript['decor'],
  phone: null,
};

// ---- card 1: Blend in --------------------------------------------------------------------------

const BLEND_LOOP = 8400;

/** A shopper crossing the box left to right between `from` and `to` (off screen outside it). */
function crosser(
  id: string,
  outfit: Outfit,
  y: number,
  from: number,
  to: number,
  rightward = true,
): ActorDef {
  const [x0, x1] = rightward ? [-70, BOX_W + 70] : [BOX_W + 70, -70];
  return citizen(id, outfit, {
    pos: path([
      [from, x0, y],
      [to, x1, y],
    ]),
    steps: [step(0, rightward ? 'right' : 'left', 'walk')],
  });
}

const blendYou = (t: number): Pt =>
  path([
    [0, 300, 276],
    [2600, 300, 276],
    [7600, 600, 270],
  ])(t);

const blend: RulesScript = {
  ...EMPTY,
  id: 'blend',
  loopMs: BLEND_LOOP,
  stillMs: 1500,
  actors: [
    crosser('n1', OUTFITS.a, 235, 400, 6800),
    crosser('n2', OUTFITS.b, 285, 0, 5600, false),
    crosser('n3', OUTFITS.c, 330, 1800, 7800),
    crosser('n4', OUTFITS.d, 250, 2800, 8200, false),
    crosser('n5', OUTFITS.e, 315, 0, 4800),
    crosser('n6', OUTFITS.f, 225, 4400, 8400, false),
    citizen('you', OUTFITS.you, {
      pos: blendYou,
      alpha: edgeFade(BLEND_LOOP),
      steps: [step(0, 'front', 'idle'), step(2600, 'right', 'walk')],
      ring: { from: 0, to: 2600 },
    }),
    // The outfit card as the phone shows it: the same outfit, on a travertine circle.
    citizen('card', OUTFITS.you, {
      pos: still(596, 150),
      scale: 0.9,
      alpha: edgeFade(BLEND_LOOP),
      steps: [step(0, 'front', 'idle')],
    }),
  ],
  decor: [{ kind: 'disc', x: 596, y: 70, r: 70 }],
  labels: [
    label({
      text: 'THIS IS YOU',
      at: pt(596, 200),
      from: 0,
      to: BLEND_LOOP - 200,
      size: 20,
      tone: 'gold',
    }),
    label({
      text: 'YOU',
      at: () => pt(blendYou(0).x, 140),
      from: 200,
      to: 2500,
      size: 22,
      tone: 'gold',
    }),
    label({
      text: 'WHICH ONE IS YOU?',
      at: pt(300, 40),
      from: 3400,
      to: 7700,
      size: 26,
      tone: 'travertine',
    }),
  ],
};

// ---- card 2: Most denarii wins -----------------------------------------------------------------

const DENARII_LOOP = 9400;
const denariiStall: StallDef = {
  id: 'pots',
  shop: 'pottery',
  x: 40,
  y: 16,
  unit: 1.9,
  counter: ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
  shelf: ['painted-vase', 'amphora', null, null],
  counterAt: (t) =>
    t >= 1900 && t < 5600
      ? [null, 'clay-cup', 'oil-lamp', 'painted-vase']
      : t >= 6900
        ? ['amphora', 'clay-cup', null, 'painted-vase']
        : ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
};
const denariiMerchant = merchantFoot(denariiStall);
const denariiYou = path([
  [0, 640, 210],
  [1300, 268, 206],
  [2600, 268, 206],
  [3700, 470, 216],
  [5200, 470, 216],
  [6200, 268, 206],
  [8300, 268, 206],
]);
const denariiPurse = (t: number): string => (t < 1500 ? '12 d' : t < 4600 ? '8 d' : '20 d');

const denarii: RulesScript = {
  ...EMPTY,
  id: 'denarii',
  loopMs: DENARII_LOOP,
  stillMs: 4300,
  stalls: [denariiStall],
  actors: [
    {
      id: 'merchant',
      rig: 'merchant',
      tints: MERCHANT,
      scale: denariiStall.unit / 3,
      pos: still(denariiMerchant.x, denariiMerchant.y),
      stall: { id: 'pots', depth: () => 0 },
      steps: [step(0, 'front', 'idle')],
    },
    citizen('you', OUTFITS.you, {
      pos: denariiYou,
      alpha: edgeFade(DENARII_LOOP),
      steps: [
        step(0, 'left', 'walk'),
        step(1300, 'back', 'idle'),
        step(2600, 'right', 'walk'),
        step(3700, 'right', 'idle'),
        step(5200, 'left', 'walk'),
        step(6200, 'back', 'idle'),
        step(6400, 'left', 'browse'),
        step(7800, 'left', 'idle'),
      ],
    }),
    citizen('shopper', OUTFITS.c, {
      pos: still(560, 214),
      alpha: edgeFade(DENARII_LOOP),
      steps: [step(0, 'left', 'idle')],
    }),
  ],
  props: [
    // Buy: the amphora comes off the counter into the pack.
    {
      id: 'bought',
      frame: 'amphora',
      size: 30,
      pos: (t) =>
        t < 1900 || t >= 3700
          ? null
          : t < 2500
            ? lerpPt(
                pt(60 + 16 * 1.9, 16 + 64.5 * 1.9),
                pt(268, 148),
                easeOutQuad(phase(t, 1900, 2500)),
              )
            : lerpPt(pt(268, 148), pt(470, 150), easeInOutQuad(phase(t, 2600, 3700))),
    },
    // Sell: it changes hands to the shopper.
    {
      id: 'sold',
      frame: 'amphora',
      size: 30,
      pos: (t) =>
        t < 3900 || t >= 5600
          ? null
          : lerpPt(pt(470, 150), pt(535, 146), easeOutQuad(phase(t, 3900, 4400))),
    },
    // Help yourself: a lamp comes off the counter with no coin at all.
    {
      id: 'taken',
      frame: 'oil-lamp',
      size: 30,
      pos: (t) =>
        t < 7000 || t >= 8300
          ? null
          : t < 7600
            ? lerpPt(
                pt(40 + 74 * 1.9, 16 + 64.5 * 1.9),
                pt(268, 146),
                easeOutQuad(phase(t, 7000, 7600)),
              )
            : pt(268, 146),
    },
  ],
  coins: [
    { t: 1400, from: { actor: 'you' }, to: { x: 150, y: 150 }, ms: 600 },
    { t: 4300, from: { actor: 'shopper' }, to: { actor: 'you' }, ms: 650 },
  ],
  labels: [
    label({
      text: 'BUY CHEAP',
      at: pt(360, 70),
      from: 1000,
      to: 3000,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'SELL HIGHER',
      at: pt(480, 60),
      from: 3900,
      to: 5700,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'OR HELP YOURSELF',
      at: pt(400, 70),
      from: 6300,
      to: 8700,
      size: 24,
      tone: 'gold',
    }),
    label({
      text: denariiPurse,
      at: pt(640, 36),
      from: 0,
      to: DENARII_LOOP - 200,
      size: 24,
      tone: 'gold',
    }),
  ],
};

function lerpPt(a: Pt, b: Pt, p: number): Pt {
  return pt(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p);
}

// ---- card 3: Swipe from the counter ------------------------------------------------------------

const SWIPE_LOOP = 9400;
const swipeStall: StallDef = {
  id: 'spices',
  shop: 'spices',
  x: 40,
  y: 14,
  unit: 1.9,
  counter: ['saffron-pouch', 'pepper-pouch', null, 'cinnamon-bundle'],
  shelf: ['sack-of-salt', 'pepper-pouch', null, null],
  counterAt: (t) =>
    t >= 7600 && t < 9000
      ? [null, 'pepper-pouch', null, 'cinnamon-bundle']
      : ['saffron-pouch', 'pepper-pouch', null, 'cinnamon-bundle'],
};
const swipeThief = pt(262, 178);
const swipeGlance = glance(
  'merchant',
  'merchant',
  'front',
  merchantFoot(swipeStall),
  swipeThief,
  'clear',
  2900,
);
const SWIPE_RELEASE_1 = 3300;
const SWIPE_PRESS_2 = 5500;
const SWIPE_DONE = 7600;

const swipe: RulesScript = {
  ...EMPTY,
  id: 'swipe',
  loopMs: SWIPE_LOOP,
  stillMs: 3150,
  stalls: [swipeStall],
  actors: [
    {
      id: 'merchant',
      rig: 'merchant',
      tints: MERCHANT,
      scale: swipeStall.unit / 3,
      pos: still(merchantFoot(swipeStall).x, merchantFoot(swipeStall).y),
      stall: { id: 'spices', depth: () => 0 },
      steps: [
        step(0, 'front', 'idle'),
        ...swipeGlance.steps,
        step(swipeGlance.end, 'front', 'idle'),
      ],
    },
    citizen('thief', OUTFITS.thief, {
      pos: path(
        [
          [0, 420, 178],
          [1100, swipeThief.x, swipeThief.y],
        ],
        true,
      ),
      alpha: (t) => Math.min(edgeFade(SWIPE_LOOP)(t), clamp01((8900 - t) / 400)),
      steps: [
        step(0, 'left', 'walk'),
        step(1100, 'left', 'browse'),
        step(SWIPE_RELEASE_1, 'left', 'idle'),
        step(SWIPE_PRESS_2, 'left', 'browse'),
        step(SWIPE_DONE, 'left', 'idle'),
      ],
    }),
  ],
  props: [
    {
      id: 'loot',
      frame: 'saffron-pouch',
      size: 30,
      pos: (t) =>
        t < SWIPE_DONE || t >= 8800
          ? null
          : lerpPt(
              pt(40 + 16 * 1.9, 14 + 64.5 * 1.9),
              pt(swipeThief.x - 6, swipeThief.y - 56),
              easeOutQuad(phase(t, SWIPE_DONE, SWIPE_DONE + 600)),
            ),
    },
  ],
  fx: [swipeGlance.swoosh],
  labels: [
    label({
      text: 'LET GO!',
      at: pt(swipeThief.x + 30, swipeThief.y - 120),
      from: 2950,
      to: 3900,
      size: 28,
      tone: 'danger',
    }),
    label({
      text: 'GOT IT',
      at: pt(swipeThief.x + 30, swipeThief.y - 120),
      from: 7650,
      to: 8800,
      size: 28,
      tone: 'gold',
    }),
  ],
  phone: {
    items: ['saffron-pouch', 'pepper-pouch', 'cinnamon-bundle'],
    state: (t) =>
      ctl({
        mode: 'stall',
        highlight: 'grab',
        press:
          (t >= 1300 && t < SWIPE_RELEASE_1) || (t >= SWIPE_PRESS_2 && t < SWIPE_DONE)
            ? 'grab'
            : null,
        hold:
          t < 4500 ? hold(1300, SWIPE_RELEASE_1, 0.85)(t) : hold(SWIPE_PRESS_2, SWIPE_DONE, 1)(t),
      }),
  },
};

// ---- card 4: Pickpocket ------------------------------------------------------------------------

const PICK_LOOP = 9600;
const pickShopper = path([
  [0, 130, 196],
  [1500, 200, 196],
  [5300, 200, 196],
  [6100, 246, 196],
]);
const pickThief = path([
  [0, -30, 196],
  [1500, 118, 196],
  [5300, 118, 196],
  [6100, 164, 196],
]);
const pickGlance = glance(
  'shopper',
  'citizen',
  'right',
  pickShopper(3300),
  pickThief(3300),
  'clear',
  3300,
);

const pickpocket: RulesScript = {
  ...EMPTY,
  id: 'pickpocket',
  loopMs: PICK_LOOP,
  stillMs: 3450,
  actors: [
    citizen('shopper', OUTFITS.a, {
      pos: pickShopper,
      scale: 1.25,
      alpha: edgeFade(PICK_LOOP),
      steps: [
        step(0, 'right', 'walk'),
        step(1500, 'right', 'idle'),
        ...pickGlance.steps,
        step(pickGlance.end, 'right', 'idle'),
        step(5300, 'right', 'walk'),
        step(6100, 'right', 'idle'),
      ],
    }),
    citizen('thief', OUTFITS.thief, {
      pos: pickThief,
      scale: 1.25,
      alpha: edgeFade(PICK_LOOP),
      steps: [
        step(0, 'right', 'walk'),
        step(1500, 'right', 'idle'),
        step(1900, 'right', 'pickpocket'),
        step(3700, 'right', 'idle'),
        step(5300, 'right', 'walk'),
        step(6100, 'right', 'idle'),
        step(6500, 'right', 'pickpocket'),
        step(8500, 'right', 'idle'),
      ],
    }),
  ],
  fx: [pickGlance.swoosh],
  coins: [{ t: 8500, from: { actor: 'shopper' }, to: { actor: 'thief' }, ms: 600 }],
  labels: [
    label({ text: 'LET GO!', at: pt(150, 40), from: 3300, to: 4300, size: 28, tone: 'danger' }),
    label({ text: '+6', at: pt(168, 66), from: 9000 - 450, to: 9400, size: 28, tone: 'gold' }),
  ],
  phone: {
    state: (t) => {
      const near = (t >= 1500 && t < 3800) || (t >= 6100 && t < 8700);
      const walking = t < 1500 || (t >= 5300 && t < 6100);
      return ctl({
        highlight: walking ? 'stick' : 'main',
        stick: walking ? pt(0.8, 0) : NO_STICK,
        press: walking
          ? 'stick'
          : (t >= 1900 && t < 3700) || (t >= 6500 && t < 8500)
            ? 'main'
            : null,
        main: near ? 'PICKPOCKET' : '',
        hold: t < 5000 ? hold(1900, 3700, 0.7)(t) : hold(6500, 8500, 1)(t),
      });
    },
  },
};

// ---- card 5: Distract --------------------------------------------------------------------------

const DISTRACT_LOOP = 10000;
const distractStall: StallDef = {
  id: 'pots',
  shop: 'pottery',
  x: 40,
  y: 14,
  unit: 1.9,
  counter: ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
  shelf: ['painted-vase', 'amphora', 'wine-amphora', null],
};
const dMerchant = merchantFoot(distractStall);
const COIN_AT = pt(330, 212);
const EXIT_AT = pt(170, 190);
const distractOut = path([
  [2100, EXIT_AT.x, EXIT_AT.y],
  [3100, COIN_AT.x - 24, COIN_AT.y],
  [3900, COIN_AT.x - 24, COIN_AT.y],
  [4900, EXIT_AT.x, EXIT_AT.y],
]);
const AWAY = (t: number) => t >= 2100 && t < 4950;

const distract: RulesScript = {
  ...EMPTY,
  id: 'distract',
  loopMs: DISTRACT_LOOP,
  stillMs: 1750,
  stalls: [distractStall],
  actors: [
    {
      id: 'merchant',
      rig: 'merchant',
      tints: MERCHANT,
      scale: distractStall.unit / 3,
      pos: still(dMerchant.x, dMerchant.y),
      alpha: (t) => (AWAY(t) ? 0 : 1),
      stall: {
        id: 'pots',
        // Asked about a back-shelf item: he walks to the shelf and turns his back.
        depth: (t) =>
          t < 6300 ? 0 : t < 6900 ? phase(t, 6300, 6900) : t < 8100 ? 1 : 1 - phase(t, 8100, 8700),
      },
      steps: [
        step(0, 'front', 'idle'),
        step(1500, 'front', 'idle'),
        step(6300, 'back', 'walk'),
        step(6900, 'back', 'idle'),
        step(8100, 'front', 'walk', { hold: 'wine-amphora' }),
        step(8700, 'front', 'idle', { hold: null }),
      ],
    },
    {
      id: 'merchantOut',
      rig: 'merchant',
      tints: MERCHANT,
      scale: distractStall.unit / 3,
      pos: distractOut,
      alpha: (t) => (AWAY(t) ? 1 : 0),
      steps: [
        step(0, 'right', 'idle'),
        step(2100, 'right', 'walk'),
        step(3100, 'right', 'idle'),
        step(3950, 'left', 'walk'),
      ],
    },
    citizen('you', OUTFITS.you, {
      pos: path(
        [
          [0, 560, 206],
          [900, 296, 200],
        ],
        true,
      ),
      alpha: edgeFade(DISTRACT_LOOP),
      steps: [
        step(0, 'left', 'walk'),
        step(900, 'right', 'idle'),
        step(1000, 'right', 'throw'),
        step(1800, 'left', 'idle'),
      ],
    }),
  ],
  fx: [
    { t: 1850, kind: 'questionBubble', at: { actor: 'merchant', attach: 'head-top' } },
    { t: 5300, kind: 'questionBubble', at: { actor: 'merchant', attach: 'head-top' } },
  ],
  coins: [{ t: 1380, from: { actor: 'you' }, to: COIN_AT, ms: 700, restMs: 1700 }],
  labels: [
    label({
      text: 'TOSS A COIN',
      at: pt(480, 44),
      from: 800,
      to: 4600,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'ASK ABOUT THE BACK SHELF',
      at: pt(480, 44),
      from: 5100,
      to: 9000,
      size: 24,
      tone: 'travertine',
    }),
  ],
  phone: {
    state: (t) => {
      if (t < 5000)
        return ctl({
          highlight: 'toss',
          press: t >= 950 && t < 1900 ? 'toss' : null,
        });
      return ctl({
        mode: 'dialog',
        highlight: 'ask',
        press: t >= 5600 && t < 6100 ? 'ask' : null,
      });
    },
  },
};

// ---- card 6: Guards ----------------------------------------------------------------------------

const GUARD_LOOP = 9400;
const stallA: StallDef = {
  id: 'a',
  shop: 'clothing',
  x: 14,
  y: 12,
  unit: 1.9,
  counter: ['sandals', 'tunic', null, 'wool-cloak'],
  shelf: [null, null, null, null],
};
const stallB: StallDef = {
  id: 'b',
  shop: 'wine',
  x: 282,
  y: 12,
  unit: 1.9,
  counter: ['jug-of-cheap-wine', 'wine-amphora', null, 'fine-vintage'],
  shelf: [null, null, null, null],
};
const guardAt = pt(660, 168);
const guardThief = path([
  [0, 440, 204],
  [2900, 440, 204],
  [3700, 256, 204],
  [4600, 256, 92],
  [5300, 256, 92],
  [5800, 256, 212],
  [6700, 300, 222],
  [8600, 440, 222],
]);
/** World angle (y un-squashed) from the guard to the thief. */
const toThief = (t: number): number => {
  const p = guardThief(t);
  return Math.atan2((p.y - guardAt.y) / GF, p.x - guardAt.x);
};
const sweepIdle = track([
  [0, 3.5],
  [1400, 3.2],
  [6300, 3.05],
  [9400, 3.5],
]);
const alertW = (t: number) => (t >= 2700 && t < 4500 ? 1 : 0);
const guardGlance = glance(
  'merchantB',
  'merchant',
  'front',
  merchantFoot(stallB),
  pt(440, 204),
  'caught',
  1000,
);

const guards: RulesScript = {
  ...EMPTY,
  id: 'guards',
  loopMs: GUARD_LOOP,
  stillMs: 3500,
  stalls: [stallA, stallB],
  actors: [
    {
      id: 'merchantB',
      rig: 'merchant',
      tints: MERCHANT_2,
      scale: stallB.unit / 3,
      pos: still(merchantFoot(stallB).x, merchantFoot(stallB).y),
      stall: { id: 'b', depth: () => 0 },
      steps: [
        step(0, 'front', 'idle'),
        ...guardGlance.steps,
        step(4200, 'front', 'glanceBack'),
        step(4800, 'front', 'idle'),
      ],
    },
    {
      id: 'merchantA',
      rig: 'merchant',
      tints: MERCHANT,
      scale: stallA.unit / 3,
      pos: still(merchantFoot(stallA).x, merchantFoot(stallA).y),
      stall: { id: 'a', depth: () => 0 },
      steps: [step(0, 'front', 'idle')],
    },
    {
      id: 'guard',
      rig: 'guard',
      tints: GUARD,
      pos: still(guardAt.x, guardAt.y),
      alpha: edgeFade(GUARD_LOOP),
      steps: [step(0, 'left', 'idle')],
    },
    citizen('thief', OUTFITS.thief, {
      pos: guardThief,
      alpha: edgeFade(GUARD_LOOP),
      steps: [
        step(0, 'left', 'browse'),
        step(2900, 'left', 'run'),
        step(3700, 'back', 'run'),
        step(4600, 'back', 'idle'),
        step(5800, 'front', 'walk'),
        step(6700, 'right', 'walk'),
        step(8400, 'right', 'idle'),
      ],
    }),
    crosser('n1', OUTFITS.a, 228, 5000, 8800),
    crosser('n2', OUTFITS.c, 214, 5200, 9000),
  ],
  cones: [
    {
      actor: 'guard',
      dir: (t) => {
        const w = clamp01(phase(t, 1400, 2000)) * (1 - clamp01(phase(t, 4400, 5200)));
        const sweep = sweepIdle(t);
        return sweep + (toThief(t) - sweep) * w;
      },
      half: 0.5,
      range: 470,
      alert: (t) => alertW(t) > 0,
      blockers: [stallBox(stallA), stallBox(stallB)],
    },
  ],
  fx: [
    guardGlance.swoosh,
    { t: guardGlance.lookEnd, kind: 'thiefBubble', at: { actor: 'merchantB', attach: 'head-top' } },
    { t: 2750, kind: 'alertBang', at: { actor: 'guard', attach: 'head-top' } },
  ],
  labels: [
    label({
      text: 'OUT OF SIGHT',
      at: pt(256, 54),
      from: 4300,
      to: 5500,
      size: 22,
      tone: 'travertine',
    }),
    label({ text: 'BLEND IN', at: pt(380, 150), from: 6500, to: 8500, size: 24, tone: 'gold' }),
  ],
  phone: {
    state: (t) => {
      const v =
        t < 2900
          ? null
          : t < 3700
            ? pt(-1, 0.1)
            : t < 4600
              ? pt(0, -1)
              : t < 5800
                ? null
                : t < 6700
                  ? pt(0.2, 1)
                  : t < 8400
                    ? pt(0.7, 0)
                    : null;
      return ctl({ highlight: 'stick', stick: v, press: v ? 'stick' : null });
    },
  },
};

// ---- card 7: Catch other thieves ---------------------------------------------------------------

const CATCH_LOOP = 10400;
const catchStall: StallDef = {
  id: 'jewels',
  shop: 'jewelry',
  x: 40,
  y: 14,
  unit: 1.9,
  counter: ['gold-necklace', 'bronze-ring', null, 'gem-ring'],
  shelf: [null, null, null, null],
};
const catchThiefA = pt(262, 178);
const catchMe = path([
  [0, 520, 184],
  [1300, 340, 184],
  [4400, 340, 184],
]);
const guardRun = path([
  [5600, 250, 112],
  [7500, 520, 168],
]);

const catchCard: RulesScript = {
  ...EMPTY,
  id: 'catch',
  loopMs: CATCH_LOOP,
  stillMs: 2900,
  stalls: [catchStall],
  actors: [
    {
      id: 'merchant',
      rig: 'merchant',
      tints: MERCHANT_2,
      scale: catchStall.unit / 3,
      pos: still(merchantFoot(catchStall).x, merchantFoot(catchStall).y),
      stall: { id: 'jewels', depth: () => 0 },
      steps: [step(0, 'front', 'idle')],
    },
    // Part one: a thief caught mid-steal by the player.
    citizen('victim', OUTFITS.d, {
      pos: still(catchThiefA.x, catchThiefA.y),
      alpha: (t) => within(0, 4700, 300)(t),
      steps: [step(0, 'left', 'browse'), step(2700, 'front', 'handsUp')],
    }),
    citizen('you', OUTFITS.you, {
      pos: catchMe,
      alpha: (t) => within(0, 4700, 300)(t),
      steps: [step(0, 'left', 'walk'), step(1300, 'left', 'idle'), step(2400, 'left', 'idle')],
    }),
    // Part two: a tip-off, and the guard comes.
    citizen('suspect', OUTFITS.f, {
      pos: still(500, 176),
      alpha: (t) => within(5000, 10100, 300)(t),
      steps: [step(0, 'front', 'idle'), step(7800, 'front', 'caught')],
    }),
    citizen('hidden', OUTFITS.you, {
      pos: still(290, 190),
      alpha: (t) => within(5000, 10100, 300)(t),
      steps: [step(0, 'right', 'idle')],
    }),
    citizen('bystander', OUTFITS.b, {
      pos: still(396, 160),
      alpha: (t) => within(5000, 10100, 300)(t),
      steps: [step(0, 'left', 'idle')],
    }),
    {
      id: 'guard',
      rig: 'guard',
      tints: GUARD,
      pos: guardRun,
      alpha: (t) => within(5300, 10100, 300)(t),
      steps: [step(0, 'right', 'idle'), step(5600, 'right', 'jog'), step(7500, 'right', 'idle')],
    },
  ],
  fx: [
    { t: 2700, kind: 'caughtBurst', at: { actor: 'victim' } },
    { t: 7800, kind: 'caughtBurst', at: { actor: 'suspect' } },
  ],
  coins: [{ t: 2800, from: { actor: 'victim' }, to: { actor: 'you' }, ms: 650 }],
  labels: [
    label({
      text: 'CATCH! A THIEF MID-STEAL',
      at: pt(470, 40),
      from: 700,
      to: 4500,
      size: 24,
      tone: 'travertine',
    }),
    label({ text: '+9', at: pt(340, 66), from: 3500, to: 4600, size: 28, tone: 'gold' }),
    label({
      text: 'TIP THE GUARD',
      at: pt(470, 40),
      from: 5300,
      to: 10000,
      size: 24,
      tone: 'travertine',
    }),
  ],
  phone: {
    state: (t) => {
      if (t < 5000)
        return ctl({ highlight: 'catch', press: t >= 2450 && t < 3000 ? 'catch' : null });
      return ctl({ highlight: 'tip', press: t >= 5450 && t < 5900 ? 'tip' : null });
    },
  },
};

/** Every card's scene, in card order (matches `RULES_COPY`). */
export const RULES_SCRIPTS: readonly RulesScript[] = [
  blend,
  denarii,
  swipe,
  pickpocket,
  distract,
  guards,
  catchCard,
];

export { BOX_H, BOX_W };
