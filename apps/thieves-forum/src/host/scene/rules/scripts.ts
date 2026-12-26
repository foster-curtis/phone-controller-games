// The seven How to play scene scripts (SPEC §6.19), one per card in `src/content/rules.ts`. Each is
// pure data and functions of loop time (no clock, no `Math.random`): the runner plays it with the real
// rigs, stalls and effects. Glances use the game's own choreography (`render/glance.ts`), so the
// merchant's wind-up, look and settle match the market. Positions are px in the 1088 × 612 box at the
// live game's scale: stalls and merchants from real layout slots (`stage.ts`), citizens and guards at
// the rig's own scale, customers at the layout's counter position (BUILD_PLAN [TF15-fix-2]). The
// phone panel owns the lower right (x ≥ 670, y ≥ 380), so action there stays above or left of it.
import { balance } from '../../../content/balance';
import type { Outfit } from '../../../content/types';
import { GROUND_FACTOR } from '../../render/camera';
import { facingView, glanceSteps as planSteps, planGlance } from '../../render/glance';
import { guardTints, merchantTints } from '../../render/tones';
import type { Facing4, GlanceOutcome, GlanceRig } from '../../render/types';
import { stallStage, type StallStage } from './stage';
import { clamp01, easeInOutQuad, easeOutQuad, phase, track, type Keyframe } from './timeline';
import {
  BOX_H,
  BOX_W,
  UI_K,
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

/** A stall as a cone blocker: its box down to the counter front (customers stand in front of it). */
const stallBox = (s: StallDef): Box => ({ x: s.x, y: s.y, w: 104 * s.unit, h: 87 * s.unit });

/** A stall def for a stage (scale and position from the layout slot). */
const stallDef = (
  id: string,
  st: StallStage,
  rest: Pick<StallDef, 'counter' | 'shelf' | 'counterAt'>,
): StallDef => ({
  id,
  shop: st.slot.shop,
  slot: st.slot.id,
  x: st.x,
  y: st.y,
  unit: st.unit,
  ...rest,
});

/** Counter item spots (stall units, x; y is 64.5): `render/stall.ts` COUNTER_SPOTS. */
const SPOT_X = [16, 30, 74, 88] as const;
const spot = (st: StallStage, i: number): Pt => st.unitPt(SPOT_X[i]!, 64.5);
/** Item icon px on the counter and in flight. */
const ITEM_PX = 36;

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

/**
 * The warning before he turns (SPEC §6.6, §11 #51): the glance's wind-up alone, aimed at the middle of
 * his counter. The caller turns him at `windupEnd`: no look and no settle, as in the market.
 */
function turnWarning(actor: string, f: Facing4, from: Pt, counter: Pt, t0: number) {
  const g = glance(actor, 'merchant', f, from, counter, 'clear', t0);
  return { step: g.steps[0]!, swoosh: g.swoosh };
}

/** Label sizes are authored for the first 720 px box: scale them to this one. */
const label = (l: LabelDef): LabelDef => ({ ...l, size: Math.round(l.size * UI_K) });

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
    [0, 453, 417],
    [2600, 453, 417],
    [7600, 906, 408],
  ])(t);

const blend: RulesScript = {
  ...EMPTY,
  id: 'blend',
  loopMs: BLEND_LOOP,
  stillMs: 1500,
  actors: [
    crosser('n1', OUTFITS.a, 355, 400, 6800),
    crosser('n2', OUTFITS.b, 430, 0, 5600, false),
    crosser('n3', OUTFITS.c, 499, 1800, 7800),
    crosser('n4', OUTFITS.d, 378, 2800, 8200, false),
    crosser('n5', OUTFITS.e, 476, 0, 4800),
    crosser('n6', OUTFITS.f, 340, 4400, 8400, false),
    citizen('you', OUTFITS.you, {
      pos: blendYou,
      alpha: edgeFade(BLEND_LOOP),
      steps: [step(0, 'front', 'idle'), step(2600, 'right', 'walk')],
      ring: { from: 0, to: 2600 },
    }),
    // The outfit card as the phone shows it: the same outfit, on a travertine circle.
    citizen('card', OUTFITS.you, {
      pos: still(900, 227),
      scale: 0.9,
      alpha: edgeFade(BLEND_LOOP),
      steps: [step(0, 'front', 'idle')],
    }),
  ],
  decor: [{ kind: 'disc', x: 900, y: 147, r: 70 }],
  labels: [
    label({
      text: 'THIS IS YOU',
      at: pt(900, 290),
      from: 0,
      to: BLEND_LOOP - 200,
      size: 20,
      tone: 'gold',
    }),
    label({
      text: 'YOU',
      at: () => pt(blendYou(0).x, 210),
      from: 200,
      to: 2500,
      size: 22,
      tone: 'gold',
    }),
    label({
      text: 'WHICH ONE IS YOU?',
      at: pt(453, 60),
      from: 3400,
      to: 7700,
      size: 26,
      tone: 'travertine',
    }),
  ],
};

