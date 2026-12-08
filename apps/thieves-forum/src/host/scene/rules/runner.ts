// Plays a How to play scene script (SPEC §6.19) in its own small Phaser game inside the card's slot,
// with the real TF1 renderer: rigs with outfits and clips, stalls with merchants and items, the
// effect spawner (glance swoosh, "THIEF!", "?", "!", catch starburst, glint), guard cones, and the
// phone-controls panel. The script is pure; this file only applies it: each frame it advances the
// loop clock, sets every actor's position, alpha, view and clip from the script, fires effect cues
// that fall inside the frame, and redraws the cones, coins, labels and panel. Reduced motion (or the
// debug `seek`) replays the script up to one time in small steps and stops: a still key frame, the
// same picture the loop shows at that moment. The game is destroyed with the card (no leaks).
import * as Phaser from 'phaser';
import { theme } from '../../../shared/theme';
import { ATLASES } from '../../render/assets';
import {
  addPiece,
  pickAtlasScale,
  placePiece,
  preloadAtlases,
  type ArtPiece,
} from '../../render/atlas';
import { GROUND_FACTOR } from '../../render/camera';
import type { RigSprite } from '../../render/rig';
import { itemFrame, type StallSprite } from '../../render/stall';
import { RenderWorld } from '../../render/world';
import { rayRect } from '../cone';
import { PhonePanel, PHONE_H, PHONE_W } from './phone';
import { clamp01 } from './timeline';
import {
  BOX_H,
  BOX_W,
  highlightsOf,
  stepAt,
  type ActorDef,
  type Anchor,
  type LabelDef,
  type LabelTone,
  type Pt,
  type RulesScript,
} from './types';

/** Simulation step used when replaying to a still, ms. */
const SEEK_STEP = 20;
/** The longest frame the loop will advance in one go (a stalled tab must not jump the clip). */
const MAX_DT = 50;
const CHEST_PX = 56;
/** Phone panel placement: lower right of the box. */
const PHONE_SCALE = 0.9 * (BOX_W / 960);
const PHONE_X = BOX_W - PHONE_W * PHONE_SCALE - 8;
const PHONE_Y = BOX_H - PHONE_H * PHONE_SCALE - 8;
const CONE_ALPHA = 0.16;
const CONE_ALERT_ALPHA = 0.26;

export interface RulesSceneHandle {
  destroy(): void;
}

export interface MountOptions {
  reducedMotion: boolean;
}

