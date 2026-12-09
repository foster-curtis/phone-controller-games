// Gallery pages (SPEC §6.21, BUILD_PLAN TF1): every rig × view × clip with outfits cycling from the
// shared pool; every stall open and closed in its canopy color with its items; items and map
// pieces; effects; and the stress crowd (SPEC §7: 8 players → 24 NPCs, 4 guards, 10 merchants)
// walking random paths. Each builder lays its page out on the 1920 × 1080 canvas. TF1-fix-1 adds the
// staged glance sequence, the occupied stocks with outfits cycling and a confetti page; TF1-fix-2
// turns the glance page into a grid of glances aimed at a thief (facing × target × outcome).
// TF1-fix-3 (user C2 notes): the new merchant clips show on the merchant page (carry and the shelf
// check hold an item), the stalls cycle through the idle routine (wait, call out, check the shelf,
// carry an item forward, nod), and the `aim` page runs the over-the-shoulder glance at a target
// that circles each merchant and citizen, with the directional swoosh arc. TF1-fix-5 (D12) adds the
// `coin` page: citizens walk to the side of a coin, look down at it and bend to pick it up, always in
// the side view, as the scene draws it.
import { balance, itemsOf, ITEMS, SHOP_IDS, type Outfit, type ShopId } from '../../content';
import type { Vec2 } from '../../content/types';
import { theme } from '../../shared/theme';
import { placePiece, addPiece, setPieceVisible } from '../render/atlas';
import { CANVAS_H, CANVAS_W, CHAR_UNIT_PX } from '../render/camera';
import { coinPoseMirror } from '../render/clips/citizen';
import { clipNames } from '../render/clips/index';
import { GROUND_FACTOR } from '../render/camera';
import {
  FACING_VEC,
  GLANCE_SETTLE_MS,
  facingView,
  glanceSteps,
  planGlance,
  playGlanceStep,
} from '../render/glance';
import type { RigSprite } from '../render/rig';
import { itemFrame } from '../render/stall';
import { guardTints, merchantTints } from '../render/tones';
import {
  EFFECT_KINDS,
  FACINGS,
  type Facing4,
  type GlanceOutcome,
  type GlanceRig,
  type GlanceStep,
  type RigId,
  type ViewId,
} from '../render/types';
import type { RenderWorld } from '../render/world';

export const PAGES = [
  'citizen',
  'merchant',
  'guard',
  'glance',
  'aim',
  'stalls',
  'items',
  'stocks',
  'effects',
  'confetti',
  'coin',
  'stress',
] as const;
export type PageId = (typeof PAGES)[number];