// ---- card 2: Most denarii wins -----------------------------------------------------------------

/** Left edge of the single-stall scenes' stall (px): leaves room to walk in and the labels. */
const STALL_X = 190;

const DENARII_LOOP = 9400;
/** Layout slot 2 (the center top-row pottery stall), placed top-left of the scene. */
const potsStage = stallStage(2, STALL_X, 56);
const denariiStall = stallDef('pots', potsStage, {
  counter: ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
  shelf: ['painted-vase', 'amphora', null, null],
  counterAt: (t) =>
    t >= 1900 && t < 5600
      ? [null, 'clay-cup', 'oil-lamp', 'painted-vase']
      : t >= 6900
        ? ['amphora', 'clay-cup', null, 'painted-vase']
        : ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
});
const denariiMerchant = merchantFoot(denariiStall);
/** At the counter by the amphora, and by the lamp. */
const AT_AMPHORA = potsStage.at(0.15);
const AT_LAMP = potsStage.at(0.75);
const FOOT_Y = AT_AMPHORA.y;
const SELL_X = 580;
const denariiYou = path([
  [0, 660, FOOT_Y],
  [1300, AT_AMPHORA.x, FOOT_Y],
  [2600, AT_AMPHORA.x, FOOT_Y],
  [3700, SELL_X, FOOT_Y],
  [5200, SELL_X, FOOT_Y],
  [6200, AT_LAMP.x, FOOT_Y],
  [8300, AT_LAMP.x, FOOT_Y],
]);
const denariiPurse = (t: number): string => (t < 1500 ? '12 d' : t < 4600 ? '8 d' : '20 d');
const PACK = (t: number, p: Pt = denariiYou(t)): Pt => pt(p.x, p.y - 66);
/** He turns back to a counter you are at, with his warning first (F1). */
const DENARII_TURN = 8800;
const denariiWarning = turnWarning(
  'merchant',
  'back',
  denariiMerchant,
  potsStage.at(0.5),
  DENARII_TURN - balance.merchants.windupMs,
);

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
      scale: potsStage.merchantScale,
      pos: still(denariiMerchant.x, denariiMerchant.y),
      stall: { id: 'pots', depth: () => 0 },
      // His back is turned while the lamp goes: no grab starts while he sees you (§6.6, C5).
      steps: [
        step(0, 'front', 'idle'),
        step(6400, 'back', 'idle'),
        denariiWarning.step,
        step(DENARII_TURN, 'front', 'idle'),
      ],
    },
    citizen('you', OUTFITS.you, {
      pos: denariiYou,
      alpha: edgeFade(DENARII_LOOP),
      steps: [
        step(0, 'left', 'walk'),
        // At the counter, facing the stall.
        step(1300, 'back', 'idle'),
        step(2600, 'right', 'walk'),
        step(3700, 'right', 'idle'),
        step(5200, 'left', 'walk'),
        step(6200, 'back', 'idle'),
        step(6400, 'back', 'browse'),
        step(7800, 'back', 'idle'),
      ],
    }),
    citizen('shopper', OUTFITS.c, {
      pos: still(SELL_X + 80, FOOT_Y),
      alpha: edgeFade(DENARII_LOOP),
      steps: [step(0, 'left', 'idle')],
    }),
  ],
  props: [
    // Buy: the amphora comes off the counter into the pack.
    {
      id: 'bought',
      frame: 'amphora',
      size: ITEM_PX,
      pos: (t) =>
        t < 1900 || t >= 3700
          ? null
          : t < 2500
            ? lerpPt(spot(potsStage, 0), PACK(t), easeOutQuad(phase(t, 1900, 2500)))
            : PACK(t),
    },
    // Sell: it changes hands to the shopper.
    {
      id: 'sold',
      frame: 'amphora',
      size: ITEM_PX,
      pos: (t) =>
        t < 3900 || t >= 5600
          ? null
          : lerpPt(PACK(t), pt(SELL_X + 70, FOOT_Y - 66), easeOutQuad(phase(t, 3900, 4400))),
    },
    // Help yourself: a lamp comes off the counter with no coin at all.
    {
      id: 'taken',
      frame: 'oil-lamp',
      size: ITEM_PX,
      pos: (t) =>
        t < 7000 || t >= 8300
          ? null
          : t < 7600
            ? lerpPt(spot(potsStage, 2), PACK(t), easeOutQuad(phase(t, 7000, 7600)))
            : PACK(t),
    },
  ],
  fx: [denariiWarning.swoosh],
  coins: [
    { t: 1400, from: { actor: 'you' }, to: potsStage.unitPt(30, 62), ms: 600 },
    { t: 4300, from: { actor: 'shopper' }, to: { actor: 'you' }, ms: 650 },
  ],
  labels: [
    label({
      text: 'BUY CHEAP',
      at: pt(800, 130),
      from: 1000,
      to: 3000,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'SELL HIGHER',
      at: pt(800, 130),
      from: 3900,
      to: 5700,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'OR HELP YOURSELF',
      at: pt(800, 130),
      from: 6300,
      to: 8700,
      size: 24,
      tone: 'gold',
    }),
    label({
      text: denariiPurse,
      at: pt(960, 40),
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

const SWIPE_LOOP = 10800;
/** Layout slot 7 (middle-row spices). */
const spiceStage = stallStage(7, STALL_X, 56);
const swipeStall = stallDef('spices', spiceStage, {
  counter: ['saffron-pouch', 'pepper-pouch', null, 'cinnamon-bundle'],
  shelf: ['sack-of-salt', 'pepper-pouch', null, null],
  counterAt: (t) =>
    t >= SWIPE_DONE && t < 10400
      ? [null, 'pepper-pouch', null, 'cinnamon-bundle']
      : ['saffron-pouch', 'pepper-pouch', null, 'cinnamon-bundle'],
});
const swipeThief = spiceStage.at(0.2);
const swipeCustomer = spiceStage.at(0.62);
/** The thief reaches the counter. */
const SWIPE_AT = 1100;
/** He faces the thief until here (GRAB greyed, C5), then turns to serve the customer. */
const SWIPE_TURN = 2700;
/** First grab: he starts to glance back mid-hold, and the thief lets go on the wind-up. */
const SWIPE_PRESS = 3000;
const SWIPE_RELEASE = 4200;
const swipeGlance = glance(
  'merchant',
  'merchant',
  'right',
  merchantFoot(swipeStall),
  swipeThief,
  'clear',
  3500,
);
/** The saffron pouch's grab time: the base plus its weight and value. */
const SWIPE_GRAB_MS = balance.grab.baseMs + 300;
const SWIPE_AGAIN = 6100;
const SWIPE_DONE = SWIPE_AGAIN + SWIPE_GRAB_MS;
const SWIPE_BACK = 9200;
/** The customer has left: he warns before he turns back to the thief (F1). */
const swipeWarning = turnWarning(
  'merchant',
  'right',
  merchantFoot(swipeStall),
  spiceStage.at(0.5),
  SWIPE_BACK - balance.merchants.windupMs,
);
/** Where he sees the thief: facing the counter, or a look landed (not the wind-up). */
const swipeWatched = (t: number): boolean =>
  (t >= SWIPE_AT && t < SWIPE_TURN) ||
  (t >= swipeGlance.windupEnd && t < swipeGlance.lookEnd) ||
  t >= SWIPE_BACK;
const swipeGrabbing = (t: number): boolean =>
  (t >= SWIPE_PRESS && t < SWIPE_RELEASE) || (t >= SWIPE_AGAIN && t < SWIPE_DONE);

const swipe: RulesScript = {
  ...EMPTY,
  id: 'swipe',
  loopMs: SWIPE_LOOP,
  stillMs: 7200,
  stalls: [swipeStall],
  actors: [
    {
      id: 'merchant',
      rig: 'merchant',
      tints: MERCHANT,
      scale: spiceStage.merchantScale,
      pos: still(merchantFoot(swipeStall).x, merchantFoot(swipeStall).y),
      stall: { id: 'spices', depth: () => 0 },
      steps: [
        step(0, 'front', 'idle'),
        step(SWIPE_TURN, 'right', 'idle'),
        ...swipeGlance.steps,
        step(swipeGlance.end, 'right', 'idle'),
        swipeWarning.step,
        step(SWIPE_BACK, 'front', 'idle'),
      ],
    },
    citizen('thief', OUTFITS.thief, {
      pos: path(
        [
          [0, 500, swipeThief.y],
          [1100, swipeThief.x, swipeThief.y],
        ],
        true,
      ),
      alpha: (t) => Math.min(edgeFade(SWIPE_LOOP)(t), clamp01((10300 - t) / 400)),
      steps: [
        step(0, 'left', 'walk'),
        // At the counter, facing it.
        step(SWIPE_AT, 'back', 'idle'),
        step(SWIPE_PRESS, 'back', 'browse'),
        step(SWIPE_RELEASE, 'back', 'idle'),
        step(SWIPE_AGAIN, 'back', 'browse'),
        step(SWIPE_DONE, 'back', 'idle'),
      ],
    }),
    citizen('customer', OUTFITS.c, {
      pos: path([
        [0, BOX_W + 70, swipeCustomer.y],
        [1500, swipeCustomer.x, swipeCustomer.y],
        [7900, swipeCustomer.x, swipeCustomer.y],
        [9400, BOX_W + 70, swipeCustomer.y],
      ]),
      alpha: edgeFade(SWIPE_LOOP),
      steps: [step(0, 'left', 'walk'), step(1500, 'back', 'idle'), step(7900, 'right', 'walk')],
    }),
  ],
  props: [
    {
      id: 'loot',
      frame: 'saffron-pouch',
      size: ITEM_PX,
      pos: (t) =>
        t < SWIPE_DONE || t >= 10200
          ? null
          : lerpPt(
              spot(spiceStage, 0),
              pt(swipeThief.x - 6, swipeThief.y - 66),
              easeOutQuad(phase(t, SWIPE_DONE, SWIPE_DONE + 600)),
            ),
    },
  ],
  fx: [swipeGlance.swoosh, swipeWarning.swoosh],
  labels: [
    label({
      text: 'WATCHING: NO GRAB',
      at: pt(780, 140),
      from: 1300,
      to: 2600,
      size: 26,
      tone: 'danger',
    }),
    label({
      text: 'SERVING SOMEONE: GRAB',
      at: pt(780, 140),
      from: 2750,
      to: 3600,
      size: 26,
      tone: 'travertine',
    }),
    label({
      text: 'LET GO!',
      at: pt(780, 140),
      from: 3700,
      to: 5600,
      size: 28,
      tone: 'danger',
    }),
    label({
      text: 'GOT IT',
      at: pt(780, 140),
      from: SWIPE_DONE + 50,
      to: 10200,
      size: 28,
      tone: 'gold',
    }),
  ],
  phone: {
    items: ['saffron-pouch', 'pepper-pouch', 'cinnamon-bundle'],
    state: (t) => {
      // The released first grab drains; the second fills the bar.
      const first = hold(SWIPE_PRESS, SWIPE_RELEASE, (SWIPE_RELEASE - SWIPE_PRESS) / SWIPE_GRAB_MS);
      return ctl({
        mode: 'stall',
        highlight: 'grab',
        press: swipeGrabbing(t) ? 'grab' : null,
        hold: t < SWIPE_AGAIN ? first(t) : hold(SWIPE_AGAIN, SWIPE_DONE, 1)(t),
        watched: swipeWatched(t),
      });
    },
  },
};

// ---- card 4: Pickpocket ------------------------------------------------------------------------

const PICK_LOOP = 10600;
const PICK_Y = 300;
/** The thief arrives to find the shopper facing them: PICKPOCKET greyed until they turn (C5). */
const PICK_AT = 1500;
const PICK_AWAY = 2800;
/** First hold, walking with the shopper (C4 D6), who stops to warn before turning (F3). */
const PICK_FIRST = 3000;
const PICK_WARN = 3600;
const PICK_RELEASE = 4400;
const pickGlance = glance(
  'shopper',
  'citizen',
  'right',
  pt(367, PICK_Y),
  pt(243, PICK_Y),
  'clear',
  PICK_WARN,
);
/** The shopper found nothing and walks on; the second hold runs to the end. */
const PICK_AGAIN = pickGlance.end;
const PICK_STOP = PICK_AGAIN + 1600;
const PICK_DONE = PICK_AGAIN + balance.pickpocket.holdMs;
const pickShopper = path([
  [0, 196, PICK_Y],
  [PICK_AT, 302, PICK_Y],
  [PICK_FIRST, 302, PICK_Y],
  [PICK_WARN, 367, PICK_Y],
  [PICK_AGAIN, 367, PICK_Y],
  [PICK_STOP, 540, PICK_Y],
]);
const pickThief = path([
  [0, -45, PICK_Y],
  [PICK_AT, 178, PICK_Y],
  [PICK_FIRST, 178, PICK_Y],
  [PICK_WARN, 243, PICK_Y],
  [PICK_AGAIN, 243, PICK_Y],
  [PICK_STOP, 416, PICK_Y],
]);
const pickWalking = (t: number): boolean =>
  (t >= PICK_FIRST && t < PICK_WARN) || (t >= PICK_AGAIN && t < PICK_STOP);

const pickpocket: RulesScript = {
  ...EMPTY,
  id: 'pickpocket',
  loopMs: PICK_LOOP,
  stillMs: 4100,
  actors: [
    citizen('shopper', OUTFITS.a, {
      pos: pickShopper,
      alpha: edgeFade(PICK_LOOP),
      steps: [
        step(0, 'right', 'walk'),
        // Turned to the thief: a start is refused (C5).
        step(PICK_AT, 'left', 'idle'),
        step(PICK_AWAY, 'right', 'idle'),
        step(PICK_FIRST, 'right', 'walk'),
        // Wind-up, look, and back: the thief let go in time.
        ...pickGlance.steps,
        step(PICK_AGAIN, 'right', 'walk'),
        step(PICK_STOP, 'right', 'idle'),
      ],
    }),
    citizen('thief', OUTFITS.thief, {
      pos: pickThief,
      alpha: edgeFade(PICK_LOOP),
      steps: [
        step(0, 'right', 'walk'),
        step(PICK_AT, 'right', 'idle'),
        step(PICK_FIRST, 'right', 'walk'),
        step(PICK_WARN, 'right', 'pickpocket'),
        step(PICK_RELEASE, 'right', 'idle'),
        step(PICK_AGAIN, 'right', 'walk'),
        step(PICK_STOP, 'right', 'pickpocket'),
        step(PICK_DONE, 'right', 'idle'),
      ],
    }),
  ],
  fx: [pickGlance.swoosh],
  coins: [{ t: PICK_DONE, from: { actor: 'shopper' }, to: { actor: 'thief' }, ms: 600 }],
  labels: [
    label({
      text: 'WATCHING YOU: WAIT',
      at: pt(300, 110),
      from: PICK_AT + 200,
      to: PICK_AWAY,
      size: 26,
      tone: 'danger',
    }),
    label({
      text: 'WALK WITH THEM',
      at: pt(300, 110),
      from: PICK_FIRST,
      to: PICK_WARN,
      size: 26,
      tone: 'travertine',
    }),
    label({
      text: 'LET GO!',
      at: pt(300, 110),
      from: PICK_WARN + 100,
      to: pickGlance.lookEnd,
      size: 28,
      tone: 'danger',
    }),
    label({
      text: 'TRY AGAIN',
      at: pt(300, 110),
      from: PICK_AGAIN,
      to: PICK_DONE,
      size: 26,
      tone: 'travertine',
    }),
    label({
      text: '+6',
      at: pt(500, 130),
      from: PICK_DONE + 300,
      to: PICK_DONE + 1200,
      size: 28,
      tone: 'gold',
    }),
  ],
  phone: {
    state: (t) => {
      const approaching = t < PICK_AT;
      // The real phone's notice delay; a wind-up doesn't grey it (§6.8).
      const notice = balance.pickpocket.watchedAfterMs;
      const watched =
        (t >= PICK_AT + notice && t < PICK_AWAY) ||
        (t >= pickGlance.windupEnd + notice && t < pickGlance.lookEnd);
      const shown = watched || (t >= PICK_AWAY && t < PICK_DONE + 500);
      const holding = (t >= PICK_FIRST && t < PICK_RELEASE) || (t >= PICK_AGAIN && t < PICK_DONE);
      const first = hold(
        PICK_FIRST,
        PICK_RELEASE,
        (PICK_RELEASE - PICK_FIRST) / balance.pickpocket.holdMs,
      );
      return ctl({
        highlight: approaching ? 'stick' : 'main',
        stick: approaching || pickWalking(t) ? pt(0.8, 0) : NO_STICK,
        press: approaching ? 'stick' : holding ? 'main' : null,
        main: shown ? 'PICKPOCKET' : '',
        hold: t < PICK_AGAIN ? first(t) : hold(PICK_AGAIN, PICK_DONE, 1)(t),
        watched,
      });
    },
  },
};

// ---- card 5: Distract --------------------------------------------------------------------------

const DISTRACT_LOOP = 11000;
const distractStage = stallStage(2, STALL_X, 56);
const distractStall = stallDef('pots', distractStage, {
  counter: ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
  shelf: ['painted-vase', 'amphora', 'wine-amphora', null],
  counterAt: (t) =>
    t >= D_GRABBED && t < 10400
      ? [null, 'clay-cup', 'oil-lamp', 'painted-vase']
      : ['amphora', 'clay-cup', 'oil-lamp', 'painted-vase'],
});
const dMerchant = merchantFoot(distractStall);
const D_YOU = distractStage.at(0.85);
const COIN_AT = pt(500, D_YOU.y + 4);
/** The shopper stands on the coin's far side, looks down, bends and picks it up (C4 D8). */
const D_SHOPPER_X = COIN_AT.x + 34;
const D_ARRIVE = 3100;
const D_LOOK = 1000;
const D_PICK = 1500;
const D_SHELF = 6600;
const D_GRAB = 7300;
// A quick grab: done before he turns back at 9000 (SPEC §6.19, #47).
const D_GRABBED = D_GRAB + balance.grab.baseMs;
const dPack = pt(D_YOU.x - 6, D_YOU.y - 66);
/** He warns at the shelf, his last 1200 ms there; the grab's bar fills first (F1). */
const D_BACK = 9000;
const distractWarning = turnWarning(
  'merchant',
  'back',
  dMerchant,
  distractStage.at(0.5),
  D_BACK - balance.merchants.windupMs,
);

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
      scale: distractStage.merchantScale,
      pos: still(dMerchant.x, dMerchant.y),
      stall: {
        id: 'pots',
        // Asked about a back-shelf item: he walks to the shelf, turns his back, and comes back.
        depth: (t) =>
          t < D_SHELF
            ? 0
            : t < D_SHELF + 600
              ? phase(t, D_SHELF, D_SHELF + 600)
              : t < D_BACK
                ? 1
                : 1 - phase(t, D_BACK, D_BACK + 600),
      },
      steps: [
        step(0, 'front', 'idle'),
        step(D_SHELF, 'back', 'walk'),
        step(D_SHELF + 600, 'back', 'idle'),
        distractWarning.step,
        step(D_BACK, 'front', 'walk', { hold: 'wine-amphora' }),
        step(D_BACK + 600, 'front', 'idle', { hold: null }),
      ],
    },
    citizen('shopper', OUTFITS.b, {
      pos: path([
        [0, BOX_W + 70, COIN_AT.y],
        [1700, BOX_W + 70, COIN_AT.y],
        [D_ARRIVE, D_SHOPPER_X, COIN_AT.y],
        [D_ARRIVE + D_LOOK + D_PICK, D_SHOPPER_X, COIN_AT.y],
        [D_ARRIVE + D_LOOK + D_PICK + 1500, BOX_W + 70, COIN_AT.y],
      ]),
      alpha: edgeFade(DISTRACT_LOOP),
      steps: [
        step(0, 'left', 'walk'),
        step(D_ARRIVE, 'left', 'coinLook'),
        step(D_ARRIVE + D_LOOK, 'left', 'coinPickUp'),
        step(D_ARRIVE + D_LOOK + D_PICK, 'right', 'walk'),
      ],
    }),
    citizen('you', OUTFITS.you, {
      pos: path(
        [
          [0, 760, D_YOU.y],
          [900, D_YOU.x, D_YOU.y],
        ],
        true,
      ),
      alpha: (t) => Math.min(edgeFade(DISTRACT_LOOP)(t), clamp01((10500 - t) / 400)),
      steps: [
        step(0, 'left', 'walk'),
        step(900, 'right', 'idle'),
        step(1000, 'right', 'throw'),
        // At the counter, facing the stall.
        step(1800, 'back', 'idle'),
        step(D_GRAB, 'back', 'browse'),
        step(D_GRABBED, 'back', 'idle'),
      ],
    }),
  ],
  props: [
    {
      id: 'loot',
      frame: 'amphora',
      size: ITEM_PX,
      pos: (t) =>
        t < D_GRABBED || t >= 10400
          ? null
          : lerpPt(
              spot(distractStage, 0),
              dPack,
              easeOutQuad(phase(t, D_GRABBED, D_GRABBED + 600)),
            ),
    },
  ],
  fx: [distractWarning.swoosh],
  coins: [
    {
      t: 1380,
      from: { actor: 'you' },
      to: COIN_AT,
      ms: 700,
      // Lies there until the shopper's hand closes on it.
      restMs: D_ARRIVE + D_LOOK + Math.round(D_PICK * 0.6) - 2080,
    },
  ],
  labels: [
    label({
      text: 'TOSS A COIN',
      at: pt(740, 90),
      from: 800,
      to: 3000,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'A SHOPPER PICKS IT UP',
      at: pt(740, 90),
      from: 3100,
      to: 5600,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'ASK ABOUT AN ITEM',
      at: pt(740, 90),
      from: 5900,
      to: 7200,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: 'GRAB BEFORE HE TURNS',
      at: pt(740, 90),
      from: 7300,
      to: 9000,
      size: 24,
      tone: 'gold',
    }),
    label({
      text: 'HE TURNS BACK',
      at: pt(740, 90),
      from: 9000,
      to: 10200,
      size: 24,
      tone: 'travertine',
    }),
  ],
  phone: {
    items: ['amphora', 'clay-cup', 'oil-lamp'],
    state: (t) => {
      if (t < 5700)
        return ctl({
          highlight: 'toss',
          press: t >= 950 && t < 1900 ? 'toss' : null,
        });
      if (t < D_GRAB - 200)
        return ctl({
          mode: 'dialog',
          highlight: 'ask',
          press: t >= 6000 && t < 6500 ? 'ask' : null,
        });
      return ctl({
        mode: 'stall',
        highlight: 'grab',
        press: t >= D_GRAB && t < D_GRABBED ? 'grab' : null,
        hold: hold(D_GRAB, D_GRABBED, 1)(t),
      });
    },
  },
};

