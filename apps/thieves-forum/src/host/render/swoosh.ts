// The directional glance swoosh (SPEC §6.6, §6.8; TF1-fix-3, user C2 notes): during the wind-up,
// copies of the delivered `effects/glance-swoosh.svg` lines sweep in an arc from the glancer's head
// toward the target, so the TV shows which way he is about to look. Composed from the one effect
// frame (no new art). Pure, so tests sample it headless; `effects.ts` draws it.

/**
 * Arc tuning (render-only). Radii in screen px from the arc's middle, angles in radians.
 * TF20: a round shows 100 to 150 wind-ups, so the arc is one quick sweep in the first third, while
 * the head snaps round, and then only the last mark stays, pointing at the target until he looks.
 */
export const SWOOSH = {
  pieces: 3,
  /** Distance of the first and last piece from the arc's middle: just clear of the hair. */
  r0: 36,
  r1: 48,
  /** How far round the arc starts from the target direction, toward "above the head". */
  sweep: 1.15,
  /** Each piece appears this fraction of the lifetime after the one before. */
  stagger: 0.09,
  /** The sweeping pieces last this fraction of the lifetime; the last one stays to the end. */
  sweepLife: 0.26,
  /** The last piece fades out from here, ending as the look begins. */
  holdUntil: 0.86,
  /** The last piece's scale; the sweep grows up to it. */
  scale: 1.5,
  /**
   * The arc's middle, this far below the head-top point, px. High on the head, so the mark for someone
   * right beside him sits over their hair, never on a face (SPEC §6.11: it aims, it doesn't tag).
   */
  headDy: 6,
  /** The direction the delivered drawing's lines bulge toward (up and right). */
  art: -Math.PI / 4,
  /** Default lifetime, ms (the scene passes the wind-up's). */
  ms: 700,
} as const;

export interface SwooshPiece {
  /** Offset from the arc's middle, screen px. */
  dx: number;
  dy: number;
  /** Rotation, radians (clockwise, y down). */
  rot: number;
  alpha: number;
  scale: number;
}

/**
 * The arc's pieces at lifetime fraction `u` (0–1) for a target at screen `angle` (0 = right, y
 * down). The arc starts above the head on the target's side and curves round to end on the
 * target's direction, each piece turned so its lines bulge toward where it sits.
 */
export function swooshArc(angle: number, u: number): SwooshPiece[] {
  const n: number = SWOOSH.pieces;
  // Curve in from above: start on the upper side of the target direction.
  const side = Math.cos(angle) >= 0 ? 1 : -1;
  const out: SwooshPiece[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    const a = angle - side * SWOOSH.sweep * (1 - s);
    const r = SWOOSH.r0 + (SWOOSH.r1 - SWOOSH.r0) * s;
    const last = i === n - 1;
    const since = u - i * SWOOSH.stagger;
    const pop = Math.max(0, Math.min(1, since / 0.05));
    const fade = last
      ? Math.min(1, (1 - u) / (1 - SWOOSH.holdUntil))
      : Math.min(1, (SWOOSH.sweepLife - since) / (SWOOSH.sweepLife * 0.6));
    out.push({
      dx: Math.cos(a) * r,
      dy: Math.sin(a) * r,
      rot: a - SWOOSH.art,
      alpha: since <= 0 ? 0 : Math.max(0, pop * fade),
      scale: SWOOSH.scale * (0.6 + 0.4 * s) * (0.7 + 0.3 * pop),
    });
  }
  return out;
}