export interface PageKit {
  world: RenderWorld;
  label(text: string, x: number, y: number, size?: number): void;
  /** Called every frame with dt and total ms. */
  tick(fn: (dt: number, t: number) => void): void;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const FABRICS = Object.keys(theme.fabric) as (keyof typeof theme.fabric)[];

/** A random outfit from the shared pool (SPEC §6.11). */
export function randomOutfit(): Outfit {
  const pool = balance.outfit;
  return {
    tunic: pick(pool.tunics),
    mantle: pick(pool.mantles),
    hair: Math.floor(Math.random() * pool.hairTones),
    skin: Math.floor(Math.random() * pool.skinTones),
  };
}

export function randomLook(rig: RigId) {
  if (rig === 'merchant')
    return merchantTints({
      tunic: pick(FABRICS),
      wrap: pick(FABRICS),
      hair: Math.floor(Math.random() * balance.outfit.hairTones),
      skin: Math.floor(Math.random() * balance.outfit.skinTones),
    });
  return guardTints(Math.floor(Math.random() * balance.outfit.skinTones));
}

const VIEWS: { view: ViewId; mirror: boolean; label: string }[] = [
  { view: 'front', mirror: false, label: 'front' },
  { view: 'side', mirror: false, label: 'side' },
  { view: 'side', mirror: true, label: 'side ←' },
  { view: 'back', mirror: false, label: 'back' },
];

/** Clips that hold an item in the gallery, and the item (a back-shelf piece). */
const HOLDING = new Set(['carry', 'shelfCheck']);
const HELD_ITEM = 'painted-vase';

/** Restarts one-shot clips after a short rest so every pose stays visible. */
function keepPlaying(kit: PageKit, rig: RigSprite, clip: string) {
  let rest = 0;
  kit.tick((dt) => {
    if (!rig.clipDone) return;
    rest += dt;
    if (rest > 500) {
      rest = 0;
      rig.play(clip, { restart: true, fadeMs: 0 });
    }
  });
}

function rigPage(rigId: RigId) {
  return (kit: PageKit) => {
    const clips = clipNames(rigId);
    const cols = 5;
    const rows = Math.ceil(clips.length / cols);
    const cellW = CANVAS_W / cols;
    const cellH = (CANVAS_H - 60) / rows;
    const rigs: RigSprite[] = [];
    clips.forEach((clip, i) => {
      const cx = (i % cols) * cellW;
      const cy = 60 + Math.floor(i / cols) * cellH;
      const y = cy + cellH / 2 + 80;
      kit.label(clip, cx + cellW / 2, y - 160, 18);
      VIEWS.forEach((v, j) => {
        const x = cx + 52 + j * 92;
        const r = kit.world.rig(rigId, {
          view: v.view,
          mirror: v.mirror,
          ...(rigId === 'citizen' ? { outfit: randomOutfit() } : { tints: randomLook(rigId) }),
          clip,
        });
        r.setPosition(x, y);
        if (i === 0) kit.label(v.label, x, y + 8, 12);
        // Carrying and shelf work hold an item at the hand (TF1-fix-3).
        if (HOLDING.has(clip)) r.holdItem(HELD_ITEM);
        keepPlaying(kit, r, clip);
        rigs.push(r);
      });
    });
    // Outfit cycling: the same rig and clips serve any outfit (SPEC §6.11).
    let t = 0;
    kit.tick((dt) => {
      t += dt;
      if (t < 1500) return;
      t = 0;
      for (const r of rigs) {
        if (rigId === 'citizen') r.setOutfit(randomOutfit());
        else for (const [slot, c] of Object.entries(randomLook(rigId))) r.setTint(slot as never, c);
      }
    });
  };
}

/** A shop's stock split by default placement (counter / back shelf), 4 spots each. */
function stockOf(shop: ShopId): { counter: (string | null)[]; shelf: (string | null)[] } {
  const items = itemsOf(shop);
  return {
    counter: items
      .filter((i) => i.placement === 'counter')
      .map((i) => i.id)
      .slice(0, 4),
    shelf: items
      .filter((i) => i.placement === 'shelf')
      .map((i) => i.id)
      .slice(0, 4),
  };
}

function stallsPage(kit: PageKit) {
  const u = 1.7;
  const w = 104 * u;
  const gap = (CANVAS_W - w * 10) / 11;
  [true, false].forEach((open, row) => {
    const y = 90 + row * 470;
    kit.label(
      open ? 'open (idle routine: wait, call out, shelf check, carry forward, nod)' : 'closed',
      CANVAS_W / 2,
      y - 40,
      20,
    );
    SHOP_IDS.forEach((shop, i) => {
      const x = gap + i * (w + gap);
      const s = kit.world.stall(shop, u);
      s.setPosition(x, y);
      const stock = stockOf(shop);
      s.setItems(stock.counter, stock.shelf);
      s.setOpen(open);
      kit.label(shop, x + w / 2, y + 96 * u + 8, 14);
      if (!open) return;
      const m = kit.world.rig(
        'merchant',
        { tints: randomLook('merchant'), scale: u / 3 },
        s.merchantParent,
      );
      s.setMerchant(m);
      let t = i * 900;
      let cur = '';
      const item = stock.shelf[0] ?? HELD_ITEM;
      kit.tick((dt) => {
        t += dt;
        const [step, u] = routineAt(t);
        s.setMerchantDepth(step.depth(u));
        if (step.clip === cur) return;
        cur = step.clip;
        m.setView(step.view);
        m.play(step.clip, { restart: true });
        m.holdItem(step.holding ? item : null);
      });
    });
  });
}

/**
 * The idle routine on the stalls page (TF1-fix-3, user C2 notes; the sim schedules it later):
 * wait for customers, call out, walk to the back shelf and move an item there, carry one forward to
 * the counter, nod (as after "just browsing"). Durations in ms; depth 0 = counter, 1 = shelf.
 */
const ROUTINE: {
  ms: number;
  clip: string;
  view: ViewId;
  holding?: boolean;
  depth: (u: number) => number;
}[] = [
  { ms: 2000, clip: 'idle', view: 'front', depth: () => 0 },
  { ms: 2700, clip: 'callOut', view: 'front', depth: () => 0 },
  { ms: 700, clip: 'walk', view: 'back', depth: (u) => u },
  { ms: 3400, clip: 'shelfCheck', view: 'back', holding: true, depth: () => 1 },
  { ms: 700, clip: 'carry', view: 'front', holding: true, depth: (u) => 1 - u },
  { ms: 1500, clip: 'idle', view: 'front', depth: () => 0 },
  { ms: 800, clip: 'nod', view: 'front', depth: () => 0 },
];
const ROUTINE_MS = ROUTINE.reduce((n, s) => n + s.ms, 0);

function routineAt(t: number): [(typeof ROUTINE)[number], number] {
  let u = t % ROUTINE_MS;
  for (const step of ROUTINE) {
    if (u < step.ms) return [step, u / step.ms];
    u -= step.ms;
  }
  return [ROUTINE[0]!, 0];
}

function itemsPage(kit: PageKit) {
  const cols = 12;
  const cell = 130;
  ITEMS.forEach((item, i) => {
    const x = 120 + (i % cols) * (cell + 18);
    const y = 110 + Math.floor(i / cols) * 170;
    const p = kit.world.lib.piece(itemFrame(kit.world.lib, item.id));
    placePiece(p, x, y, 2.5);
    addPiece(p, kit.world.layers.world);
    kit.label(`${item.name} · ${item.value} d`, x, y + 48, 12);
  });
  // Map pieces: paving, the gate both ways, the stocks with a thief in them.
  const mapY = 640;
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      const p = kit.world.lib.piece('floor-tile');
      placePiece(p, 80 + i * 48, mapY + j * 28.8, 0.6);
      addPiece(p, kit.world.layers.ground);
    }
  }
  kit.label('floor-tile', 224, mapY + 130, 14);
  (['gate-closed', 'gate-open'] as const).forEach((name, i) => {
    const p = kit.world.lib.piece(name);
    const x = 520 + i * 140;
    placePiece(p, x, mapY + 280, 3);
    addPiece(p, kit.world.layers.world);
    kit.label(name, x, mapY + 290, 14);
  });
  const stocks = kit.world.stocks();
  stocks.setPosition(1000, mapY + 260);
  kit.label('stocks (occupied: stocks page)', 1000, mapY + 274, 14);
  (['view-cone', 'view-cone-alert'] as const).forEach((name, i) => {
    const p = kit.world.lib.piece(name);
    placePiece(p, 1300, mapY + 40 + i * 140, 2);
    addPiece(p, kit.world.layers.ground);
    kit.label(name, 1440, mapY + 110 + i * 140, 14);
  });
  for (const [i, name] of (['podium', 'merchant-face'] as const).entries()) {
    const p = kit.world.lib.piece(name);
    placePiece(p, 1700, mapY + 120 + i * 200, i === 0 ? 0.9 : 3);
    addPiece(p, kit.world.layers.world);
  }
}

