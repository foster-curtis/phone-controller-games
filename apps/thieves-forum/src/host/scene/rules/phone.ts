// The phone-controls panel on a How to play card (SPEC §6.19, §6.17): a landscape phone drawn in the
// controller's real layout (floating joystick on the left; on the right the round main button with its
// hold bar above it and the Toss / Tip / Catch! row below; the stall view's grab tiles; the merchant's
// dialog sheet). The widget the card is about pulses in the accent color; a held widget looks
// pressed, with a fingertip dot. Colors and fonts come from `shared/theme.ts` only (it mirrors
// brand.css), shapes from the controller's CSS (`controller.css`: `.btn`, `.main`, `.hold-bar`).
// Everything redraws from a `ControlsState` and the loop time, so the panel scrubs with the scene.
import type * as Phaser from 'phaser';
import { theme } from '../../../shared/theme';
import {
  addPiece,
  destroyPiece,
  placePiece,
  type ArtLibrary,
  type ArtPiece,
} from '../../render/atlas';
import { itemFrame } from '../../render/stall';
import { WATCH_BANNER, type ControlsState, type PhoneDef } from './types';

/** Local phone size, px (before `scale`). */
export const PHONE_W = 400;
export const PHONE_H = 220;

const STICK = { x: 105, y: 112, r: 50, knob: 22 };
const COIN = { x: 305, y: 84, r: 38 };
const BAR = { x: 262, y: 26, w: 86, h: 10 };
const PILLS = [
  { key: 'toss' as const, label: 'TOSS\nCOIN', x: 215, w: 56 },
  { key: 'tip' as const, label: 'TIP\nGUARD', x: 274, w: 56 },
  { key: 'catch' as const, label: 'CATCH!', x: 333, w: 56 },
];
const PILL_Y = 136;
const PILL_H = 38;
const TILES = [218, 276, 334];
const TILE = { y: 44, w: 52, h: 62 };
const DIALOG = { x: 205, y: 22, w: 183, h: 176 };
const BUTTONS = [
  { key: 'browse', label: 'Just browsing', y: 54 },
  { key: 'buy', label: 'Buy…', y: 98 },
  { key: 'ask' as const, label: 'Ask about…', y: 142 },
];

