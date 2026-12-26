// Stall view (SPEC §6.7, §6.17): private, over the play screen with the joystick still live. Canopy
// header, "Counter · hold to grab" and dimmed "Back shelf · out of reach" tile rows, rarity borders,
// "Too heavy" / "Taken", a hold bar per tile from the injected HoldEstimator. Tiles update in place
// (keyed by slot) so a held tile keeps its pointer while the host changes other tiles; a held tile that
// goes away ends its press (TF5-fix-5).
// Never imports host code.
import type { StallView, StallViewItem } from '../../shared/viewer/types';
import type { Ctx } from '../ctx';
import {
  createPress,
  holdPct,
  hostHolds,
  pressHold,
  releasePress,
  syncChildren,
  type Press,
} from '../holds';
import { el, itemIcon, money, setText } from '../ui';

interface Entry {
  el: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  note: HTMLElement;
  hb: Press;
  item: StallViewItem;
  /** The row it was last put in. */
  row: HTMLElement | null;
  sig: string;
}

export interface StallPane {
  el: HTMLElement;
  update(view: StallView): void;
  tick(now: number): void;
  destroy(): void;
}

const NOTE: Partial<Record<StallViewItem['state'], string>> = {
  tooHeavy: 'Too heavy',
  takenByOther: 'Taken',
};

export function createStallPane(ctx: Ctx, first: StallView): StallPane {
  const name = el('span');
  // Inside the fixed-height header, so showing it shifts no tile (SPEC §6.17, §11 #49).
  const watchNote = el('span', {
    class: 'watch-banner',
    role: 'status',
    'aria-live': 'polite',
  });
  const head = el('header', { class: 'stall-head' }, name, watchNote);
  const counter = el('div', { class: 'tiles counter' });
  const shelf = el('div', { class: 'tiles shelf' });
  const shelfLabel = el('p', { class: 'row-label caption' });
  const root = el(
    'section',
    { class: 'pane stall', 'data-sheet': 'stall', 'data-stall': String(first.stall) },
    head,
    el('p', { class: 'row-label caption', text: 'Counter · hold to grab' }),
    counter,
    shelfLabel,
    shelf,
  );
  const entries = new Map<number, Entry>();
  let stallId = first.stall;
  let watched = false;

  /** Greyed like any unavailable tile; a hold the host is timing never is (SPEC §6.17). */
  const seen = (item: StallViewItem) => watched && !hostHolds(ctx, 'grab', item.slot);
  const paint = (e: Entry) => {
    const off = e.item.state === 'free' && seen(e.item);
    e.el.classList.toggle('dim', e.item.state === 'outOfReach' || off);
    e.el.setAttribute('aria-disabled', String(e.item.state !== 'free' || off));
  };

  const make = (item: StallViewItem): Entry => {
    const fill = el('i');
    const bar = el('span', { class: 'hold-bar', hidden: '' }, fill);
    const note = el('span', { class: 'note' });
    const tile = el(
      'button',
      { type: 'button', class: 'tile', 'data-slot': String(item.slot) },
      itemIcon(item.item),
      el('span', { class: 'name', text: item.name }),
      el('span', { class: 'price money', text: money(item.price) }),
      note,
      bar,
    );
    const entry: Entry = { el: tile, bar, fill, note, item, row: null, sig: '', hb: null as never };
    entry.hb = createPress(tile, (down) => {
      if (!down) return releasePress(ctx, 'grab', entry.item.slot);
      if (ctx.state.press) return; // another finger's hold is on: one at a time
      if (entry.item.state !== 'free' || seen(entry.item)) return;
      ctx.send({ t: 'grab', stall: stallId, slot: entry.item.slot });
      pressHold(ctx, 'grab', entry.item.slot);
    });
    return entry;
  };

  const sync = (row: HTMLElement, items: StallViewItem[]) => {
    const want: HTMLElement[] = [];
    let held: HTMLElement | null = null;
    for (const item of items) {
      let e = entries.get(item.slot);
      if (!e) entries.set(item.slot, (e = make(item)));
      e.item = item;
      if (e.row !== row) e.hb.drop(); // changing rows takes it out of the page
      e.row = row;
      if (e.hb.isDown() && (!held || ctx.state.press?.slot === item.slot)) held = e.el;
      const sig = `${item.state}|${item.rarity}|${item.price}|${item.name}`;
      if (sig !== e.sig) {
        e.sig = sig;
        e.el.dataset.state = item.state;
        e.el.dataset.rarity = item.rarity;
        e.note.textContent = NOTE[item.state] ?? '';
      }
      paint(e);
      want.push(e.el);
    }
    syncChildren(row, want, held);
  };

  const discard = (slot: number, e: Entry) => {
    e.hb.destroy(); // first: it ends a live press
    e.el.remove();
    entries.delete(slot);
  };

  const render = (v: StallView) => {
    if (v.stall !== stallId) for (const [slot, e] of entries) discard(slot, e); // another stall's tiles
    stallId = v.stall;
    root.dataset.stall = String(v.stall); // which stall's view is open (e2e: walking on to a neighbour)
    name.textContent = v.title;
    watched = v.watched === true;
    setText(watchNote, watched ? 'The merchant is watching' : '');
    head.dataset.canopy = v.canopy;
    head.style.background = `var(--canopy-${v.canopy})`;
    const live = new Set([...v.counter, ...v.shelf].map((i) => i.slot));
    for (const [slot, e] of entries) if (!live.has(slot)) discard(slot, e);
    sync(counter, v.counter);
    sync(shelf, v.shelf);
    const out = v.shelf.length > 0 && v.shelf.every((i) => i.state === 'outOfReach');
    shelf.classList.toggle('dim', out);
    shelfLabel.textContent = out ? 'Back shelf · out of reach' : 'Back shelf';
  };
  render(first);

  return {
    el: root,
    update: render,
    tick(now) {
      for (const [slot, e] of entries) {
        paint(e);
        const pct = holdPct(ctx, 'grab', slot, now);
        e.bar.hidden = pct === null;
        if (pct !== null) {
          e.fill.style.width = `${pct}%`;
          e.bar.dataset.progress = String(pct);
        } else delete e.bar.dataset.progress;
      }
    },
    destroy() {
      for (const e of entries.values()) e.hb.destroy();
      entries.clear();
      root.remove();
    },
  };
}