function effectsPage(kit: PageKit) {
  const kinds = EFFECT_KINDS;
  const cols = 7;
  kinds.forEach((kind, i) => {
    const x = 140 + (i % cols) * 260;
    const y = 220 + Math.floor(i / cols) * 300;
    kit.label(kind, x, y + 90, 16);
    const fire = () =>
      kit.world.fx.spawn(
        kind,
        { x, y },
        kind === 'playerRing' ? { tint: theme.players.cobalt.fill.num } : {},
      );
    fire();
    let t = 0;
    kit.tick((dt) => {
      t += dt;
      if (t > 2200) {
        t = 0;
        fire();
      }
    });
  });
  // The coin toss: a citizen throws, the coin arcs, lands flat and glints (ART_NOTES).
  const thrower = kit.world.rig('citizen', { view: 'side', outfit: randomOutfit(), clip: 'throw' });
  const tx = 200;
  const ty = 960;
  thrower.setPosition(tx, ty);
  kit.label('coin toss', tx + 200, ty + 10, 16);
  let t = 0;
  let thrown = false;
  kit.tick((dt) => {
    t += dt;
    if (!thrown && t > 380) {
      thrown = true;
      const hand = thrower.attach('hand') ?? { x: tx, y: ty - 60 };
      kit.world.fx.coinArc(hand, { x: tx + 380, y: ty - 4 });
    }
    if (t > 2600) {
      t = 0;
      thrown = false;
      thrower.play('throw', { restart: true, fadeMs: 0 });
    }
  });
}

