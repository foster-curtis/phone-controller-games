// Effect spawners (SPEC §6.9, §6.12–§6.16, §6.21; ART_NOTES "Effects"): one-shot effects composed from
// the delivered frames, timed by the curves in `timing.ts` (TF20). Effects never mark a grab, a
// pickpocket or a tip payout (§6.11).
// Confetti bursts into single pieces that fall like paper (TF1-fix-1, `confetti.ts`). A glance
// swoosh with an `angle` is a directional arc from the head toward the target (TF1-fix-3, `swoosh.ts`).
// White line art (swoosh, speed lines, glint) gets ink-tinted copies behind it, because white alone
// disappears on the pale paving. `prefers-reduced-motion`: no confetti, fireworks or coin shower, and
// everything else fades in place, so what it says still shows.
import type * as Phaser from 'phaser';
import type { Vec2 } from '../../content/types';
import { theme } from '../../shared/theme';
import { reducedMotion } from '../ui/motion';
import {
  addPiece,
  destroyPiece,
  placePiece,
  setPieceAlpha,
  tintPiece,
  type ArtLibrary,
  type ArtPiece,
} from './atlas';
import { CHAR_UNIT_PX } from './camera';
import { CONFETTI, confettiBurst, flakeFlip, stepFlake, type Flake } from './confetti';
import { EFFECT_FRAMES } from './effectFrames';
import { SWOOSH, swooshArc } from './swoosh';
import {
  BURST,
  FIREWORK,
  SHOWER,
  burstRattle,
  easeOut,
  fadeTail,
  fireworkRing,
  fireworkSpark,
  glintAt,
  popScale,
  showerCoin,
} from './timing';
import type { EffectKind, EffectOptions, EffectSpawner } from './types';

type Layers = Record<'ground' | 'overlay', Phaser.GameObjects.Layer>;

/** One piece of a composed effect; anything else is the kind's own frame, popped in and faded out. */
type Part =
  | { k: 'flake'; flake: Flake }
  /** A piece of a directional glance swoosh: its index in the arc and the target angle. */
  | { k: 'swoosh'; i: number; angle: number }
  | { k: 'lines'; angle: number }
  | { k: 'echo' }
  /** A coin of the pot's shower. */
  | { k: 'shower'; i: number; from: Vec2; to: Vec2 }
  | { k: 'ring'; turn: number; size: number }
  | { k: 'spark'; i: number }
  | { k: 'flash' };

interface Live {
  kind: EffectKind;
  piece: ArtPiece;
  /** Ink copies behind white line art, as an outline. */
  ink: ArtPiece[];
  at: Vec2;
  /** ms; below 0 while a staggered piece waits its turn. */
  age: number;
  ms: number;
  scale: number;
  mirror: boolean;
  part?: Part;
}

const FIREWORK_PARTS: ReadonlySet<Part['k']> = new Set(['ring', 'spark', 'flash']);
const OUTLINED: ReadonlySet<EffectKind> = new Set(['glanceSwoosh', 'speedLines', 'glint']);
/** Where the ink copies sit around the white art, px. */
const INK_OFFSETS: readonly Vec2[] = [
  { x: -1.6, y: -1.6 },
  { x: 1.6, y: 1.6 },
];
const INK_ALPHA = 0.8;
/** Speed lines slide back this far over their life, px. */
const LINES_SLIDE_PX = 22;

export class Effects implements EffectSpawner {
  private live: Live[] = [];

  constructor(
    private readonly lib: ArtLibrary,
    private readonly layers: Layers,
    private readonly unitPx = CHAR_UNIT_PX,
    private readonly still = reducedMotion(),
  ) {}

  get active(): number {
    return this.live.length;
  }

  spawn(kind: EffectKind, at: Vec2, opts: EffectOptions = {}) {
    switch (kind) {
      case 'confetti':
        return this.confetti(at, opts);
      case 'fireworkGold':
      case 'fireworkWhite':
        return this.firework(kind, at, opts);
      case 'caughtBurst':
        return this.burst(at, opts);
      case 'glanceSwoosh':
        if (opts.angle === undefined) break;
        for (let i = 0; i < SWOOSH.pieces; i++)
          this.add(
            kind,
            { x: at.x, y: at.y + SWOOSH.headDy },
            { ms: SWOOSH.ms, ...opts },
            { k: 'swoosh', i, angle: opts.angle },
          );
        return;
      case 'speedLines':
        if (opts.angle === undefined) break;
        this.add(kind, at, opts, { k: 'lines', angle: opts.angle });
        return;
      default:
    }
    this.add(kind, at, opts);
  }

