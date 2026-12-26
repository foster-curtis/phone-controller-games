// Gallery effects pages (SPEC §6.21; BUILD_PLAN TF20, checkpoint C7): every effect at the size and speed
// the TV shows it. `effects`: the market's own on the pale paving, each on its own above and in use
// below (a glance warning at a stall and in the crowd, a closed stall, a coin toss, a charge, a catch).
// `confetti`: the party ones on dark, a reveal's crown and confetti beside podium-size fireworks.
import { balance } from '../../content';
import type { Vec2 } from '../../content/types';
import { theme } from '../../shared/theme';
import { addPiece, destroyPiece, placePiece, setPieceAlpha } from '../render/atlas';
import { CANVAS_W, CHAR_UNIT_PX } from '../render/camera';
import {
  GLANCE_SETTLE_MS,
  facingView,
  planGlance,
  playGlanceStep,
  glanceSteps,
} from '../render/glance';
import type { RigSprite } from '../render/rig';
import type { EffectKind, Facing4, GlanceRig } from '../render/types';
import { coinFlight } from '../scene/coinToss';
import { reducedMotion } from '../ui/motion';
import { CoinTrail, LINES_EVERY_MS, speedLinesBehind } from '../scene/effects/trails';
import { randomLook, randomOutfit, stockOf, type PageKit } from './pages';

/** The scene draws no trails or speed lines under reduced motion (`scene/effects`). */
const still = reducedMotion();

/** The market's effects, shown one by one on the paving; the party's are on the `confetti` page. */
const MARKET_KINDS: EffectKind[] = [
  'alertBang',
  'caughtBurst',
  'glanceSwoosh',
  'glint',
  'questionBubble',
  'thiefBubble',
  'speedLines',
  'playerRing',
  'coin',
  'coinFlat',
];

/** Market paving under part of a page (48 × 28.8 px tiles, as the scene draws it). */
function paving(kit: PageKit, y0: number, y1: number) {
  const tile = kit.world.lib.piece('floor-tile');
  const img = tile.layers[0]!.img;
  const ts = img.scene.add
    .tileSprite(0, y0, CANVAS_W, y1 - y0, img.texture.key, img.frame.name)
    .setOrigin(0, 0)
    .setTileScale(0.6 / tile.ppuX, 0.6 / tile.ppuY);
  kit.world.layers.ground.add(ts);
  destroyPiece(tile);
}

/** Calls `fn(t)` every frame with the ms into a loop of `ms`, and `start` at the top of each. */
function loop(kit: PageKit, ms: number, start: () => void, fn: (t: number, dt: number) => void) {
  let t = ms;
  kit.tick((dt) => {
    t += dt;
    if (t >= ms) {
      t = 0;
      start();
    }
    fn(t, dt);
  });
}

/** Idle, then a glance at `dir` (world) with its swoosh from the head at `head`, as the scene plays it. */
function glancer(
  kit: PageKit,
  rig: RigSprite,
  id: GlanceRig,
  facing: Facing4,
  dir: Vec2,
  head: Vec2,
  delay: number,
) {
  const home = facingView(facing);
  const plan = planGlance(id, facing, dir, { seed: 0 });
  const [windup, look, settle] = glanceSteps(plan, 'clear');
  const steps = [
    { at: delay, step: windup! },
    { at: delay + windup!.ms!, step: look! },
    { at: delay + windup!.ms! + look!.ms!, step: settle! },
  ];
  let next = 0;
  loop(
    kit,
    delay + windup!.ms! + look!.ms! + GLANCE_SETTLE_MS + 400,
    () => {
      next = 0;
      playGlanceStep(rig, { stage: 'turnBack', ...home, clip: 'idle', ms: null });
    },
    (t) => {
      if (next >= steps.length || t < steps[next]!.at) return;
      const { step } = steps[next]!;
      playGlanceStep(rig, step);
      if (next === 0)
        kit.world.fx.spawn('glanceSwoosh', head, { angle: plan.aim!.angle, ms: step.ms! });
      next++;
    },
  );
}