/**
 * Glances aimed at the theft (SPEC §6.6, §6.8; TF1-fix-2, user C1 follow-up): for the merchant and
 * the citizen, every body facing × a target behind, to its own left, to its own right and ahead,
 * each ending caught (point at the thief) or clear (turn back), looping: idle → wind-up (the head
 * alone, a quarter turn) → look (body and head face the target) → the ending. The arrow by each rig
 * shows where the thief is on screen.
 */
function glancePage(kit: PageKit) {
  const TARGETS = ['behind', 'its left', 'its right', 'ahead'] as const;
  const OUTCOMES: GlanceOutcome[] = ['caught', 'clear'];
  const target = (f: Facing4, t: (typeof TARGETS)[number]): Vec2 => {
    const F = FACING_VEC[f];
    if (t === 'behind') return { x: -F.x, y: -F.y };
    if (t === 'ahead') return F;
    // The character's own left/right (y down): facing +x, its left is up the screen.
    return t === 'its left' ? { x: F.y, y: -F.x } : { x: -F.y, y: F.x };
  };
  const arrow = (d: Vec2) =>
    Math.abs(d.y) > Math.abs(d.x) ? (d.y < 0 ? '↑' : '↓') : d.x < 0 ? '←' : '→';
  const DUR = { idle: 800, windup: 1000, look: 1200, end: 1500 };
  const total = DUR.idle + DUR.windup + DUR.look + DUR.end;
  const x0 = 150;
  const colW = (CANVAS_W - x0) / (TARGETS.length * OUTCOMES.length);
  const rowH = 115;
  const halves: { rig: GlanceRig; top: number }[] = [
    { rig: 'merchant', top: 44 },
    { rig: 'citizen', top: 44 + 48 + rowH * 4 },
  ];
  for (const { rig: rigId, top } of halves) {
    kit.label(
      `${rigId}: idle → wind-up (head ¼ turn) → look (body + head) → caught: point / clear: turn back`,
      CANVAS_W / 2 + 60,
      top,
      15,
    );
    TARGETS.forEach((t, ti) =>
      OUTCOMES.forEach((o, oi) =>
        kit.label(`thief ${t} · ${o}`, x0 + colW * (ti * 2 + oi + 0.5), top + 24, 12),
      ),
    );
    FACINGS.forEach((facing, fi) => {
      const y = top + 48 + rowH * fi + 108;
      kit.label(`body ${facing}`, 70, y - 60, 14);
      const home = facingView(facing);
      TARGETS.forEach((t, ti) =>
        OUTCOMES.forEach((outcome, oi) => {
          const x = x0 + colW * (ti * 2 + oi + 0.5);
          const dir = target(facing, t);
          const plan = planGlance(rigId, facing, dir, { seed: fi });
          const [, , end] = glanceSteps(plan, outcome);
          const r = kit.world.rig(rigId, {
            ...home,
            ...(rigId === 'citizen' ? { outfit: randomOutfit() } : { tints: randomLook(rigId) }),
            clip: 'idle',
          });
          r.setPosition(x, y);
          kit.label(arrow(dir), x + 46, y - 74, 20);
          const steps: [number, GlanceStep][] = [
            [DUR.idle, { stage: 'turnBack', ...home, clip: 'idle', ms: null }],
            [DUR.windup, plan.windup],
            [DUR.look, plan.look],
            [DUR.end, end!],
          ];
          let cur = -1;
          kit.tick((_dt, now) => {
            let u = now % total;
            let i = 0;
            while (u >= steps[i]![0]) u -= steps[i++]![0];
            if (i === cur) return;
            cur = i;
            playGlanceStep(r, steps[i]![1]);
            if (i === 1 && plan.aim)
              kit.world.fx.spawn('glanceSwoosh', r.attach('head-top') ?? { x, y: y - 100 }, {
                angle: plan.aim.angle,
                ms: plan.windup.ms ?? undefined,
              });
          });
        }),
      );
    });
  }
}

