// @vitest-environment jsdom
// TV presentation (TF18, SPEC §6.14–§6.16): the sequence timeline, eight-player and tied fixtures, podium
// character spots carrying each player's final outfit, crowns for every tied 1st, name tags on the reveal,
// the reveal published for the scene, and no match totals before the podium. jsdom has no WebGL, so the
// podium's Phaser stage stays off here (it is covered by e2e/tf18-gallery.spec.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { fixtureView, podiumRowsFor, revealEntriesFor } from '../fixtures';
import { beatSteps, createTimeline } from '../motion';
import { getRevealStage } from '../revealStage';
import { createTvUi, type TvUi } from '../tvUi';

let ui: TvUi | null = null;
const make = (): TvUi => {
  ui?.destroy();
  document.body.replaceChildren();
  ui = createTvUi(document.body);
  return ui;
};
afterEach(() => {
  ui?.destroy();
  ui = null;
});

describe('timeline', () => {
  it('runs steps as time passes, in order', () => {
    const seen: number[] = [];
    const t = createTimeline(beatSteps(3, (s) => seen.push(s), 1000));
    t.tick(900);
    expect(seen).toEqual([]);
    t.tick(200);
    expect(seen).toEqual([1]);
    t.tick(2000);
    expect(seen).toEqual([1, 2, 3]);
    expect(t.done).toBe(true);
  });

  it('skip runs every step left at once and finishes', () => {
    const seen: number[] = [];
    let done = 0;
    const t = createTimeline(
      beatSteps(3, (s) => seen.push(s), 1000),
      () => done++,
    );
    t.tick(1000);
    t.skip();
    t.skip();
    expect(seen).toEqual([1, 2, 3]);
    expect(done).toBe(1);
  });
});

describe('fixtures', () => {
  it('has eight players and a two-way tie on request', () => {
    expect(podiumRowsFor({ players: 8 })).toHaveLength(8);
    const tie = podiumRowsFor({ players: 8, tie: true });
    expect(tie.filter((r) => r.place === 1)).toHaveLength(2);
    expect(tie.map((r) => r.place)).toEqual([1, 1, 3, 4, 5, 6, 7, 8]);
    expect(new Set(tie.map((r) => JSON.stringify(r.outfit))).size).toBe(8);
    const reveal = revealEntriesFor({ players: 8, tie: true });
    expect(reveal).toHaveLength(8);
    expect(reveal.filter((e) => e.top)).toHaveLength(2);
    expect(reveal.map((e) => e.haul)).toEqual([...reveal.map((e) => e.haul)].sort((a, b) => a - b));
  });
});

describe('podium characters', () => {
  it('each revealed player has a spot carrying their outfit; a tie shares the block', () => {
    const t = make();
    t.render(fixtureView('podium', 3, { players: 8, tie: true }));
    const rows = podiumRowsFor({ players: 8, tie: true });
    const spots = [...t.root.querySelectorAll<HTMLElement>('[data-role=podium-char]')];
    expect(spots).toHaveLength(8);
    for (const r of rows) {
      const s = spots.find((x) => x.dataset.key === r.name)!;
      expect(s.dataset.tunic).toBe(r.outfit!.tunic);
      expect(s.dataset.mantle).toBe(r.outfit!.mantle);
      expect(s.dataset.hair).toBe(String(r.outfit!.hair));
      expect(s.dataset.skin).toBe(String(r.outfit!.skin));
    }
    const first = t.root.querySelector('.podium-slot[data-place="1"]')!;
    expect(first.querySelectorAll('[data-role=podium-char]')).toHaveLength(2);
    expect(t.root.querySelectorAll('[data-role=podium-char][data-crown]')).toHaveLength(2);
    expect(t.root.querySelectorAll('[data-role=winner-banner]:not([hidden])')).toHaveLength(1);
    expect(t.root.querySelector('[data-role=winner-banner]')!.textContent).toBe(
      'Marcus & Livia WIN!',
    );
  });

  it('shows characters only as their block is revealed', () => {
    const t = make();
    t.render(fixtureView('podium', 0, { players: 8 }));
    // 4th+ row only
    expect(t.root.querySelectorAll('[data-role=podium-char]')).toHaveLength(5);
    t.render(fixtureView('podium', 1, { players: 8 }));
    expect(t.root.querySelectorAll('[data-role=podium-char]')).toHaveLength(6);
    expect(t.root.querySelectorAll('[data-role=podium-char][data-crown]')).toHaveLength(0);
    t.render(fixtureView('podium', 3, { players: 8 }));
    expect(t.root.querySelectorAll('[data-role=podium-char][data-crown]')).toHaveLength(1);
  });

  it('a row without an outfit still gets a spot (default look, dev fallback)', () => {
    const t = make();
    const view = fixtureView('podium', 3);
    if (view.phase !== 'podium') throw new Error('not a podium');
    t.render({ ...view, rows: view.rows.map(({ outfit: _o, ...r }) => r) });
    const spot = t.root.querySelector<HTMLElement>('[data-role=podium-char]')!;
    expect(spot.dataset.tunic).toBeUndefined();
  });
});

describe('reveal', () => {
  it('shows a player-color name tag for every player and publishes the reveal for the scene', () => {
    const t = make();
    t.render(fixtureView('reveal', 2, { players: 8 }));
    const tags = t.root.querySelectorAll<HTMLElement>('[data-role=reveal-nametag]');
    expect(tags).toHaveLength(8);
    expect([...tags].every((x) => x.dataset.color)).toBe(true);
    const stage = getRevealStage();
    expect(stage?.entries).toHaveLength(8);
    expect(stage?.step).toBe(2);
    t.render(fixtureView('handsUp'));
    expect(getRevealStage()).toBeNull();
  });

  it('shows no match totals before the podium', () => {
    const t = make();
    for (const s of ['handsUp', 'reveal', 'transition', 'play'] as const) {
      t.render(fixtureView(s, 8, { players: 8, tie: true }));
      expect(t.root.querySelector('[data-role=total], .podium-total')).toBeNull();
      expect(t.root.textContent!.toLowerCase()).not.toContain('total');
    }
  });
});
