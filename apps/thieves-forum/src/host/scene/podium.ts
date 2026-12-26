// The podium in the scene (SPEC §6.15, C2): each placed player's citizen rig in the outfit they wore at
// the end of the last round, standing on their block in the idle clip, 1st (and every tied 1st) with the
// gold laurel crown, plus confetti and amber and white fireworks when the winner is revealed.
// The DOM podium (ui/podium.ts) owns the blocks, names and totals and tells this stage where each
// character stands (1920 x 1080 frame px); the stage is its own small transparent Phaser game over the
// podium, so the market scene needs no wiring. Outfits go through the shared `outfitTints` like every
// other citizen. `reducedMotion` drops the crown bob and the fireworks. Also the (empty) scene module
// the market scene calls, since TF12.
import * as Phaser from 'phaser';
import type { Outfit, Vec2 } from '../../content/types';
import { ATLASES } from '../render/assets';
import {
  addPiece,
  destroyPiece,
  pickAtlasScale,
  placePiece,
  preloadAtlases,
  setPieceAlpha,
} from '../render/atlas';
import type { ArtPiece } from '../render/atlas';
import { CANVAS_H, CANVAS_W, CHAR_UNIT_PX } from '../render/camera';
import type { RigSprite } from '../render/rig';
import { outfitTints } from '../render/tones';
import { RenderWorld } from '../render/world';
import type { SceneModule } from './modules';

/** The host's sound for each firework burst, at a stereo position −1..1 (main.ts sets it, SPEC §6.20). */
export const FIREWORK_SOUND: { burst: ((pan: number) => void) | null } = { burst: null };

const podium: SceneModule = {};

export default podium;

/** One character on the podium. `foot` is in 1920 x 1080 frame px. */
export interface PodiumCharacter {
  /** Stable key (the player's name or id from the row). */
  key: string;
  place: number;
  outfit: Outfit | null;
  foot: Vec2;
  /** Uniform scale on top of the 108 px character (1st to 3rd are larger than the 4th+ row). */
  scale: number;
  /** Gold laurel crown (1st, ties included). */
  crown: boolean;
}

export interface PodiumProbeEntry {
  key: string;
  place: number;
  crown: boolean;
  outfit: Outfit | null;
  /** The slot colors the rig was tinted with (`outfitTints`), 0xRRGGBB. */
  tints: Record<string, number>;
  clip: string | null;
  x: number;
  y: number;
}

export interface PodiumStage {
  /** Replace the standing characters. */
  set(chars: readonly PodiumCharacter[]): void;
  /** Fireworks and confetti on or off (the winner's reveal). */
  celebrate(on: boolean): void;
  probe(): PodiumProbeEntry[];
  /** Resolves once the scene has built (atlases loaded). */
  readonly ready: Promise<void>;
  destroy(): void;
}

/** Crown scale relative to its character and how far above `head-top` it floats (rig units). */
const CROWN_SCALE = 1.1;
const CROWN_LIFT_PX = 10;
/** Fireworks go off at these frame positions, in turn, above the blocks. */
const FIREWORK_SPOTS: readonly Vec2[] = [
  { x: 420, y: 330 },
  { x: 1500, y: 300 },
  { x: 960, y: 240 },
  { x: 720, y: 420 },
  { x: 1240, y: 400 },
];
const FIREWORK_EVERY_MS = 650;
/**
 * The confetti bursts from this far under the winners' feet (TF18-fix-2): a piece climbs at most about
 * 210 px (render/confetti.ts), so it stays below the banner and the winners' names and totals.
 */
const CONFETTI_BELOW_FEET_PX = 60;
const RISE_MS = 600;
const RISE_PX = 70;

interface Stood {
  data: PodiumCharacter;
  rig: RigSprite;
  crown: ArtPiece | null;
  /** Scene age when it appeared, for the rise. */
  born: number;
}

class PodiumScene extends Phaser.Scene {
  private world!: RenderWorld;
  private stood: Stood[] = [];
  private wanted: readonly PodiumCharacter[] = [];
  private celebrating = false;
  private spark = 0;
  private spot = 0;
  private age = 0;
  private built = false;
  private readonly scale1 = pickAtlasScale();

  constructor(
    private readonly still: boolean,
    private readonly onReady: () => void,
  ) {
    super('podium');
  }

  preload() {
    preloadAtlases(this, ATLASES, this.scale1);
  }

  create() {
    this.world = new RenderWorld(this, this.scale1);
    this.built = true;
    this.rebuild();
    this.onReady();
  }

  setChars(chars: readonly PodiumCharacter[]) {
    this.wanted = chars;
    if (this.built) this.rebuild();
  }

  /** Acts only on a change: the TV asks again on every render (10 Hz). */
  setCelebrate(on: boolean) {
    const next = on && !this.still;
    // No winner standing yet: nothing to celebrate (the next render asks again).
    if (next === this.celebrating || (next && !this.wanted.some((c) => c.crown))) return;
    this.celebrating = next;
    this.spark = 0;
    if (this.celebrating) this.world.fx.spawn('confetti', this.confettiOrigin());
  }