// ---- card 6: Guards ----------------------------------------------------------------------------

const GUARD_LOOP = 9400;
/** Layout slots 6 and 7 (middle row), a real alley apart: the gap between them is the hiding place. */
const perfumeStage = stallStage(6, 40, 56);
const spiceStage2 = stallStage(
  7,
  40 + (spiceStage.slot.footprint.x - perfumeStage.slot.footprint.x) * 48,
  56,
);
const stallA = stallDef('a', perfumeStage, {
  counter: ['perfume-vial', 'scented-oil', null, 'perfume-vial'],
  shelf: [null, null, null, null],
});
const stallB = stallDef('b', spiceStage2, {
  counter: ['saffron-pouch', 'pepper-pouch', null, 'cinnamon-bundle'],
  shelf: [null, null, null, null],
});
const ALLEY_X = (perfumeStage.x + perfumeStage.w + spiceStage2.x) / 2;
const LANE_Y = spiceStage2.at(0.5).y;
const THIEF_AT = spiceStage2.at(0.65);
const guardAt = pt(850, LANE_Y);
const guardThief = path([
  [0, THIEF_AT.x, LANE_Y],
  [2900, THIEF_AT.x, LANE_Y],
  [3700, ALLEY_X, LANE_Y],
  [4600, ALLEY_X, 150],
  [5300, ALLEY_X, 150],
  [6000, ALLEY_X, LANE_Y + 8],
  [8100, 700, LANE_Y + 8],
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
/** He shouts here, before the thief bolts; the glance starts its wind-up and look earlier. */
const GUARD_SHOUT = 2600;
const guardGlance = glance(
  'merchantB',
  'merchant',
  'back',
  merchantFoot(stallB),
  THIEF_AT,
  'caught',
  GUARD_SHOUT - balance.merchants.windupMs - balance.merchants.lookMs,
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
      scale: spiceStage2.merchantScale,
      pos: still(merchantFoot(stallB).x, merchantFoot(stallB).y),
      stall: { id: 'b', depth: () => 0 },
      steps: [
        // Back turned as the grab starts (no grab starts while he sees you, C5).
        step(0, 'back', 'idle'),
        ...guardGlance.steps,
        step(4200, 'front', 'glanceBack'),
        step(4800, 'front', 'idle'),
        step(8600, 'back', 'idle'),
      ],
    },
    {
      id: 'merchantA',
      rig: 'merchant',
      tints: MERCHANT,
      scale: perfumeStage.merchantScale,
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
        // Browsing at the counter, facing it; then he bolts for the alley.
        step(0, 'back', 'browse'),
        step(2900, 'left', 'run'),
        step(3700, 'back', 'run'),
        step(4600, 'back', 'idle'),
        step(5300, 'front', 'walk'),
        step(6000, 'right', 'walk'),
        step(8100, 'right', 'idle'),
      ],
    }),
    crosser('n1', OUTFITS.a, LANE_Y + 14, 5000, 8800),
    crosser('n2', OUTFITS.c, LANE_Y + 26, 5200, 9000),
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
      range: 560,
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
      at: pt(ALLEY_X, 28),
      from: 4300,
      to: 5500,
      size: 22,
      tone: 'travertine',
    }),
    label({ text: 'BLEND IN', at: pt(860, 200), from: 6500, to: 8500, size: 24, tone: 'gold' }),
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
                : t < 6000
                  ? pt(0.2, 1)
                  : t < 8100
                    ? pt(0.7, 0)
                    : null;
      return ctl({ highlight: 'stick', stick: v, press: v ? 'stick' : null });
    },
  },
};