/** `?rulesT=<ms>` freezes every scene at that loop time (screenshots), else null. */
export function freezeFromSearch(search: string): number | null {
  const raw = new URLSearchParams(search).get('rulesT');
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

interface ActorRun {
  def: ActorDef;
  rig: RigSprite;
  step: number;
  stall: StallSprite | null;
}

const TONE: Record<LabelTone, number> = {
  gold: theme.color.gold.num,
  travertine: theme.color.travertine.num,
  danger: theme.color.danger.num,
  muted: theme.color.muted.num,
};

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

class RulesScene extends Phaser.Scene {
  private world!: RenderWorld;
  private readonly atlasScale = pickAtlasScale();
  private actors: ActorRun[] = [];
  private stallRuns = new Map<string, { sprite: StallSprite; counter: string }>();
  private fxIdx = 0;
  private fx: RulesScript['fx'][number][] = [];
  private fxg!: Phaser.GameObjects.Graphics;
  private labelBg!: Phaser.GameObjects.Graphics;
  private labels: { def: LabelDef; text: Phaser.GameObjects.Text }[] = [];
  private props: { def: RulesScript['props'][number]; piece: ArtPiece }[] = [];
  private coins: { flying: ArtPiece; flat: ArtPiece }[] = [];
  private phone: PhonePanel | null = null;
  private t = 0;
  private running = false;
  private ready = false;

  constructor(
    private readonly script: RulesScript,
    private readonly opts: { still: number | null },
    private readonly onTime: (t: number) => void,
  ) {
    super('rules-scene');
  }

  preload() {
    preloadAtlases(this, ATLASES, this.atlasScale);
  }

  create() {
    const s = this.script;
    this.cameras.main.setBackgroundColor(theme.color.surface.hex);
    this.world = new RenderWorld(this, this.atlasScale);
    this.paveFloor();
    this.fxg = this.add.graphics();
    this.world.layers.ground.add(this.fxg);
    this.labelBg = this.add.graphics().setDepth(29);

    for (const d of s.decor) this.drawDecor(d);
    for (const st of s.stalls) {
      const sprite = this.world.stall(st.shop, st.unit);
      sprite.setPosition(st.x, st.y);
      this.stallRuns.set(st.id, { sprite, counter: '' });
    }
    for (const def of s.actors) {
      const stallRun = def.stall ? this.stallRuns.get(def.stall.id) : undefined;
      const rig = this.world.rig(
        def.rig,
        {
          ...(def.outfit ? { outfit: def.outfit } : {}),
          ...(def.tints ? { tints: def.tints } : {}),
          ...(def.scale ? { scale: def.scale } : {}),
          clip: 'idle',
        },
        stallRun?.sprite.merchantParent,
      );
      if (stallRun) stallRun.sprite.setMerchant(rig);
      this.actors.push({ def, rig, step: -1, stall: stallRun?.sprite ?? null });
    }
    this.fx = [
      ...s.fx,
      ...s.coins.map((c) => ({ t: c.t + c.ms, kind: 'glint' as const, at: c.to })),
    ].sort((a, b) => a.t - b.t);
    for (const p of s.props) {
      const piece = this.world.lib.piece(
        p.frame === 'coin' ? 'coin' : itemFrame(this.world.lib, p.frame),
      );
      addPiece(piece, this.world.layers.overlay);
      this.props.push({ def: p, piece });
    }
    for (const _ of s.coins) {
      const flying = this.world.lib.piece('coin');
      const flat = this.world.lib.piece('coin-flat');
      addPiece(flying, this.world.layers.overlay);
      addPiece(flat, this.world.layers.ground);
      this.coins.push({ flying, flat });
    }
    for (const def of s.labels) {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: theme.font.display,
          fontStyle: 'bold',
          fontSize: `${def.size}px`,
          color: css(TONE[def.tone]),
        })
        .setOrigin(0.5)
        .setDepth(30)
        .setResolution(2);
      this.labels.push({ def, text });
    }
    if (s.phone)
      this.phone = new PhonePanel(this, this.world.lib, s.phone, PHONE_X, PHONE_Y, PHONE_SCALE);

    this.fit();
    this.scale.on('resize', this.fit, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.fit, this));

    this.ready = true;
    if (this.opts.still !== null) this.seek(this.opts.still);
    else {
      this.apply(0);
      this.running = true;
    }
  }

  override update(_time: number, delta: number) {
    if (!this.running) return;
    this.advance(Math.min(delta, MAX_DT));
  }

  /** Fits the world box into the canvas (the slot is 16:9, so it fills it). */
  private fit() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    cam.setZoom(Math.min(width / BOX_W, height / BOX_H));
    cam.centerOn(BOX_W / 2, BOX_H / 2);
  }

  /** Replays the script from the start up to `ms`, then holds: the still key frame. */
  seek(ms: number) {
    // Before the atlases load there is nothing to draw: `create` seeks once it is built.
    if (!this.ready) {
      this.opts.still = ms;
      return;
    }
    this.running = false;
    this.rewind();
    const end = Math.min(Math.max(ms, 0), this.script.loopMs - 1);
    for (let t = 0; t < end; t += SEEK_STEP) this.advance(Math.min(SEEK_STEP, end - t));
    this.apply(end);
  }

  private rewind() {
    this.t = 0;
    this.fxIdx = 0;
    for (const a of this.actors) a.step = -1;
    this.apply(0);
  }

  private advance(dt: number) {
    const prev = this.t;
    this.t += dt;
    if (this.t >= this.script.loopMs) {
      this.t -= this.script.loopMs;
      this.fxIdx = 0;
      for (const a of this.actors) a.step = -1;
      this.apply(this.t);
      this.world.update(dt);
      this.onTime(this.t);
      return;
    }
    this.apply(this.t, prev);
    this.world.update(dt);
    this.onTime(this.t);
  }

  // ---- applying the script at time t ------------------------------------------------------------

  private apply(t: number, prev = -1) {
    const s = this.script;
    for (const a of this.actors) this.applyActor(a, t);
    for (const [id, run] of this.stallRuns) {
      const def = s.stalls.find((x) => x.id === id)!;
      const items = def.counterAt ? def.counterAt(t) : def.counter;
      const key = items.join('|');
      if (key !== run.counter) {
        run.counter = key;
        run.sprite.setItems(items, def.shelf);
      }
    }
    // Effect cues inside (prev, t]; at a rewind (prev -1) the cues at t = 0 count.
    while (this.fxIdx < this.fx.length && this.fx[this.fxIdx]!.t <= t) {
      const cue = this.fx[this.fxIdx++]!;
      if (cue.t > prev || prev < 0) this.spawn(cue);
    }
    this.fxg.clear();
    this.drawCones(t);
    this.drawRings(t);
    this.drawCoins(t);
    this.drawProps(t);
    this.drawLabels(t);
    this.phone?.draw(t);
  }

  private applyActor(a: ActorRun, t: number) {
    const d = a.def;
    const alpha = d.alpha ? clamp01(d.alpha(t)) : 1;
    a.rig.setVisible(alpha > 0.01);
    a.rig.setAlpha(alpha);
    const i = stepAt(d.steps, t);
    if (i !== a.step) {
      a.step = i;
      const st = d.steps[i]!;
      if (st.view) a.rig.setView(st.view, st.mirror ?? false);
      if (st.hold !== undefined) a.rig.holdItem(st.hold);
      if (st.clip)
        a.rig.play(st.clip, { restart: true, fadeMs: 0, ...(st.speed ? { speed: st.speed } : {}) });
    }
    if (d.stall && a.stall) a.stall.setMerchantDepth(d.stall.depth(t));
    else {
      const p = d.pos(t);
      a.rig.setPosition(p.x, p.y);
    }
  }

  private spawn(cue: RulesScript['fx'][number]) {
    const at = this.anchor(cue.at, cue.t, true);
    this.world.fx.spawn(cue.kind, at, cue.opts);
  }

  /** An anchor's screen point at time `t` (attach points use the live rig when asked). */
  private anchor(a: Anchor, t: number, live = false): Pt {
    if ('x' in a) return a;
    const run = this.actors.find((r) => r.def.id === a.actor);
    if (!run) return { x: 0, y: 0 };
    const dx = a.dx ?? 0;
    const dy = a.dy ?? 0;
    if (live && a.attach) {
      const p = run.rig.attach(a.attach);
      if (p) {
        const off = run.stall ? { x: run.stall.root.x, y: run.stall.root.y } : { x: 0, y: 0 };
        return { x: p.x + off.x + dx, y: p.y + off.y + dy };
      }
    }
    const p = run.def.pos(t);
    return { x: p.x + dx, y: p.y - (run.def.scale ?? 1) * CHEST_PX + dy };
  }

  // ---- drawing ----------------------------------------------------------------------------------

  private paveFloor() {
    const g = this.add.graphics();
    this.world.layers.ground.add(g);
    g.fillStyle(theme.color.forumGround.num, 1).fillRect(0, 0, BOX_W, BOX_H);
    g.lineStyle(1, theme.color.paverLine.num, 0.55);
    for (let x = 0; x <= BOX_W; x += 48) g.lineBetween(x, 0, x, BOX_H);
    for (let y = 0; y <= BOX_H; y += 29) g.lineBetween(0, y, BOX_W, y);
  }

  private drawDecor(d: RulesScript['decor'][number]) {
    const g = this.add.graphics();
    this.world.layers.ground.add(g);
    g.fillStyle(theme.color.travertine.num, 1).fillCircle(d.x, d.y + d.r * 0.4, d.r);
    g.lineStyle(4, theme.color.gold.num, 1).strokeCircle(d.x, d.y + d.r * 0.4, d.r);
  }

  private drawCones(t: number) {
    const g = this.fxg;
    for (const c of this.script.cones) {
      if (c.visible && !c.visible(t)) continue;
      const run = this.actors.find((r) => r.def.id === c.actor);
      if (!run) continue;
      const at = run.def.pos(t);
      const o = { x: at.x, y: at.y / GROUND_FACTOR };
      const dir = c.dir(t);
      const alert = c.alert(t);
      const rays = 24;
      const pts: Pt[] = [{ x: at.x, y: at.y }];
      for (let i = 0; i <= rays; i++) {
        const a = dir - c.half + (2 * c.half * i) / rays;
        const d = { x: Math.cos(a), y: Math.sin(a) };
        let reach = c.range;
        for (const b of c.blockers)
          reach = Math.min(
            reach,
            rayRect(o, d, {
              x: b.x,
              y: (b.y + b.h * 0.5) / GROUND_FACTOR,
              w: b.w,
              h: (b.h * 0.5) / GROUND_FACTOR,
            }),
          );
        pts.push({ x: o.x + d.x * reach, y: (o.y + d.y * reach) * GROUND_FACTOR });
      }
      g.fillStyle(
        alert ? theme.color.coneAlert.num : theme.color.coneIdle.num,
        alert ? CONE_ALERT_ALPHA : CONE_ALPHA,
      );
      g.beginPath();
      pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.closePath();
      g.fillPath();
    }
  }

  private drawRings(t: number) {
    const g = this.fxg;
    for (const a of this.actors) {
      const r = a.def.ring;
      if (!r || t < r.from || t >= r.to) continue;
      const k = Math.min(1, (t - r.from) / 150, (r.to - t) / 250);
      const p = a.def.pos(t);
      const pulse = 1 + 0.06 * Math.sin(t / 120);
      g.fillStyle(theme.color.gold.num, 0.22 * k).fillEllipse(p.x, p.y, 78 * pulse, 30 * pulse);
      g.lineStyle(4, theme.color.gold.num, k).strokeEllipse(p.x, p.y, 78 * pulse, 30 * pulse);
    }
  }

  private drawCoins(t: number) {
    this.script.coins.forEach((c, i) => {
      const { flying, flat } = this.coins[i]!;
      const from = this.anchor(c.from, c.t);
      const to = this.anchor(c.to, c.t + c.ms);
      const u = (t - c.t) / c.ms;
      const air = u >= 0 && u < 1;
      const rest = t >= c.t + c.ms && t < c.t + c.ms + (c.restMs ?? 0);
      for (const l of flying.layers) l.img.setVisible(air);
      for (const l of flat.layers) l.img.setVisible(rest);
      if (air)
        placePiece(
          flying,
          from.x + (to.x - from.x) * u,
          from.y + (to.y - from.y) * u - Math.sin(u * Math.PI) * 70,
          1.8,
          0,
          1,
          Math.cos(u * 22),
        );
      if (rest) placePiece(flat, to.x, to.y + CHEST_PX - 6, 1.8);
    });
  }

  private drawProps(t: number) {
    for (const { def, piece } of this.props) {
      const p = def.pos(t);
      for (const l of piece.layers) l.img.setVisible(p !== null);
      if (p) placePiece(piece, p.x, p.y, def.frame === 'coin' ? 1.8 : def.size / 32);
    }
  }

  private drawLabels(t: number) {
    const bg = this.labelBg;
    bg.clear();
    for (const { def, text } of this.labels) {
      const on = t >= def.from && t < def.to;
      text.setVisible(on);
      if (!on) continue;
      const k = clamp01(Math.min((t - def.from) / 160, (def.to - t) / 160));
      const at = typeof def.at === 'function' ? def.at(t) : def.at;
      text
        .setText(typeof def.text === 'function' ? def.text(t) : def.text)
        .setPosition(at.x, at.y)
        .setAlpha(k);
      // Every label sits on a rounded backing so it reads on the paving.
      const w = text.width + 22;
      const h = text.height + 8;
      bg.fillStyle(theme.color.surfaceStrong.num, 0.92 * k).fillRoundedRect(
        at.x - w / 2,
        at.y - h / 2,
        w,
        h,
        h / 2,
      );
      bg.lineStyle(2, TONE[def.tone], k).strokeRoundedRect(at.x - w / 2, at.y - h / 2, w, h, h / 2);
    }
  }
}

