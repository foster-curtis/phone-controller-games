// Merchant clips (SPEC §6.6, §6.21, §12.2): walk along the counter, idle, the glance in three
// stages (wind-up half-turn, look, back), fetch from the back shelf, carry an item forward, and
// point-and-shout. No point-back drawing was delivered, so `point@back` raises the base arm
// (BUILD_PLAN §8). TF1-fix-1 (user C1 notes): the glance is staged across views (head first, then
// the body), carry shows both arms, fetch and other raised near arms draw in front of the head, and
// front/back points aim into / out of the screen. TF1-fix-3 (user C2 notes): the over-the-shoulder
// wind-up `glanceShoulder` (aimed by render/glance.ts, timed from balance), `nod` (after "just
// browsing"), `callOut` (shouting and waving for customers), `shelfCheck` (moving an item on the
// back shelf) and a carry that holds the item icon at the hand (`RigSprite.holdItem`).
import type { Clip } from '../types';
import { GLANCE_FREEZE_MS, glanceTiming } from '../glance';
import {
  aimedGlanceClips,
  breathe,
  gaitFront,
  gaitSide,
  glanceClips,
  hold,
  keys,
  loop,
  once,
  POINT_OUT,
  posed,
  sideStand,
  wave,
  type GaitParts,
} from './kit';

const P: GaitParts = { root: 'tunic', head: 'head' };
const WALK_MS = 1000;

/**
 * The glance in three stages (§6.6): wind-up = the head alone turns (side head over a front/back
 * body, front head over a side body; the glance swoosh shows meanwhile, the fair warning), look =
 * the whole body turns that way, back = the body returns, then the head.
 */
const TIMING = glanceTiming('merchant');
const { glanceLook, glanceBack } = glanceClips(P, {
  windup: TIMING.windup,
  look: TIMING.look,
  back: 600,
});
/** The aimed wind-up, look and settle (TF1-fix-3); `glanceWindup` is an alias of the wind-up. */
const aimed = aimedGlanceClips(P, TIMING, GLANCE_FREEZE_MS);

/** Fetch: reach up to the back shelf (seen from behind), take, lower. */
const fetch = once(1200, {
  'arm-r': keys(
    [0, { rot: 0 }],
    [500, { rot: -165, sy: 0.9 }],
    [800, { rot: -165, sy: 0.9 }],
    [1200, { rot: 0, sy: 1 }],
  ),
  head: keys([0, { dy: 0 }], [500, { dy: -0.8 }], [800, { dy: -0.8 }], [1200, { dy: 0 }]),
});
// Both arms reach up; the near one is drawn in front of the head (user C1 note 6).
const fetchSide: Clip = {
  ...once(1200, sideStand(), {
    'arm-l': keys([0, { rot: 0 }], [500, { rot: -150 }], [800, { rot: -150 }], [1200, { rot: 0 }]),
    'arm-r': keys([0, { rot: 0 }], [500, { rot: -140 }], [800, { rot: -140 }], [1200, { rot: 0 }]),
  }),
  reorder: { 'arm-r': 'top' },
};

/**
 * Carry an item forward, walking (user C1 note 6). Front: forearms come toward the camera, so the
 * arms foreshorten and turn in over the apron (drawn in front of it). Back: the arms reach forward,
 * away from the camera, so only the upper arms show beside the body, slightly out and shortened.
 */
const carryGait = gaitFront(WALK_MS, P, { legs: 14, arms: 0, bob: 0.5 });
const carry: Clip = {
  ...loop(WALK_MS, carryGait, {
    'arm-l': hold({ rot: -28, sy: 0.72 }),
    'arm-r': hold({ rot: 28, sy: 0.72 }),
  }),
  reorder: { 'arm-l': 'apron', 'arm-r': 'arm-l' },
};
const carryBack = loop(WALK_MS, carryGait, {
  'arm-l': hold({ rot: 12, sy: 0.8 }),
  'arm-r': hold({ rot: -12, sy: 0.8 }),
});
const carrySide = loop(WALK_MS, gaitSide(WALK_MS, P, { legs: 14, arms: 0, bob: 0.5 }), {
  'arm-l': hold({ rot: -70 }),
  'arm-r': hold({ rot: -75 }),
});

/**
 * Nod (TF1-fix-3, after "just browsing"): two quick dips of the head. Front/back: the head drops and
 * squashes a touch (it tips toward the camera); side: it tips forward.
 */
const nod = once(800, {
  head: keys(
    [0, { dy: 0, sy: 1 }],
    [160, { dy: 1.4, sy: 0.92 }],
    [320, { dy: 0, sy: 1 }],
    [480, { dy: 1, sy: 0.95 }],
    [640, { dy: 0, sy: 1 }],
  ),
});
const nodSide = once(800, sideStand(), {
  head: keys(
    [0, { rot: 0 }],
    [160, { rot: 12 }],
    [320, { rot: 0 }],
    [480, { rot: 8 }],
    [640, { rot: 0 }],
  ),
});

/**
 * Calling out to customers (TF1-fix-3; no text, he shouts and waves). Front: the delivered point
 * pose's shouting face (open mouth, brows) with the base arm raised and waving; side: the point
 * drawing's open-mouthed head on the base body, chin up, the near arm waving overhead.
 */
