// The directional glance swoosh (SPEC §6.6, §6.8; TF1-fix-3, user C2 notes): during the wind-up,
// copies of the delivered `effects/glance-swoosh.svg` lines sweep in an arc from the glancer's head
// toward the target, so the TV shows which way he is about to look. Composed from the one effect
// frame (no new art). Pure, so tests sample it headless; `effects.ts` draws it.

/** Arc tuning (render-only). Radii in screen px from the head-top point, angles in radians. */
export const SWOOSH = {
  pieces: 3,
  /** Distance of the first and last piece from the head. */
  r0: 12,
  r1: 38,
  /** How far round the arc starts from the target direction, toward "above the head". */
  sweep: 0.9,
  /** Each piece appears this fraction of the lifetime after the one before. */
  stagger: 0.16,
  /** The direction the delivered drawing's lines bulge toward (up and right). */
  art: -Math.PI / 4,
  /** Default lifetime, ms (the scene passes the wind-up's). */
  ms: 700,
} as const;

export interface SwooshPiece {
  /** Offset from the head point, screen px. */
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
  const span = 1 - (n - 1) * SWOOSH.stagger;
  const out: SwooshPiece[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    const a = angle - side * SWOOSH.sweep * (1 - s);
    const r = SWOOSH.r0 + (SWOOSH.r1 - SWOOSH.r0) * s;
    const v = Math.max(0, Math.min(1, (u - i * SWOOSH.stagger) / span));
    const pop = Math.min(1, v * 5);
    const fade = v > 0.7 ? 1 - (v - 0.7) / 0.3 : 1;
    out.push({
      dx: Math.cos(a) * r,
      dy: Math.sin(a) * r,
      rot: a - SWOOSH.art,
      alpha: v <= 0 ? 0 : pop * fade,
      scale: 0.7 + 0.3 * pop,
    });
  }
  return out;
}