const ROW = { y0: 48, y1: 270, at: 170, label: 280 } as const;
const STAGE = { y0: 320, y1: 1040 } as const;
/** Head point above the feet, as the scene places effects. */
const HEAD_PX = 118;

export function effectsPage(kit: PageKit) {
  paving(kit, ROW.y0, ROW.y1);
  paving(kit, STAGE.y0, STAGE.y1);

  MARKET_KINDS.forEach((kind, i) => {
    const x = 100 + i * 190;
    kit.label(kind, x, ROW.label, 18);
    const opts =
      kind === 'playerRing'
        ? { tint: theme.players.cobalt.fill.num }
        : kind === 'speedLines'
          ? { scale: 1.3 }
          : {};
    loop(
      kit,
      2200,
      () => kit.world.fx.spawn(kind, { x, y: ROW.at }, opts),
      () => {},
    );
  });

  // The warning before a glance: a merchant with a customer, and shoppers with a thief at their backs.
  const u = 3;
  const stall = (shop: 'pottery' | 'wine', x: number, open: boolean) => {
    const s = kit.world.stall(shop, u);
    s.setPosition(x, 330);
    const stock = stockOf(shop);
    s.setItems(stock.counter, stock.shelf);
    s.setOpen(open);
    kit.label(open ? 'glance warning at a stall' : 'closed stall', x + 156, 1046, 18);
    return s;
  };
  const openStall = stall('pottery', 40, true);
  const m = kit.world.rig('merchant', { tints: randomLook('merchant') }, openStall.merchantParent);
  openStall.setMerchant(m);
  const buyer = kit.world.rig('citizen', { view: 'back', outfit: randomOutfit(), clip: 'idle' });
  buyer.setPosition(260, 680);
  glancer(kit, m, 'merchant', 'back', { x: 0.7, y: 1 }, { x: 40 + 156, y: 330 + 221 - 96 }, 700);
  stall('wine', 400, false);

  const shopper = (x: number, y: number, facing: Facing4, thiefDx: number, delay: number) => {
    const r = kit.world.rig('citizen', { ...facingView(facing), outfit: randomOutfit() });
    r.setPosition(x, y);
    const thief = kit.world.rig('citizen', {
      ...facingView(facing),
      outfit: randomOutfit(),
      clip: 'pickpocket',
    });
    thief.setPosition(x + thiefDx, y);
    glancer(kit, r, 'citizen', facing, { x: thiefDx, y: 0 }, { x, y: y - HEAD_PX }, delay);
  };
  shopper(180, 960, 'right', -50, 300);
  shopper(560, 960, 'left', 50, 1400);

  // The coin toss: throw, arc with its ghosts, one bounce, flat, a glint.
  const tx = 860;
  const ty = 980;
  const thrower = kit.world.rig('citizen', { view: 'side', outfit: randomOutfit(), clip: 'throw' });
  thrower.setPosition(tx, ty);
  kit.label('coin toss', tx + 80, 1046, 18);
  const coin = kit.world.lib.piece('coin');
  addPiece(coin, kit.world.layers.overlay);
  const from = { x: tx + 14, y: ty - 60 };
  const to = { x: tx + 170, y: ty };
  const flight = balance.toss.flightMs;
  const THROW_AT = 380;
  let trail: CoinTrail | null = null;
  let landed = false;
  loop(
    kit,
    3600,
    () => {
      thrower.play('throw', { restart: true, fadeMs: 0 });
      trail?.destroy();
      trail = null;
      landed = false;
    },
    (t, dt) => {
      const v = (t - THROW_AT) / flight;
      setPieceAlpha(coin, v > 0 && v < 1 ? 1 : 0);
      if (v <= 0) return;
      if (!still) trail ??= new CoinTrail(kit.world, from, to, flight);
      trail?.update(dt);
      if (v < 1) {
        const f = coinFlight(v);
        placePiece(
          coin,
          from.x + (to.x - from.x) * f.along,
          from.y + (to.y - from.y) * f.along - f.lift,
          CHAR_UNIT_PX,
          0,
          1,
          f.flip,
        );
      } else if (!landed) {
        landed = true;
        kit.world.fx.spawn('coinFlat', to);
        kit.world.fx.spawn('glint', { x: to.x, y: to.y - 4 });
      }
    },
  );

  // Guards charging, one each way.
  kit.label(
    'above: a catch, the pot flies to the catcher · below: charging guards',
    1400,
    1046,
    18,
  );
  const charger = (y: number, facing: number, delay: number) => {
    const g = kit.world.rig('guard', { tints: randomLook('guard'), clip: 'jog' });
    g.face(facing);
    g.play('jog', { speed: 1.45 });
    const dir = Math.cos(facing);
    let lines = 0;
    let t = delay;
    kit.tick((dt) => {
      t = (t + dt) % 3400;
      const x = 1360 - dir * 460 + dir * (t / 3400) * 920;
      g.setPosition(x, y);
      lines -= dt;
      if (still || lines > 0) return;
      lines = LINES_EVERY_MS;
      speedLinesBehind(kit.world, { x, y }, facing);
    });
  };
  charger(860, 0, 1200);
  charger(1000, Math.PI, 300);

  // Catches: by a player beside the thief, and by a guard a step away.
  const caught = (x: number, gap: number, by: 'citizen' | 'guard', delay: number) => {
    const y = 640;
    const thief = kit.world.rig('citizen', { view: 'front', outfit: randomOutfit(), clip: 'idle' });
    thief.setPosition(x, y);
    const catcher = kit.world.rig(by, {
      view: 'side',
      mirror: gap > 0,
      ...(by === 'citizen' ? { outfit: randomOutfit() } : { tints: randomLook('guard') }),
      clip: 'idle',
    });
    catcher.setPosition(x + gap, y);
    let fired = true;
    loop(
      kit,
      2800,
      () => {
        fired = false;
        thief.play('idle', { restart: true });
      },
      (t) => {
        if (fired || t < delay) return;
        fired = true;
        thief.play('caught', { restart: true });
        const head = { x, y: y - HEAD_PX };
        kit.world.fx.spawn('caughtBurst', head);
        kit.world.fx.coinArc(head, { x: x + gap, y: y - HEAD_PX }, 650);
      },
    );
  };
  caught(1080, 52, 'citizen', 400);
  caught(1480, 180, 'guard', 1000);
}