const CALL_MS = 900;
const waveArm = (base: number, amp: number) =>
  wave(CALL_MS, 8, (u) => ({ rot: base + amp * Math.sin(u * Math.PI * 2) }));
const callOut: Clip = {
  ...posed(
    loop(CALL_MS, breathe(CALL_MS, P, 0.4), {
      'arm-l': waveArm(150, 18),
      head: wave(CALL_MS, 8, (u) => ({ dy: -0.5, rot: 2 * Math.sin(u * Math.PI * 4) })),
    }),
    'point',
    ['shout'],
  ),
  stages: [{ t: 0, parts: { 'arm-l': { pose: 'base' } } }],
};
const callOutSide: Clip = {
  ...loop(CALL_MS, sideStand(), breathe(CALL_MS, P, 0.4), {
    'arm-r': waveArm(-165, 14),
    head: wave(CALL_MS, 8, (u) => ({ rot: -7 + 2 * Math.sin(u * Math.PI * 4) })),
  }),
  stages: [{ t: 0, parts: { head: { pose: 'point' } } }],
  reorder: { 'arm-r': 'top' },
};

/**
 * Checking the back shelf (TF1-fix-3), seen from behind: reach up, lift an item off the top shelf, carry it
 * sideways and down to the lower shelf with a small step, set it down, lower the arm; loops (the caller plays it for a
 * few seconds). The held item (`holdItem`) shows only while it's lifted.
 */
const SHELF_MS = 3400;
const shelfCheck: Clip = {
  ...loop(SHELF_MS, {
    'arm-r': keys(
      [0, { rot: 0, sy: 1 }],
      [500, { rot: -160, sy: 0.9 }],
      [800, { rot: -160, sy: 0.9 }],
      [1600, { rot: -118, sy: 0.92 }],
      [2000, { rot: -118, sy: 0.92 }],
      [2200, { rot: -110, sy: 0.92 }],
      [2700, { rot: 0, sy: 1 }],
    ),
    head: keys([0, { dy: 0 }], [500, { dy: -0.8 }], [2200, { dy: -0.8 }], [2700, { dy: 0 }]),
    tunic: keys(
      [0, { dx: 0 }],
      [900, { dx: 0 }],
      [1600, { dx: 2.5 }],
      [2700, { dx: 2.5 }],
      [SHELF_MS, { dx: 0 }],
    ),
    'leg-r': keys(
      [0, { dx: 0 }],
      [900, { dx: 0 }],
      [1250, { dx: 2.5 }],
      [2800, { dx: 2.5 }],
      [3100, { dx: 0 }],
    ),
    'leg-l': keys(
      [0, { dx: 0 }],
      [1250, { dx: 0 }],
      [1600, { dx: 2.5 }],
      [3100, { dx: 2.5 }],
      [SHELF_MS, { dx: 0 }],
    ),
  }),
  hold: [{ from: 800, to: 2200 }],
};
// From the side, the raised near arm draws in front of the head (as fetch, user C1 note 6).
const shelfCheckSide: Clip = {
  ...shelfCheck,
  tracks: {
    ...shelfCheck.tracks,
    // The side legs stand straight under the body (`sideStand`) while they step.
    'leg-l': shelfCheck.tracks['leg-l']!.map((k) => ({ ...k, rot: -14 })),
    'leg-r': shelfCheck.tracks['leg-r']!.map((k) => ({ ...k, rot: 14 })),
  },
  reorder: { 'arm-r': 'top' },
};

const pointShake = loop(500, {
  head: wave(500, 4, (u) => ({ rot: 3 * Math.sin(u * Math.PI * 2) })),
});

export const clips: Record<string, Clip> = {
  idle: loop(2600, breathe(2600, P)),
  'idle@side': loop(2600, sideStand(), breathe(2600, P)),
  walk: loop(WALK_MS, gaitFront(WALK_MS, P, { legs: 16, arms: 10, bob: 0.5 })),
  'walk@side': loop(WALK_MS, gaitSide(WALK_MS, P, { legs: 14, arms: 16, bob: 0.5 })),
  // Glances aimed at the theft (TF1-fix-2/3): played step by step from render/glance.ts. The sim's
  // `glanceWindup` pose plays the same over-the-shoulder wind-up.
  ...aimed,
  glanceWindup: aimed.glanceShoulder!,
  'glanceWindup@side': aimed['glanceShoulder@side']!,
  glanceLook,
  glanceBack,
  nod,
  'nod@side': nodSide,
  callOut,
  'callOut@side': callOutSide,
  shelfCheck,
  'shelfCheck@side': shelfCheckSide,
  fetch,
  'fetch@side': fetchSide,
  carry,
  'carry@back': carryBack,
  'carry@side': carrySide,
  // Front: point out of the screen, down over the chest (user C1 note 7), in front of the apron.
  point: {
    ...posed(loop(500, pointShake.tracks, { 'arm-l': hold({ ...POINT_OUT }) }), 'point', ['shout']),
    reorder: { 'arm-l': 'apron' },
  },
  'point@side': posed(loop(500, sideStand(), pointShake.tracks), 'point'),
  // Back: the base arm raised up and a little out, foreshortened: pointing into the screen.
  'point@back': loop(500, pointShake.tracks, { 'arm-l': hold({ rot: 158, sy: 0.72 }) }),
};