  /** Between the winners, under their feet; they are set before the celebration is asked for. */
  private confettiOrigin(): Vec2 {
    const feet = this.wanted.filter((c) => c.crown).map((c) => c.foot);
    const x = feet.reduce((sum, f) => sum + f.x, 0) / feet.length;
    const y = Math.max(...feet.map((f) => f.y));
    return { x, y: y + CONFETTI_BELOW_FEET_PX };
  }

  probe(): PodiumProbeEntry[] {
    return this.stood.map(({ data, rig }) => ({
      key: data.key,
      place: data.place,
      crown: data.crown,
      outfit: data.outfit,
      tints: data.outfit ? { ...outfitTints(data.outfit) } : {},
      clip: rig.clip,
      x: data.foot.x,
      y: data.foot.y,
    }));
  }

  private rebuild() {
    for (const s of this.stood) {
      this.world.rigs.delete(s.rig);
      s.rig.destroy();
      if (s.crown) destroyPiece(s.crown);
    }
    this.stood = this.wanted.map((data) => {
      // No outfit (TF16 not wired yet): the rig's default look, dev only (BUILD_PLAN §8 [TF18]).
      const rig = this.world.rig('citizen', {
        view: 'front',
        clip: 'idle',
        scale: data.scale,
        ...(data.outfit ? { outfit: data.outfit } : {}),
      });
      rig.setPosition(data.foot.x, data.foot.y, data.foot.y);
      rig.play('idle', { offsetMs: (data.foot.x * 7) % 900 });
      let crown: ArtPiece | null = null;
      if (data.crown) {
        crown = this.world.lib.piece('crown-laurel');
        addPiece(crown, this.world.layers.overlay);
      }
      return { data, rig, crown, born: this.age };
    });
    this.placeCrowns();
  }

  private placeCrowns() {
    for (const { data, rig, crown, born } of this.stood) {
      // Each character rises onto its block as it is revealed (cut when motion is reduced).
      const u = this.still ? 1 : Math.min(1, (this.age - born) / RISE_MS);
      const e = 1 - (1 - u) * (1 - u);
      rig.setPosition(data.foot.x, data.foot.y + (1 - e) * RISE_PX, data.foot.y);
      rig.setAlpha(e);
      rig.update(0);
      if (!crown) continue;
      setPieceAlpha(crown, e);
      const head = rig.attach('head-top');
      const x = head?.x ?? data.foot.x;
      const base = head?.y ?? data.foot.y - 108 * data.scale;
      const bob = this.still ? 0 : Math.sin(this.age / 320) * 4;
      const spin = this.still ? 1 : Math.cos(this.age / 500);
      placePiece(
        crown,
        x,
        base - CROWN_LIFT_PX * data.scale + bob,
        CHAR_UNIT_PX * data.scale * CROWN_SCALE,
        0,
        Math.max(0.35, Math.abs(spin)),
        1,
      );
    }
  }

  override update(_time: number, delta: number) {
    if (!this.built) return;
    const dt = Math.min(Math.max(0, delta), 100);
    this.age += dt;
    this.world.update(dt);
    this.placeCrowns();
    // The stage outlives its screen: once the podium is taken off the TV, by any route, the party ends.
    if (!this.game.canvas.isConnected) this.setCelebrate(false);
    if (this.celebrating) {
      this.spark -= dt;
      if (this.spark <= 0) {
        this.spark = FIREWORK_EVERY_MS;
        const at = FIREWORK_SPOTS[this.spot++ % FIREWORK_SPOTS.length]!;
        // Amber and white, alternating (SPEC §6.15).
        this.world.fx.spawn(this.spot % 2 ? 'fireworkGold' : 'fireworkWhite', at, { scale: 2.4 });
        FIREWORK_SOUND.burst?.((at.x / CANVAS_W) * 2 - 1);
      }
    }
  }
}

export interface PodiumStageOptions {
  /** `prefers-reduced-motion`: a still crown and no fireworks. */
  reducedMotion?: boolean;
}

/** The transparent 1920 x 1080 character layer for the podium screen, appended to `parent`. */
export function createPodiumStage(parent: HTMLElement, opts: PodiumStageOptions = {}): PodiumStage {
  let resolve!: () => void;
  const ready = new Promise<void>((r) => (resolve = r));
  const scene = new PodiumScene(opts.reducedMotion === true, resolve);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: CANVAS_W,
    height: CANVAS_H,
    transparent: true,
    scale: { mode: Phaser.Scale.NONE },
    banner: false,
    scene: [scene],
  });
  const canvas = game.canvas;
  canvas.dataset.role = 'podium-canvas';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  // Chars asked for before the atlases loaded are kept by the scene and built on `create`.
  return {
    set: (chars) => scene.setChars(chars),
    celebrate: (on) => {
      void ready.then(() => scene.setCelebrate(on));
    },
    probe: () => scene.probe(),
    ready,
    destroy: () => game.destroy(true),
  };
}