/** Party effects (SPEC §6.14, §6.15): the reveal's crown and confetti, and the podium's fireworks. */
export function confettiPage(kit: PageKit) {
  kit.label('reveal: ring, crown, confetti', 480, 1020, 20);
  kit.label('podium: fireworks, a burst every 650 ms', 1440, 1020, 20);
  const spots = [300, 660];
  spots.forEach((x, i) => {
    const y = 960;
    const r = kit.world.rig('citizen', { view: 'front', outfit: randomOutfit(), clip: 'handsUp' });
    r.setPosition(x, y);
    const color = i === 0 ? theme.players.cobalt : theme.players.jade;
    loop(
      kit,
      4200,
      () => {
        kit.world.fx.spawn('playerRing', { x, y }, { tint: color.fill.num, scale: 1.35, ms: 4100 });
        kit.world.fx.spawn('crown', { x, y: y - HEAD_PX - 6 }, { scale: 1.25, ms: 4100 });
        kit.world.fx.spawn('confetti', { x, y: y - HEAD_PX - 40 });
      },
      () => {},
    );
  });
  const sky = [
    { x: 1200, y: 420 },
    { x: 1700, y: 380 },
    { x: 1440, y: 620 },
  ];
  let n = 0;
  loop(
    kit,
    650,
    () => {
      const at = sky[n % sky.length]!;
      kit.world.fx.spawn(n++ % 2 ? 'fireworkGold' : 'fireworkWhite', at, { scale: 2.4 });
    },
    () => {},
  );
}