/**
 * Glance at a target (TF1-fix-3, user C2 notes; SPEC §6.6, §6.8): a merchant and a citizen in each
 * body facing, with a coin marking a target that circles them. Each cycle plans a glance at where
 * the target is: the wind-up freezes him, snaps the head over the shoulder on its side, lifts that
 * arm and sweeps the swoosh arc toward it; the look turns the whole body to face it; then he settles
 * back. Stage times are the balance values (`glanceTiming`).
 */
function aimPage(kit: PageKit) {
  const ORBIT_MS = 9000;
  const R = { x: 160, y: 105 };
  const rows: { rig: GlanceRig; y: number }[] = [
    { rig: 'merchant', y: 440 },
    { rig: 'citizen', y: 950 },
  ];
  kit.label(
    'glance at a target: freeze → head over the shoulder + arm lift + swoosh arc toward it → body turns to face it → settle',
    CANVAS_W / 2,
    56,
    18,
  );
  rows.forEach(({ rig: rigId, y }, ri) =>
    FACINGS.forEach((facing, fi) => {
      const x = 240 + fi * 480;
      kit.label(`${rigId} · body ${facing}`, x, y - 330, 16);
      const home = facingView(facing);
      const r = kit.world.rig(rigId, {
        ...home,
        ...(rigId === 'citizen' ? { outfit: randomOutfit() } : { tints: randomLook(rigId) }),
        clip: 'idle',
      });
      r.setPosition(x, y);
      const coin = kit.world.lib.piece('coin');
      addPiece(coin, kit.world.layers.overlay);
      const phase = (fi * 0.27 + ri * 0.5) * ORBIT_MS;
      const at = (now: number) => {
        const a = ((now + phase) / ORBIT_MS) * Math.PI * 2;
        return { x: x + Math.cos(a) * R.x, y: y - 50 + Math.sin(a) * R.y };
      };
      let plan = planGlance(rigId, facing, { x: 0, y: -1 }, { seed: fi });
      const cycle = () => [500, plan.windup.ms!, plan.look.ms!, GLANCE_SETTLE_MS + 300];
      let stage = -1;
      let left = 0;
      kit.tick((dt, now) => {
        const target = at(now);
        placePiece(coin, target.x, target.y, 2.4);
        left -= dt;
        if (left > 0) return;
        stage = (stage + 1) % 4;
        if (stage === 0) {
          playGlanceStep(r, { stage: 'turnBack', ...home, clip: 'idle', ms: null });
        } else if (stage === 1) {
          // Screen offset → world tiles (undo the ground factor; the scale doesn't matter).
          const dir = { x: target.x - x, y: (target.y - (y - 50)) / GROUND_FACTOR };
          plan = planGlance(rigId, facing, dir, { seed: fi });
          playGlanceStep(r, plan.windup);
          kit.world.fx.spawn('glanceSwoosh', r.attach('head-top') ?? { x, y: y - 100 }, {
            angle: plan.aim!.angle,
            ms: plan.windup.ms!,
          });
        } else if (stage === 2) playGlanceStep(r, plan.look);
        else playGlanceStep(r, glanceSteps(plan, 'clear')[2]!);
        left = cycle()[stage]!;
      });
    }),
  );
}