/** The slot's layout size, px (transforms on ancestors do not change it). */
function slotSize(slot: HTMLElement): { w: number; h: number } {
  return { w: slot.clientWidth || 960, h: slot.clientHeight || 540 };
}

/** How much ancestors' CSS transforms (the TV frame's scale) enlarge the slot on screen. */
function slotScale(slot: HTMLElement): number {
  const w = slot.clientWidth;
  return w > 0 ? slot.getBoundingClientRect().width / w : 1;
}

/**
 * Starts `script` in a Phaser game that fills `slot`, until the handle is destroyed. Reduced motion
 * (or `?rulesT=`) draws one still frame and starts no loop. In dev or with `?debug=1`,
 * `window.__pcgRules` reads the clock and seeks (e2e screenshots).
 */
export function mountRulesScene(
  script: RulesScript,
  slot: HTMLElement,
  opts: MountOptions,
): RulesSceneHandle {
  const freeze = freezeFromSearch(globalThis.location?.search ?? '');
  const still = freeze ?? (opts.reducedMotion ? script.stillMs : null);
  slot.dataset.rulesScene = script.id;
  slot.dataset.rulesMode = still === null ? 'loop' : 'still';
  // The controls the phone panel highlights (empty: no panel), for e2e and assistive tech.
  slot.dataset.rulesControls = script.phone
    ? [...highlightsOf(script.phone, script.loopMs)].join(' ')
    : '';
  const prevStyle = { position: slot.style.position, background: slot.style.background };
  slot.style.background = theme.color.surface.hex;

  let scene: RulesScene | null = null;
  let canvas: HTMLCanvasElement | null = null;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: slot,
    backgroundColor: theme.color.surface.hex,
    // Not RESIZE: Phaser measures its parent with getBoundingClientRect, which the TV frame's CSS
    // scale shrinks, so the canvas came out smaller than the slot at any window but 1920 x 1080
    // (TF15-fix-2). The canvas is sized from the slot's layout box and `sizeToSlot` below.
    scale: { mode: Phaser.Scale.NONE, width: slotSize(slot).w, height: slotSize(slot).h },
    banner: false,
    audio: { noAudio: true },
    scene: [
      (scene = new RulesScene(script, { still }, (t) => {
        canvas ??= game.canvas;
        canvas.dataset.t = String(Math.round(t));
      })),
    ],
  });
  // The canvas fills the slot in CSS (100%), and its pixel size is the slot's layout size times the
  // frame's scale and the device pixel ratio, so it stays sharp when the TV is scaled up or on a
  // high-DPR display. Layout size ignores transforms, so it is right inside the scaled frame.
  let destroyed = false;
  const sizeToSlot = () => {
    if (destroyed || !game.canvas) return;
    const { w, h } = slotSize(slot);
    const k = Math.min(slotScale(slot) * (window.devicePixelRatio || 1), 3);
    const pw = Math.max(2, Math.round(w * k));
    const ph = Math.max(2, Math.round(h * k));
    if (game.scale.width !== pw || game.scale.height !== ph) game.scale.resize(pw, ph);
    game.canvas.style.width = '100%';
    game.canvas.style.height = '100%';
    game.canvas.style.display = 'block';
  };
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sizeToSlot);
  ro?.observe(slot);
  window.addEventListener('resize', sizeToSlot);
  game.events.once('ready', () => {
    sizeToSlot();
    game.canvas.dataset.rulesScene = script.id;
    game.canvas.setAttribute('aria-hidden', 'true');
  });
  const debug =
    import.meta.env.DEV ||
    new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1';
  const probe = { id: script.id, stillMs: script.stillMs, seek: (ms: number) => scene?.seek(ms) };
  if (debug) (window as unknown as { __pcgRules?: typeof probe }).__pcgRules = probe;

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ro?.disconnect();
      window.removeEventListener('resize', sizeToSlot);
      const w = window as unknown as { __pcgRules?: typeof probe };
      if (w.__pcgRules === probe) delete w.__pcgRules;
      scene = null;
      game.destroy(true);
      delete slot.dataset.rulesScene;
      delete slot.dataset.rulesMode;
      delete slot.dataset.rulesControls;
      slot.style.position = prevStyle.position;
      slot.style.background = prevStyle.background;
    },
  };
}
