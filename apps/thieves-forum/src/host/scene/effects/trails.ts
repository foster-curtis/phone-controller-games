// Motion trails on the TV (SPEC §6.9, §6.16; ART_NOTES "Effects"; BUILD_PLAN TF20): ghosts of a tossed
// coin along its arc, and speed lines behind a runner. Positions come from the caller, so the market
// scene (`index.ts`) and the art gallery draw the same thing.
import type { Vec2 } from '../../../content/types';
import {
  addPiece,
  destroyPiece,
  placePiece,
  setPieceAlpha,
  type ArtPiece,
} from '../../render/atlas';
import { CHAR_UNIT_PX, GROUND_FACTOR } from '../../render/camera';
import { EFFECT_FRAMES } from '../../render/effectFrames';
import type { RenderWorld } from '../../render/world';
import { coinFlight } from '../coinToss';

/** Each ghost follows the coin by this much, ms, fainter the later it comes. */
const GHOST_LAG_MS = [45, 90, 135, 180] as const;
const GHOST_ALPHA = [0.45, 0.32, 0.2, 0.1] as const;

/** The fading ghosts behind one tossed coin, so its small arc reads from the couch. */
export class CoinTrail {
  private readonly ghosts: ArtPiece[];
  private age = 0;

  constructor(
    world: RenderWorld,
    private readonly from: Vec2,
    private readonly to: Vec2,
    private readonly flightMs: number,
  ) {
    this.ghosts = GHOST_LAG_MS.map(() => {
      const p = world.lib.piece(EFFECT_FRAMES.coin.frame);
      addPiece(p, world.layers.overlay);
      setPieceAlpha(p, 0);
      return p;
    });
  }

  /** False once the last ghost has landed. */
  update(dtMs: number): boolean {
    this.age += dtMs;
    this.ghosts.forEach((p, i) => {
      const u = (this.age - GHOST_LAG_MS[i]!) / this.flightMs;
      if (u <= 0 || u >= 1) return setPieceAlpha(p, 0);
      const f = coinFlight(u);
      const x = this.from.x + (this.to.x - this.from.x) * f.along;
      const y = this.from.y + (this.to.y - this.from.y) * f.along - f.lift;
      placePiece(p, x, y, CHAR_UNIT_PX, 0, 0.9, 0.9 * f.flip);
      setPieceAlpha(p, GHOST_ALPHA[i]!);
    });
    return this.age < this.flightMs + GHOST_LAG_MS[GHOST_LAG_MS.length - 1]!;
  }

  destroy() {
    for (const p of this.ghosts) destroyPiece(p);
  }
}

/** A runner throws off a new set of lines this often, ms. */
export const LINES_EVERY_MS = 190;
const LINES_MS = 340;
const LINES_SCALE = 1.3;
/** The runner's middle above the feet, and how far behind it the lines start (px). */
const MIDDLE_PX = 50;
const BEHIND = { x: 14, y: 56 } as const;

/** One set of speed lines behind a runner at `foot` (screen px) heading along `facing` (world radians). */
export function speedLinesBehind(world: RenderWorld, foot: Vec2, facing: number): void {
  const angle = Math.atan2(Math.sin(facing) * GROUND_FACTOR, Math.cos(facing));
  world.fx.spawn(
    'speedLines',
    {
      x: foot.x - Math.cos(angle) * BEHIND.x,
      y: foot.y - MIDDLE_PX - Math.sin(angle) * BEHIND.y,
    },
    { angle, ms: LINES_MS, scale: LINES_SCALE },
  );
}
