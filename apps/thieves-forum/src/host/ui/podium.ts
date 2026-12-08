// Podium screen (SPEC §6.15): forum backdrop, travertine blocks marked II, I, III (art/forum/ui/podium.svg),
// 4th place and below in a row with totals shown at once, 3rd then 2nd then 1st revealed by `step`
// (empty blocks show a dim "?"), the "[NAME] WINS!" banner on 1st, ties sharing the block and banner,
// and the feedback QR (PLATFORM decision #11). Totals appear here for the first time.
// TF18 (C2): every placed player is their citizen character in their last-round outfit, standing on
// their block (a tie: side by side on the shared block), 1st with the crown, the 4th+ row small; the
// characters are drawn by the podium stage (scene/podium.ts), loaded lazily so jsdom tests and the
// phone bundle never pull in Phaser. Each character slot also carries the outfit as `data-*`. The
// blocks, the banner and the crown rise with CSS (tv.css), cut when the viewer prefers reduced motion.
import podiumUrl from '../../../art/forum/ui/podium.svg?url';
import type { Outfit } from '../../content/types';
import type { PodiumCharacter, PodiumProbeEntry, PodiumStage } from '../scene/podium';
import { h, qrSvg } from './dom';
import { reducedMotion } from './motion';
import type { TvPodiumRow } from './types';

/** Steps: 0 = only the 4th+ row, 1 = 3rd, 2 = 2nd, 3 = 1st and the banner. */
export const PODIUM_STEPS = 3;

/** Podium blocks in view order (left to right) with their place: II, I, III. */
const BLOCKS = [
  { place: 2, label: 'II', revealAt: 2 },
  { place: 1, label: 'I', revealAt: 3 },
  { place: 3, label: 'III', revealAt: 1 },
] as const;

/** Character scale on the blocks and in the 4th+ row (108 px characters, SPEC §12.2). */
const BLOCK_SCALE = 1.5;
const ROW_SCALE = 0.7;
const CHAR_PX = 108;
const CROWN_ROOM_PX = 44;

/** Banner text: ties share it ("A & B WIN!"). */
export function winnersBanner(rows: readonly TvPodiumRow[]): string {
  const names = rows.filter((r) => r.place === 1).map((r) => r.name);
  if (names.length === 0) return '';
  return `${names.join(' & ')} ${names.length === 1 ? 'WINS!' : 'WIN!'}`;
}

export interface Podium {
  readonly el: HTMLElement;
  update(rows: readonly TvPodiumRow[], feedbackUrl: string, step: number): void;
  /** What the character stage drew (e2e / debug), or [] before it loaded. */
  probe(): PodiumProbeEntry[];
  destroy(): void;
}

function totalStrip(total: number, gold: boolean): HTMLElement {
  const s = h('div', `podium-total coin-edge${gold ? ' is-gold' : ''}`);
  s.dataset.role = 'total';
  s.append(h('span', 'money', String(Math.round(total))));
  return s;
}

/** The empty spot a character stands in: the stage draws on it (`footOf`) and the outfit rides on it. */
function charSpot(row: TvPodiumRow, scale: number): HTMLElement {
  const c = h('div', 'podium-char');
  c.dataset.role = 'podium-char';
  c.dataset.key = row.name;
  c.dataset.place = String(row.place);
  c.dataset.scale = String(scale);
  if (row.place === 1) c.dataset.crown = '';
  const o: Outfit | undefined = row.outfit;
  if (o) {
    c.dataset.tunic = o.tunic;
    c.dataset.mantle = o.mantle;
    c.dataset.hair = String(o.hair);
    c.dataset.skin = String(o.skin);
  }
  c.style.width = `${Math.round(CHAR_PX * scale * 0.9)}px`;
  // 1st (and every tied 1st) leaves room above the head for the crown.
  c.style.height = `${Math.round(CHAR_PX * scale) + (row.place === 1 ? CROWN_ROOM_PX : 0)}px`;
  return c;
}

function standing(row: TvPodiumRow, scale: number): HTMLElement {
  const li = h('li', 'podium-who');
  li.dataset.role = 'podium-player';
  li.dataset.color = row.color;
  li.dataset.place = String(row.place);
  li.append(
    h('span', 'podium-name name-tv', row.name),
    totalStrip(row.total, row.place === 1),
    charSpot(row, scale),
  );
  return li;
}