/** The controller's unavailable style: `.btn:disabled` opacity. */
const GREYED = 0.45;

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export class PhonePanel {
  readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly texts = new Map<string, Phaser.GameObjects.Text>();
  private readonly used = new Set<string>();
  private tiles: ArtPiece[] = [];

  constructor(
    scene: Phaser.Scene,
    lib: ArtLibrary,
    private readonly def: PhoneDef,
    x: number,
    y: number,
    scale: number,
  ) {
    this.root = scene.add.container(x, y).setScale(scale).setDepth(40);
    this.g = scene.add.graphics();
    this.root.add(this.g);
    def.items?.forEach((id, i) => {
      const p = lib.piece(itemFrame(lib, id));
      placePiece(p, TILES[i]! + TILE.w / 2, TILE.y + 26, 1.35);
      addPiece(p, this.root);
      this.tiles.push(p);
    });
  }

  draw(t: number): void {
    const s = this.def.state(t);
    const g = this.g;
    g.clear();
    this.used.clear();
    const pulse = 0.55 + 0.45 * Math.sin(t / 140);

    // Body and screen.
    g.fillStyle(theme.color.surfaceStrong.num, 1).fillRoundedRect(0, 0, PHONE_W, PHONE_H, 24);
    g.lineStyle(3, theme.color.borderControl.num, 1).strokeRoundedRect(0, 0, PHONE_W, PHONE_H, 24);
    g.fillStyle(theme.color.background.num, 1).fillRoundedRect(
      10,
      10,
      PHONE_W - 20,
      PHONE_H - 20,
      16,
    );

    this.stick(s, pulse);
    if (s.mode === 'play') this.play(s, pulse);
    else if (s.mode === 'stall') this.stall(s, pulse);
    else this.dialog(s, pulse);

    for (const [k, txt] of this.texts) txt.setVisible(this.used.has(k));
    // Tiles' items show only in the stall view.
    const alpha = s.watched ? GREYED : 1;
    for (const p of this.tiles)
      for (const l of p.layers) l.img.setVisible(s.mode === 'stall').setAlpha(alpha);
  }

  destroy(): void {
    for (const p of this.tiles) destroyPiece(p);
    this.tiles = [];
    this.root.destroy();
  }

  // ---- parts ----------------------------------------------------------------------------------

  private stick(s: ControlsState, pulse: number): void {
    const g = this.g;
    const dim = s.mode === 'dialog' ? 0.35 : 1;
    g.lineStyle(2, theme.color.borderControl.num, 0.9 * dim);
    g.fillStyle(theme.color.surface.num, 0.55 * dim).fillCircle(STICK.x, STICK.y, STICK.r);
    g.strokeCircle(STICK.x, STICK.y, STICK.r);
    const k = s.stick ?? { x: 0, y: 0 };
    const kx = STICK.x + k.x * 26;
    const ky = STICK.y + k.y * 26;
    g.fillStyle(theme.color.muted.num, (s.stick ? 1 : 0.55) * dim).fillCircle(kx, ky, STICK.knob);
    if (s.highlight === 'stick') this.glow(STICK.x, STICK.y, STICK.r + 6, pulse);
    if (s.press === 'stick') this.finger(kx, ky);
  }

  private play(s: ControlsState, pulse: number): void {
    const g = this.g;
    // Hold bar above the coin.
    g.fillStyle(theme.color.surfaceStrong.num, 1).fillRoundedRect(BAR.x, BAR.y, BAR.w, BAR.h, 5);
    g.lineStyle(1, theme.color.borderControl.num, 1).strokeRoundedRect(
      BAR.x,
      BAR.y,
      BAR.w,
      BAR.h,
      5,
    );
    if (s.hold > 0)
      g.fillStyle(theme.color.gold.num, 1).fillRoundedRect(
        BAR.x + 1,
        BAR.y + 1,
        (BAR.w - 2) * s.hold,
        BAR.h - 2,
        4,
      );
    // The context main button: gold with a stamped edge; blank and dimmed when nothing applies.
    const on = s.main !== '';
    const dim = s.watched ? GREYED : 1;
    const pressed = s.press === 'main';
    const r = COIN.r - (pressed ? 2 : 0);
    g.fillStyle(theme.color.gold.num, on ? dim : 0.28).fillCircle(COIN.x, COIN.y, r);
    g.lineStyle(2, theme.color.bronze.num, on ? dim : 0.4).strokeCircle(COIN.x, COIN.y, r - 5);
    if (pressed) g.lineStyle(3, theme.color.select.num, 1).strokeCircle(COIN.x, COIN.y, r + 2);
    if (on)
      this.text(
        'main',
        s.main,
        COIN.x,
        COIN.y - 6,
        10,
        theme.color.goldOn.num,
        'display',
      ).setOrigin(0.5);
    if (s.highlight === 'main') this.glow(COIN.x, COIN.y, COIN.r + 7, pulse);
    if (pressed) this.finger(COIN.x, COIN.y + 24);
    // Secondary row.
    for (const p of PILLS) {
      const danger = p.key === 'catch';
      const edge = danger ? theme.color.danger.num : theme.color.bronze.num;
      const down = s.press === p.key;
      g.fillStyle(theme.color.surface.num, 1).fillRoundedRect(p.x, PILL_Y, p.w, PILL_H, 12);
      g.lineStyle(2, edge, 1).strokeRoundedRect(p.x, PILL_Y, p.w, PILL_H, 12);
      if (down)
        g.lineStyle(2, theme.color.select.num, 1).strokeRoundedRect(
          p.x - 2,
          PILL_Y - 2,
          p.w + 4,
          PILL_H + 4,
          14,
        );
      this.text(
        p.key,
        p.label,
        p.x + p.w / 2,
        PILL_Y + PILL_H / 2,
        10,
        danger ? theme.color.danger.num : theme.color.travertine.num,
        'display',
      )
        .setOrigin(0.5)
        .setAlign('center');
      if (s.highlight === p.key)
        this.glow(p.x + p.w / 2, PILL_Y + PILL_H / 2, 0, pulse, p.w + 10, PILL_H + 10, 15);
      if (down) this.finger(p.x + p.w / 2, PILL_Y + PILL_H - 6);
    }
    // Above the main button, over the (empty) hold bar, as on the phone.
    if (s.watched) this.banner(WATCH_BANNER.play, COIN.x, COIN.y - COIN.r - 12);
  }

  private stall(s: ControlsState, pulse: number): void {
    const g = this.g;
    const dim = s.watched ? GREYED : 1;
    // The banner takes the header's line, as on the phone's stall header.
    if (s.watched) this.banner(WATCH_BANNER.stall, 303, 27);
    else
      this.text(
        'cap',
        'Counter · hold to grab',
        303,
        28,
        11,
        theme.color.travertine.num,
        'sans',
      ).setOrigin(0.5);
    TILES.forEach((x, i) => {
      const grab = i === 0;
      const down = grab && s.press === 'grab';
      g.fillStyle(theme.color.surface.num, dim).fillRoundedRect(x, TILE.y, TILE.w, TILE.h, 8);
      g.lineStyle(
        2,
        i === 2 ? theme.color.bronze.num : theme.color.borderControl.num,
        dim,
      ).strokeRoundedRect(x, TILE.y, TILE.w, TILE.h, 8);
      if (down)
        g.lineStyle(2, theme.color.select.num, 1).strokeRoundedRect(
          x - 2,
          TILE.y - 2,
          TILE.w + 4,
          TILE.h + 4,
          10,
        );
      if (grab) {
        // The tile's hold bar.
        g.fillStyle(theme.color.surfaceStrong.num, dim).fillRoundedRect(
          x + 4,
          TILE.y + TILE.h - 12,
          TILE.w - 8,
          7,
          3,
        );
        if (s.hold > 0)
          g.fillStyle(theme.color.gold.num, 1).fillRoundedRect(
            x + 4,
            TILE.y + TILE.h - 12,
            (TILE.w - 8) * s.hold,
            7,
            3,
          );
        if (s.highlight === 'grab')
          this.glow(x + TILE.w / 2, TILE.y + TILE.h / 2, 0, pulse, TILE.w + 10, TILE.h + 10, 12);
        if (down) this.finger(x + TILE.w / 2, TILE.y + 46);
      }
    });
    this.text(
      'grab',
      'GRAB',
      TILES[0]! + TILE.w / 2,
      TILE.y + TILE.h + 16,
      13,
      theme.color.gold.num,
      'display',
    )
      .setOrigin(0.5)
      .setAlpha(dim);
    // Back shelf, dimmed: out of reach.
    this.text(
      'shelf',
      'Back shelf · out of reach',
      303,
      150,
      10,
      theme.color.muted.num,
      'sans',
    ).setOrigin(0.5);
    TILES.forEach((x) => {
      g.fillStyle(theme.color.surface.num, 0.4).fillRoundedRect(x, 162, TILE.w, 30, 8);
      g.lineStyle(1, theme.color.border.num, 1).strokeRoundedRect(x, 162, TILE.w, 30, 8);
    });
  }

  private dialog(s: ControlsState, pulse: number): void {
    const g = this.g;
    g.fillStyle(theme.translucent.scrim.num, theme.translucent.scrim.alpha).fillRoundedRect(
      205 - 6,
      14,
      DIALOG.w + 10,
      188,
      12,
    );
    g.fillStyle(theme.color.surfaceStrong.num, 1).fillRoundedRect(
      DIALOG.x,
      DIALOG.y,
      DIALOG.w,
      DIALOG.h,
      12,
    );
    g.lineStyle(2, theme.color.borderControl.num, 1).strokeRoundedRect(
      DIALOG.x,
      DIALOG.y,
      DIALOG.w,
      DIALOG.h,
      12,
    );
    this.text(
      'title',
      "WHAT'LL IT BE?",
      DIALOG.x + DIALOG.w / 2,
      40,
      12,
      theme.color.gold.num,
      'display',
    ).setOrigin(0.5);
    for (const b of BUTTONS) {
      const ask = b.key === 'ask';
      const down = ask && s.press === 'ask';
      g.fillStyle(theme.color.surface.num, 1).fillRoundedRect(
        DIALOG.x + 14,
        b.y,
        DIALOG.w - 28,
        34,
        17,
      );
      g.lineStyle(
        2,
        ask ? theme.color.bronze.num : theme.color.borderControl.num,
        1,
      ).strokeRoundedRect(DIALOG.x + 14, b.y, DIALOG.w - 28, 34, 17);
      if (down)
        g.lineStyle(2, theme.color.select.num, 1).strokeRoundedRect(
          DIALOG.x + 12,
          b.y - 2,
          DIALOG.w - 24,
          38,
          19,
        );
      this.text(
        `b-${b.key}`,
        b.label,
        DIALOG.x + DIALOG.w / 2,
        b.y + 17,
        11,
        theme.color.travertine.num,
        'display',
      ).setOrigin(0.5);
      if (ask && s.highlight === 'ask')
        this.glow(DIALOG.x + DIALOG.w / 2, b.y + 17, 0, pulse, DIALOG.w - 18, 42, 21);
      if (down) this.finger(DIALOG.x + DIALOG.w / 2 + 50, b.y + 26);
    }
  }

  // ---- drawing helpers --------------------------------------------------------------------------

  /** The "watching" pill, centered on (`cx`, `cy`). */
  private banner(copy: string, cx: number, cy: number): void {
    const t = this.text('watch', copy, cx, cy, 11, theme.color.foreground.num, 'sans');
    t.setOrigin(0.5);
    const w = t.width + 16;
    const h = 20;
    this.g.fillStyle(theme.color.surfaceStrong.num, 1);
    this.g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, h / 2);
    this.g.lineStyle(1, theme.color.borderControl.num, 1);
    this.g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  }

  /** The pulsing accent outline around the widget the card is about. */
  private glow(cx: number, cy: number, r: number, pulse: number, w = 0, h = 0, radius = 0): void {
    const g = this.g;
    g.lineStyle(4, theme.color.accent.num, 0.45 + 0.55 * pulse);
    if (r > 0) g.strokeCircle(cx, cy, r);
    else g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, radius);
  }

  /** A fingertip on a held widget. */
  private finger(x: number, y: number): void {
    this.g.fillStyle(theme.color.brandPaper.num, 0.28).fillCircle(x, y, 13);
    this.g.lineStyle(2, theme.color.brandPaper.num, 0.7).strokeCircle(x, y, 13);
  }

  private text(
    key: string,
    str: string,
    x: number,
    y: number,
    size: number,
    color: number,
    face: 'display' | 'sans',
  ): Phaser.GameObjects.Text {
    let t = this.texts.get(key);
    if (!t) {
      t = this.root.scene.add.text(0, 0, '', {});
      t.setResolution(2);
      this.root.add(t);
      this.texts.set(key, t);
    }
    const weight = face === 'display' ? 900 : 400;
    t.setStyle({
      fontFamily: face === 'display' ? theme.font.display : theme.font.sans,
      fontSize: `${size}px`,
      fontStyle: weight === 900 ? 'bold' : 'normal',
      color: css(color),
    });
    t.setText(str).setPosition(x, y);
    this.used.add(key);
    return t;
  }
}
