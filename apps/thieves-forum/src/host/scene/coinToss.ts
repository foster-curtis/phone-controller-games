// Coin toss on the TV (SPEC §6.9, §6.16 "coin toss arc and glint"; ART_NOTES "Effects"): from the
// `coinToss` / `coinLanded` / `coinPicked` TV events, the coin arcs a short way ahead flipping end over
// end, bounces once, lies flat and glints (the whole flight is `balance.toss.flightMs`, under 1 s), and
// stays on the paving, glinting now and then, until someone picks it up. The thrower's throw and the
// merchant's "?" are the scene's own (pose clips, `merchantQuestion`). Reads only tv events (SPEC §6.11).
import { CONTENT } from '../../content';
import type { Vec2 } from '../../content/types';
import { addPiece, destroyPiece, placePiece, setPieceAlpha, type ArtPiece } from '../render/atlas';
import { CHAR_UNIT_PX } from '../render/camera';
import { EFFECT_FRAMES } from '../render/effectFrames';
import type { SceneKit, SceneModule } from './modules';

/** Share of the flight spent on the first arc; the rest is the bounce. */
const FIRST_ARC = 0.72;
/** The first arc lands this far along the throw; the bounce covers the rest. */
const FIRST_REACH = 0.85;
/** Arc heights, screen px. */
const ARC_PX = 70;
const BOUNCE_PX = 12;
/** A lying coin glints again every so often, ms. */
const GLINT_EVERY_MS = 1400;

/**
 * Where a tossed coin is at `u` (0..1 of the flight): the fraction of the way from thrower to landing
 * spot, its height above the ground (px) and the flip (−1..1, a vertical squash for end over end).
 */
export function coinFlight(u: number): { along: number; lift: number; flip: number } {
  const t = Math.min(1, Math.max(0, u));
  if (t < FIRST_ARC) {
    const k = t / FIRST_ARC;
    return { along: FIRST_REACH * k, lift: Math.sin(k * Math.PI) * ARC_PX, flip: Math.cos(k * 14) };
  }
  const k = (t - FIRST_ARC) / (1 - FIRST_ARC);
  return {
    along: FIRST_REACH + (1 - FIRST_REACH) * k,
    lift: Math.sin(k * Math.PI) * BOUNCE_PX,
    flip: Math.cos(k * 4),
  };
}

interface LiveCoin {
  from: Vec2;
  to: Vec2;
  age: number;
  flying: ArtPiece | null;
  flat: ArtPiece | null;
  nextGlint: number;
}

const coins = new Map<number, LiveCoin>();

function land(c: LiveCoin, kit: SceneKit): void {
  if (c.flying) destroyPiece(c.flying);
  c.flying = null;
  if (c.flat) return;
  c.flat = kit.world.lib.piece(EFFECT_FRAMES.coinFlat.frame);
  addPiece(c.flat, kit.world.layers.ground);
  placePiece(c.flat, c.to.x, c.to.y, CHAR_UNIT_PX);
  kit.world.fx.spawn('glint', { x: c.to.x, y: c.to.y - 4 });
  c.nextGlint = c.age + GLINT_EVERY_MS;
}

function remove(id: number): void {
  const c = coins.get(id);
  if (!c) return;
  if (c.flying) destroyPiece(c.flying);
  if (c.flat) destroyPiece(c.flat);
  coins.delete(id);
}

const coinToss: SceneModule = {
  event(e, _view, kit) {
    if (e.e === 'coinToss') {
      remove(e.coin);
      const flying = kit.world.lib.piece(EFFECT_FRAMES.coin.frame);
      addPiece(flying, kit.world.layers.overlay);
      const from = kit.toScreen(e.from);
      placePiece(flying, from.x, from.y, CHAR_UNIT_PX);
      coins.set(e.coin, {
        from,
        to: kit.toScreen(e.to),
        age: 0,
        flying,
        flat: null,
        nextGlint: 0,
      });
    } else if (e.e === 'coinLanded') {
      const c = coins.get(e.coin);
      if (c) land(c, kit);
    } else if (e.e === 'coinPicked') {
      remove(e.coin);
    } else if (e.e === 'phase' && e.phase !== 'play') {
      for (const id of [...coins.keys()]) remove(id);
    }
  },

  frame(_view, dtMs, kit) {
    const flightMs = CONTENT.balance.toss.flightMs;
    for (const c of coins.values()) {
      c.age += dtMs;
      if (c.flying) {
        if (c.age >= flightMs) land(c, kit);
        else {
          const f = coinFlight(c.age / flightMs);
          const x = c.from.x + (c.to.x - c.from.x) * f.along;
          const y = c.from.y + (c.to.y - c.from.y) * f.along - f.lift;
          placePiece(c.flying, x, y, CHAR_UNIT_PX, 0, 1, f.flip);
          setPieceAlpha(c.flying, 1);
        }
      } else if (c.flat && c.age >= c.nextGlint) {
        kit.world.fx.spawn('glint', { x: c.to.x, y: c.to.y - 4 });
        c.nextGlint = c.age + GLINT_EVERY_MS;
      }
    }
  },
};

export default coinToss;