/**
 * Picking up a coin (TF1-fix-5, D12; SPEC §6.9, §6.10, §11 #41): each citizen walks to the spot
 * beside a coin (`coins.besideGap` tiles), looks down at it (`coinLook`) and bends to pick it up
 * (`coinPickUp`), then the coin is gone and the loop restarts. The coin poses take the side view
 * mirrored toward the coin exactly as the scene does (`coinPoseMirror`), even for the citizen that
 * walks in from above with a front-facing heading. Below, both clips loop on their own, facing
 * right and left, at the same scale.
 */
function coinPage(kit: PageKit) {
  const S = 2;
  const gap = balance.coins.besideGap * 48 * S;
  const lookMs = balance.coins.lookMs;
  const pickMs = balance.coins.pickUpMs;
  const WALK_MS = 1800;
  const REST_MS = 900;
  kit.label(
    'coin pick-up: walk to the side of the coin → look down (1.0 s) → bend and pick it up (1.5 s), side view only',
    CANVAS_W / 2,
    56,
    18,
  );
  // Approaches: from the left, from the right, from above (a front-facing heading) and from below.
  const actors: { x: number; from: Vec2; facing: number; label: string }[] = [
    { x: 260, from: { x: -260, y: 0 }, facing: 0, label: 'from the left' },
    { x: 720, from: { x: 260, y: 0 }, facing: Math.PI, label: 'from the right' },
    { x: 1180, from: { x: 0, y: -200 }, facing: Math.PI / 2, label: 'from above (heading down)' },
    { x: 1640, from: { x: 0, y: 110 }, facing: -Math.PI / 2, label: 'from below (heading up)' },
  ];
  const y = 520;
  actors.forEach((a, i) => {
    kit.label(a.label, a.x, y + 24, 16);
    const mirror = coinPoseMirror(a.facing);
    // The coin lies ahead of the side spot, on the side the pose faces.
    const coin = kit.world.lib.piece('coin-flat');
    placePiece(coin, a.x + (mirror ? -gap : gap), y, CHAR_UNIT_PX * S);
    addPiece(coin, kit.world.layers.ground);
    const r = kit.world.rig('citizen', { outfit: randomOutfit(), scale: S, clip: 'walk' });
    r.face(a.facing);
    const plan = [WALK_MS, lookMs, pickMs, REST_MS];
    let stage = 0;
    let t = -i * 250;
    kit.tick((dt) => {
      t += dt;
      while (t >= plan[stage]!) {
        t -= plan[stage]!;
        stage = (stage + 1) % plan.length;
        if (stage === 0) {
          setPieceVisible(coin, true);
          r.face(a.facing);
          r.play('walk', { restart: true, fadeMs: 0 });
        } else if (stage === 1 || stage === 2) {
          r.setView('side', coinPoseMirror(a.facing));
          r.play(stage === 1 ? 'coinLook' : 'coinPickUp', { restart: true, fadeMs: 0 });
        } else {
          r.face(a.facing);
          r.play('idle', { restart: true, fadeMs: 0 });
        }
      }
      // Walking in to the spot; the coin leaves the ground at the grab, 60% into the bend.
      const u = stage === 0 ? Math.max(0, t) / WALK_MS : 1;
      r.setPosition(a.x + a.from.x * (1 - u), y + a.from.y * (1 - u));
      if (stage === 2 && t > pickMs * 0.6) setPieceVisible(coin, false);
    });
  });
  // The two clips on their own, looping with a short rest, facing right and left.
  const loops: { clip: string; mirror: boolean }[] = [
    { clip: 'coinLook', mirror: false },
    { clip: 'coinLook', mirror: true },
    { clip: 'coinPickUp', mirror: false },
    { clip: 'coinPickUp', mirror: true },
  ];
  loops.forEach(({ clip, mirror }, i) => {
    const x = 260 + i * 460;
    const ly = 960;
    kit.label(`${clip} ${mirror ? '←' : '→'}`, x, ly + 24, 16);
    const coin = kit.world.lib.piece('coin-flat');
    placePiece(coin, x + (mirror ? -gap : gap), ly, CHAR_UNIT_PX * S);
    addPiece(coin, kit.world.layers.ground);
    const r = kit.world.rig('citizen', {
      outfit: randomOutfit(),
      scale: S,
      view: 'side',
      mirror,
      clip,
    });
    r.setPosition(x, ly);
    keepPlaying(kit, r, clip);
  });
}