/** Position of `node` inside `root` in unscaled layout px (stable under the frame's CSS scale). */
function offsetIn(node: HTMLElement, root: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = node;
  while (n && n !== root) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

const canDraw = (): boolean =>
  typeof WebGLRenderingContext !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  !navigator.userAgent.includes('jsdom');

export function createPodium(): Podium {
  const el = h('section', 'podium');
  const stageHost = h('div', 'podium-stage');
  stageHost.setAttribute('aria-hidden', 'true');
  const art = h('div', 'podium-art');
  const img = h('img', 'podium-img');
  img.src = podiumUrl;
  img.alt = '';
  const slots = BLOCKS.map((b) => {
    const col = h('ul', 'podium-slot');
    col.dataset.place = String(b.place);
    return col;
  });
  art.append(img, ...slots);

  const banner = h('h2', 'banner podium-banner');
  banner.dataset.role = 'winner-banner';
  const rest = h('ul', 'podium-rest');
  rest.dataset.role = 'podium-rest';
  const fb = h('aside', 'podium-feedback');
  const fbQr = h('div', 'podium-feedback-qr');
  fb.append(h('p', 'label', 'Give feedback'), fbQr);
  el.append(stageHost, banner, art, rest, fb);

  let shownUrl = '';
  let stage: PodiumStage | null = null;
  let loading = false;
  let signature = '';
  let celebrating = false;
  let raf = 0;
  let destroyed = false;
  const still = reducedMotion();

  /** Reads where each revealed character stands from the DOM and hands it to the stage. */
  const sync = (): void => {
    raf = 0;
    if (!stage || destroyed || !el.isConnected) return;
    const chars: PodiumCharacter[] = [];
    for (const c of el.querySelectorAll<HTMLElement>('[data-role=podium-char]')) {
      const at = offsetIn(c, el);
      const o = c.dataset.tunic
        ? {
            tunic: c.dataset.tunic,
            mantle: c.dataset.mantle!,
            hair: Number(c.dataset.hair),
            skin: Number(c.dataset.skin),
          }
        : null;
      chars.push({
        key: c.dataset.key!,
        place: Number(c.dataset.place),
        outfit: o as Outfit | null,
        foot: { x: Math.round(at.x + c.offsetWidth / 2), y: Math.round(at.y + c.offsetHeight) },
        scale: Number(c.dataset.scale),
        crown: c.dataset.crown !== undefined,
      });
    }
    const sig = JSON.stringify(chars);
    if (sig !== signature) {
      signature = sig;
      stage.set(chars);
    }
    stage.celebrate(celebrating);
  };
  const schedule = (): void => {
    if (raf || destroyed || typeof requestAnimationFrame !== 'function') return;
    raf = requestAnimationFrame(sync);
  };
  window.addEventListener('resize', schedule);

  const load = (): void => {
    if (loading || stage || !canDraw()) return;
    loading = true;
    import('../scene/podium')
      .then((m) => {
        if (destroyed) return;
        stage = m.createPodiumStage(stageHost, { reducedMotion: still });
        schedule();
      })
      .catch(() => {
        loading = false; // no WebGL or canvas here: the DOM podium still stands without characters
      });
  };

  return {
    el,
    update(rows, feedbackUrl, step) {
      el.dataset.step = String(step);
      BLOCKS.forEach((b, i) => {
        const slot = slots[i]!;
        const here = rows.filter((r) => r.place === b.place);
        const revealed = step >= b.revealAt;
        // Rebuilt only when what it shows changes, so the rise animation plays once per reveal.
        const sig = revealed ? JSON.stringify(here) : '?';
        slot.dataset.revealed = String(revealed);
        if (slot.dataset.sig === sig) return;
        slot.dataset.sig = sig;
        if (!revealed) {
          const q = h('li', 'podium-q', '?');
          q.dataset.role = 'podium-unknown';
          slot.replaceChildren(q);
        } else {
          slot.replaceChildren(...here.map((r) => standing(r, BLOCK_SCALE)));
        }
      });
      const others = rows.filter((r) => r.place >= 4);
      const restSig = JSON.stringify(others);
      if (rest.dataset.sig !== restSig) {
        rest.dataset.sig = restSig;
        rest.replaceChildren(...others.map((r) => standing(r, ROW_SCALE)));
      }
      const done = step >= PODIUM_STEPS;
      banner.textContent = done ? winnersBanner(rows) : '';
      banner.hidden = !done;
      celebrating = done;
      if (feedbackUrl !== shownUrl) {
        shownUrl = feedbackUrl;
        fbQr.replaceChildren(qrSvg(feedbackUrl, 'Feedback form QR code'));
      }
      load();
      schedule();
    },
    probe: () => stage?.probe() ?? [],
    destroy() {
      destroyed = true;
      window.removeEventListener('resize', schedule);
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      stage?.destroy();
      stage = null;
    },
  };
}
