// Coin toss on the TV (SPEC §6.9, §6.16 "coin toss arc and glint"; ART_NOTES "Effects"): from the
// `coinToss` / `coinLanded` / `coinPicked` TV events, the coin arcs a short way ahead flipping end over
// end, bounces once, lies flat and glints (the whole flight is `balance.toss.flightMs`, under 1 s), and
// stays on the paving, glinting now and then, until someone picks it up. A coin an NPC drops by itself
// (`coinDropped`, TF13-fix-1, SPEC §6.10) just appears flat at its heel. The coin vanishes at the grab
// moment of the pick-up clip (a citizen beside it in `coinPickUp` for `GRAB_AT` of the bend), or at
// `coinPicked` at the latest. The thrower's throw is the scene's own (pose clip). Reads only the tv
// events and the WorldView (SPEC §6.11), so an NPC's and a player's pick-up look the same.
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
/** The pick-up clip's hand closes on the coin this far into the bend (`render/clips/citizen.ts`). */
const GRAB_AT = 0.6;
/** A citizen in `coinPickUp` this close to a coin (tiles) is picking that one up. */
const PICKER_NEAR = CONTENT.balance.coins.besideGap + 0.4;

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
  /** The landing spot in tiles (`to` is on screen). */
  at: Vec2;
  /** ms the nearest citizen has been bending for it (−1 = nobody). */
  bend: number;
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
        at: { ...e.to },
        bend: -1,
        age: 0,
        flying,
        flat: null,
        nextGlint: 0,
      });
    } else if (e.e === 'coinDropped') {
      remove(e.coin);
      const to = kit.toScreen(e.at);
      const c: LiveCoin = {
        from: to,
        to,
        at: { ...e.at },
        bend: -1,
        age: 0,
        flying: null,
        flat: null,
        nextGlint: 0,
      };
      coins.set(e.coin, c);
      land(c, kit);
    } else if (e.e === 'coinLanded') {
      const c = coins.get(e.coin);
      if (c) land(c, kit);
    } else if (e.e === 'coinPicked') {
      remove(e.coin);
    } else if (e.e === 'phase' && e.phase !== 'play') {
      for (const id of [...coins.keys()]) remove(id);
    }
  },

  frame(view, dtMs, kit) {
    const flightMs = CONTENT.balance.toss.flightMs;
    const grabMs = CONTENT.balance.coins.pickUpMs * GRAB_AT;
    for (const c of coins.values()) {
      c.age += dtMs;
      if (c.flat) {
        // The grab moment: hide the coin once a citizen beside it is that far into the bend.
        const bending = view.characters.some(
          (ch) =>
            ch.pose === 'coinPickUp' && Math.hypot(ch.x - c.at.x, ch.y - c.at.y) <= PICKER_NEAR,
        );
        c.bend = bending ? Math.max(0, c.bend) + dtMs : -1;
        setPieceAlpha(c.flat, c.bend >= grabMs ? 0 : 1);
        if (c.bend >= grabMs) continue;
      }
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
