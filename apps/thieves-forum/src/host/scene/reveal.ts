// The end-of-round reveal in the scene (SPEC §6.14): the NPCs dim (~55% black) while every player stands
// lit with a ring under the feet in their player color (the first time player colors appear on the TV);
// when a top earner's card opens, a gold laurel crown hovers over their head, bobbing and spinning,
// with a confetti burst. The DOM cards, name tags and the "+haul" tags are ui/reveal.ts. The data
// comes from `getRevealStage()` (ui/revealStage.ts, published by the DOM UI), so this module needs no
// wiring; it draws nothing at all while no reveal is on screen, and stays inside SPEC §6.11 because
// players only exist here after the round ended. `prefers-reduced-motion`: a still crown and no
// confetti or ring pulse.
import type * as Phaser from 'phaser';
import type { Vec2 } from '../../content/types';
import { theme } from '../../shared/theme';
import { addPiece, destroyPiece, placePiece, setPieceAlpha, tintPiece } from '../render/atlas';
import type { ArtPiece } from '../render/atlas';
import { CANVAS_H, CANVAS_W, CHAR_UNIT_PX } from '../render/camera';
import type { RigSprite } from '../render/rig';
import { getRevealStage } from '../ui/revealStage';
import { reducedMotion } from '../ui/motion';
import type { SceneKit, SceneModule } from './modules';

/** The NPC dim: ~55% black (SPEC §6.14). */
const DIM_ALPHA = 0.55;
/** Sort depths: above every y-sorted character (screen y < 1080), so the dim covers NPCs only once the players move above it. */
const DIM_DEPTH = 4000;
const LIT_DEPTH = 5000;
const RING_SCALE = 1.35;
const CROWN_SCALE = 1.25;
/** Crown float above the head point the scene gives (px). */
const CROWN_LIFT_PX = 6;

interface Mark {
  ring: ArtPiece;
  crown: ArtPiece | null;
  crownAt: number;
}

interface RevealDraw {
  dim: Phaser.GameObjects.Graphics;
  marks: Map<number, Mark>;
  age: number;
  /** Crowned so far, so confetti bursts once per player. */
  burst: Set<number>;
}

const state = new WeakMap<Phaser.Scene, RevealDraw>();
const still = reducedMotion();

function tearDown(scene: Phaser.Scene): void {
  const d = state.get(scene);
  if (!d) return;
  d.dim.destroy();
  for (const m of d.marks.values()) {
    destroyPiece(m.ring);
    if (m.crown) destroyPiece(m.crown);
  }
  state.delete(scene);
}

/** The rig drawn at a foot point (the scene gives ids, not rigs; the match is by position). */
function rigAt(kit: SceneKit, foot: Vec2): RigSprite | null {
  for (const r of kit.world.rigs) {
    if (r.rigId === 'citizen' && Math.abs(r.root.x - foot.x) < 1 && Math.abs(r.root.y - foot.y) < 1)
      return r;
  }
  return null;
}

const reveal: SceneModule = {
  frame(_view, dt, kit) {
    const st = getRevealStage();
    const scene = kit.scene;
    if (!st) {
      tearDown(scene);
      return;
    }
    let d = state.get(scene);
    if (!d) {
      const dim = scene.add.graphics();
      dim.fillStyle(theme.color.background.num, DIM_ALPHA);
      dim.fillRect(0, 0, CANVAS_W, CANVAS_H);
      dim.setDepth(DIM_DEPTH);
      kit.world.layers.world.add(dim);
      d = { dim, marks: new Map(), age: 0, burst: new Set() };
      state.set(scene, d);
    }
    d.age += dt;
    const pulse = still ? 1 : 0.85 + 0.15 * Math.sin(d.age / 450);

    st.entries.forEach((entry, i) => {
      const foot = kit.foot(entry.character);
      if (!foot) return;
      let m = d.marks.get(entry.character);
      if (!m) {
        const ring = kit.world.lib.piece('player-ring');
        tintPiece(ring, { player: theme.players[entry.color].fill.num });
        addPiece(ring, kit.world.layers.world);
        m = { ring, crown: null, crownAt: -1 };
        d.marks.set(entry.character, m);
      }
      // Lit above the dim: the ring just under the character, the character over it.
      const rig = rigAt(kit, foot);
      rig?.root.setDepth(LIT_DEPTH + foot.y);
      for (const l of m.ring.layers) l.img.setDepth(LIT_DEPTH + foot.y - 1);
      placePiece(m.ring, foot.x, foot.y, CHAR_UNIT_PX * RING_SCALE);
      setPieceAlpha(m.ring, pulse);

      // The crown appears when the top earner's own card opens (lowest → highest).
      const crowned = entry.top && st.step > i;
      if (crowned && !m.crown) {
        m.crown = kit.world.lib.piece('crown-laurel');
        m.crownAt = d.age;
        addPiece(m.crown, kit.world.layers.overlay);
        const head = kit.head(entry.character);
        if (!still && head && !d.burst.has(entry.character)) {
          d.burst.add(entry.character);
          kit.world.fx.spawn('confetti', { x: head.x, y: head.y - 40 });
        }
      } else if (!crowned && m.crown) {
        destroyPiece(m.crown);
        m.crown = null;
      }
      const head = kit.head(entry.character);
      if (m.crown && head) {
        const t = d.age - m.crownAt;
        const rise = still ? 1 : Math.min(1, t / 350);
        const bob = still ? 0 : Math.sin(d.age / 320) * 4;
        const spin = still ? 1 : Math.max(0.35, Math.abs(Math.cos(d.age / 500)));
        placePiece(
          m.crown,
          head.x,
          head.y - CROWN_LIFT_PX + bob - (1 - rise) * 30,
          CHAR_UNIT_PX * CROWN_SCALE,
          0,
          spin,
          1,
        );
        setPieceAlpha(m.crown, rise);
      }
    });
  },
};

export default reveal;