  coinArc(from: Vec2, to: Vec2, ms = 700) {
    const a = { x: from.x, y: from.y + SHOWER.purseDy };
    const b = { x: to.x, y: to.y + SHOWER.purseDy };
    if (this.still) return this.spawn('glint', b);
    for (let i = 0; i < SHOWER.coins; i++)
      this.add(
        'coin',
        a,
        { ms },
        { k: 'shower', i, from: a, to: b },
        -SHOWER.delayMs - i * SHOWER.staggerMs,
      );
  }

  update(dtMs: number) {
    const done: Live[] = [];
    for (const e of this.live) {
      e.age += dtMs;
      if (e.age >= e.ms) done.push(e);
      else this.draw(e);
    }
    if (done.length === 0) return;
    this.live = this.live.filter((e) => e.age < e.ms);
    for (const e of done) {
      destroyPiece(e.piece);
      for (const p of e.ink) destroyPiece(p);
      if (e.part?.k === 'shower' && e.part.i === SHOWER.coins - 1) this.spawn('glint', e.part.to);
    }
  }

  private add(kind: EffectKind, at: Vec2, opts: EffectOptions, part?: Part, age = 0) {
    const k = EFFECT_FRAMES[kind];
    // Fireworks burst behind the podium's characters, never across a face.
    const behind = k.ground || (part !== undefined && FIREWORK_PARTS.has(part.k));
    const layer = behind ? this.layers.ground : this.layers.overlay;
    const frame = part?.k === 'flake' ? part.flake.frame : k.frame;
    const piece = this.lib.piece(frame);
    if (kind === 'playerRing' && opts.tint !== undefined) tintPiece(piece, { player: opts.tint });
    const ink = OUTLINED.has(kind) ? INK_OFFSETS.map(() => this.lib.piece(frame)) : [];
    for (const p of ink) {
      for (const l of p.layers) l.img.setTint(theme.color.brandInk.num);
      addPiece(p, layer);
    }
    addPiece(piece, layer);
    const e: Live = {
      kind,
      piece,
      ink,
      at,
      age,
      ms: opts.ms ?? k.ms,
      scale: opts.scale ?? 1,
      mirror: opts.mirror ?? false,
      ...(part ? { part } : {}),
    };
    this.live.push(e);
    this.draw(e);
    return e;
  }

  /** A burst of single confetti pieces, smaller and more of them than the delivered sheet. */
  private confetti(at: Vec2, opts: EffectOptions) {
    if (this.still) return;
    const o = { ms: CONFETTI.ms, ...opts, scale: (opts.scale ?? 1) * CONFETTI.scale };
    for (const flake of confettiBurst(at)) this.add('confetti', at, o, { k: 'flake', flake });
  }

  /** The catch starburst (SPEC §6.13), with an echo of itself thrown outward as it lands. */
  private burst(at: Vec2, opts: EffectOptions) {
    const p = { x: at.x, y: at.y - BURST.liftPx };
    const scale = (opts.scale ?? 1) * BURST.scale;
    if (!this.still)
      this.add('caughtBurst', p, { ...opts, ms: BURST.echoMs, scale }, { k: 'echo' });
    this.add('caughtBurst', p, { ...opts, scale });
  }

  /** A firework (SPEC §6.15): flash, rays, an inner ring in the other color, falling sparks. */
  private firework(kind: 'fireworkGold' | 'fireworkWhite', at: Vec2, opts: EffectOptions) {
    if (this.still) return;
    const other = kind === 'fireworkGold' ? 'fireworkWhite' : 'fireworkGold';
    const ms = opts.ms ?? EFFECT_FRAMES[kind].ms;
    this.add(kind, at, opts, { k: 'ring', turn: 0, size: 1 });
    this.add(
      other,
      at,
      { ...opts, ms: ms - FIREWORK.innerDelayMs },
      { k: 'ring', turn: FIREWORK.innerTurn, size: FIREWORK.innerScale },
      -FIREWORK.innerDelayMs,
    );
    const tint = kind === 'fireworkGold' ? theme.color.gold.num : theme.color.brandPaper.num;
    const glints = [
      this.add('glint', at, { ...opts, ms: FIREWORK.flashMs }, { k: 'flash' }),
      ...Array.from({ length: FIREWORK.sparks }, (_, i) =>
        this.add('glint', at, { ...opts, ms }, { k: 'spark', i }),
      ),
    ];
    for (const g of glints) {
      for (const l of g.piece.layers) l.img.setTint(tint);
      // The night sky behind a firework needs no outline.
      for (const p of g.ink) destroyPiece(p);
      g.ink = [];
    }
  }