/** The occupied stocks (SPEC §6.13; user C1 note 4), front view, outfits cycling; empty for scale. */
function stocksPage(kit: PageKit) {
  const y = 640;
  const empty = kit.world.stocks(5);
  empty.setPosition(260, y);
  kit.label('empty', 260, y + 20, 18);
  const occupied = [0, 1, 2, 3].map((i) => {
    const s = kit.world.stocks(5);
    const x = 620 + i * 340;
    s.setPosition(x, y);
    s.setOccupant(randomOutfit());
    kit.label(`occupied ${i + 1}`, x, y + 20, 18);
    return s;
  });
  // A standing citizen at the same scale, to compare sizes (the stocks thief is a little larger).
  const ref = kit.world.rig('citizen', { outfit: randomOutfit(), scale: 5 / 3 });
  ref.setPosition(1820, y);
  kit.label('citizen (same scale)', 1780, y + 20, 14);
  let t = 0;
  kit.tick((dt) => {
    t += dt;
    if (t < 1200) return;
    t = 0;
    for (const s of occupied) s.setOccupant(randomOutfit());
  });
}

/** Confetti (SPEC §6.14; user C1 note 9): single pieces bursting and fluttering down. */
function confettiPage(kit: PageKit) {
  const spots = [
    { x: 480, y: 380 },
    { x: 960, y: 300 },
    { x: 1440, y: 380 },
  ];
  spots.forEach((at, i) => {
    let t = 2400 - i * 700;
    kit.tick((dt) => {
      t += dt;
      if (t < 2400) return;
      t = 0;
      kit.world.fx.spawn('confetti', at);
    });
  });
  kit.label(
    'confetti: single pieces, burst up, sway, spin and flip as they fall',
    CANVAS_W / 2,
    90,
    20,
  );
}

export const PAGE_BUILDERS: Record<Exclude<PageId, 'stress'>, (kit: PageKit) => void> = {
  citizen: rigPage('citizen'),
  merchant: rigPage('merchant'),
  guard: rigPage('guard'),
  glance: glancePage,
  aim: aimPage,
  stalls: stallsPage,
  items: itemsPage,
  stocks: stocksPage,
  effects: effectsPage,
  confetti: confettiPage,
  coin: coinPage,
};