// ---- card 7: Catch other thieves ---------------------------------------------------------------

const CATCH_LOOP = 10400;
/** Layout slot 9 (middle-row jewelry). */
const jewelStage = stallStage(9, STALL_X, 56);
const catchStall = stallDef('jewels', jewelStage, {
  counter: ['gold-necklace', 'bronze-ring', null, 'gem-ring'],
  shelf: [null, null, null, null],
});
const CATCH_Y = jewelStage.at(0).y;
const catchThiefA = jewelStage.at(0.25);
const catchYouAt = jewelStage.at(0.6);
const catchMe = path([
  [0, 660, CATCH_Y],
  [1300, catchYouAt.x, CATCH_Y],
  [4400, catchYouAt.x, CATCH_Y],
]);
const guardRun = path([
  [5600, 220, CATCH_Y + 12],
  [7500, 660, CATCH_Y + 12],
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
      scale: jewelStage.merchantScale,
      pos: still(merchantFoot(catchStall).x, merchantFoot(catchStall).y),
      stall: { id: 'jewels', depth: () => 0 },
      // Back turned, so the other thief could start a grab (C5).
      steps: [step(0, 'back', 'idle')],
    },
    // Part one: a thief caught mid-steal by the player, both at the counter.
    citizen('victim', OUTFITS.d, {
      pos: still(catchThiefA.x, catchThiefA.y),
      alpha: (t) => within(0, 4700, 300)(t),
      steps: [step(0, 'back', 'browse'), step(2700, 'front', 'handsUp')],
    }),
    citizen('you', OUTFITS.you, {
      pos: catchMe,
      alpha: (t) => within(0, 4700, 300)(t),
      steps: [step(0, 'left', 'walk'), step(1300, 'back', 'idle')],
    }),
    // Part two: a tip-off, and the guard comes.
    citizen('suspect', OUTFITS.f, {
      pos: still(740, CATCH_Y),
      alpha: (t) => within(5000, 10100, 300)(t),
      steps: [step(0, 'front', 'idle'), step(7800, 'front', 'caught')],
    }),
    citizen('hidden', OUTFITS.you, {
      pos: still(catchYouAt.x, CATCH_Y),
      alpha: (t) => within(5000, 10100, 300)(t),
      steps: [step(0, 'back', 'idle')],
    }),
    citizen('bystander', OUTFITS.b, {
      pos: still(580, CATCH_Y - 4),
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
      at: pt(760, 60),
      from: 700,
      to: 4500,
      size: 24,
      tone: 'travertine',
    }),
    label({
      text: '+9',
      at: pt(catchYouAt.x, CATCH_Y - 150),
      from: 3500,
      to: 4600,
      size: 28,
      tone: 'gold',
    }),
    label({
      text: 'TIP THE GUARD',
      at: pt(760, 60),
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