  private place(e: Live, x: number, y: number, k: number, rot: number, sx: number, sy: number) {
    placePiece(e.piece, x, y, k, rot, sx, sy);
    e.ink.forEach((p, i) =>
      placePiece(p, x + INK_OFFSETS[i]!.x, y + INK_OFFSETS[i]!.y, k, rot, sx, sy),
    );
  }

  private fade(e: Live, alpha: number) {
    setPieceAlpha(e.piece, alpha);
    for (const p of e.ink) setPieceAlpha(p, alpha * INK_ALPHA);
  }

  private draw(e: Live) {
    if (e.age < 0) return this.fade(e, 0);
    const u = Math.min(1, e.age / e.ms);
    if (e.part) return this.drawPart(e, e.part, u);
    const { x, y } = e.at;
    const k = this.unitPx * e.scale;
    const dir = e.mirror ? -1 : 1;
    if (this.still) {
      this.place(e, x, y, k, 0, dir, 1);
      this.fade(e, Math.min(1, e.age / 150, fadeTail(u)));
      return;
    }
    const pop = popScale(e.age);
    switch (e.kind) {
      case 'glint': {
        const g = glintAt(u);
        this.place(e, x, y, k * 1.5, g.rot, g.scale, g.scale);
        this.fade(e, g.alpha);
        return;
      }
      case 'thiefBubble':
        // Shakes while it is fresh, then holds still to be read.
        this.place(e, x + Math.sin(e.age / 22) * 3 * (1 - easeOut(e.age / 500)), y, k, 0, pop, pop);
        break;
      case 'caughtBurst':
        this.place(e, x, y, k, burstRattle(e.age), pop, pop);
        break;
      case 'crown': {
        // Bobs and spins; never quite edge-on, so it never vanishes.
        const spin = Math.max(0.35, Math.abs(Math.cos(e.age / 500)));
        this.place(e, x, y + Math.sin(e.age / 320) * 4, k, 0, spin * pop, pop);
        break;
      }
      default:
        this.place(e, x, y, k, 0, dir * pop, pop);
    }
    this.fade(e, fadeTail(u));
  }

  private drawPart(e: Live, part: Part, u: number) {
    const { x, y } = e.at;
    const k = this.unitPx * e.scale;
    switch (part.k) {
      case 'flake': {
        const f = part.flake;
        if (e.age > f.age) stepFlake(f, e.age - f.age);
        this.place(e, f.x, f.y, k, f.rot, flakeFlip(f), 1);
        return this.fade(e, fadeTail(u, 0.2));
      }
      case 'swoosh': {
        // Reduced motion: no sweep, only the mark that points at the target.
        const p = swooshArc(part.angle, this.still ? Math.max(u, 0.5) : u)[part.i]!;
        this.place(e, x + p.dx, y + p.dy, k * p.scale, p.rot, 1, 1);
        return this.fade(e, p.alpha);
      }
      case 'lines': {
        const back = this.still ? 0 : LINES_SLIDE_PX * easeOut(u);
        this.place(
          e,
          x - Math.cos(part.angle) * back,
          y - Math.sin(part.angle) * back,
          k,
          part.angle,
          1,
          1,
        );
        return this.fade(e, Math.min(1, u * 8, fadeTail(u, 0.6)));
      }
      case 'echo':
        this.place(e, x, y, k * (1 + (BURST.echoTo - 1) * easeOut(u)), 0, 1, 1);
        return this.fade(e, BURST.echoAlpha * (1 - u));
      case 'shower': {
        const c = showerCoin(part.i, u);
        this.place(
          e,
          part.from.x + (part.to.x - part.from.x) * c.along + c.dx,
          part.from.y + (part.to.y - part.from.y) * c.along - c.lift,
          k,
          0,
          1,
          c.flip,
        );
        return this.fade(e, 1);
      }
      case 'ring': {
        const r = fireworkRing(u);
        const s = r.scale * part.size;
        this.place(e, x, y + r.sag * k, k * s, part.turn, 1, 1);
        return this.fade(e, r.alpha);
      }
      case 'spark': {
        const s = fireworkSpark(part.i, u);
        this.place(e, x + s.dx * k, y + s.dy * k, k * s.scale, u * 4, 1, 1);
        return this.fade(e, s.alpha);
      }
      case 'flash':
        this.place(e, x, y, k * 2.4 * easeOut(u * 2), 0.4, 1, 1);
        return this.fade(e, 1 - u);
    }
  }
}
