// @vitest-environment jsdom
// Every TvView kind renders `[data-tv=<kind>]` (SPEC §6.11, §6.12, §6.14; BUILD_PLAN CTM6), and the
// banners and texts the spec names are on screen.
import { beforeEach, describe, expect, it } from 'vitest';
import type { TvView } from '../../round/types';
import { FIXTURE_CODE, galleryEntries, hudModel, lobbyView, resultsView } from '../fixtures';
import { createTvUi, type TvKind, type TvUi } from '../tvUi';

const ALL_KINDS: TvKind[] = [
  'title',
  'lobby',
  'howToPlay',
  'pick',
  'intro',
  'headStart',
  'go',
  'chase',
  'caught',
  'timeUp',
  'results',
  'paused',
  'resume',
  'calledOff',
];

let ui: TvUi;
beforeEach(() => {
  document.body.replaceChildren();
  ui = createTvUi(document.body, 'https://example.test');
});

const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);

describe('TV views', () => {
  it('the gallery has a fixture for every TvView kind', () => {
    const kinds = new Set(galleryEntries().map((e) => e.view.kind));
    expect([...kinds].sort()).toEqual([...ALL_KINDS].sort());
  });

  it.each(galleryEntries().map((e) => [e.label, e] as const))(
    'renders one [data-tv] for %s',
    (_label, entry) => {
      ui.show(entry.view, entry.ctx);
      const visible = [...document.body.querySelectorAll<HTMLElement>('[data-tv]')].filter(
        (el) => !el.hidden,
      );
      expect(visible).toHaveLength(1);
      expect(visible[0]!.dataset.tv).toBe(entry.view.kind);
      expect(ui.current()).toBe(entry.view.kind);
    },
  );

  it('walks through every view in one UI without leaking elements', () => {
    for (const e of galleryEntries()) ui.show(e.view, e.ctx);
    const live = [...document.body.querySelectorAll<HTMLElement>('[data-tv]')].filter(
      (el) => !el.hidden,
    );
    expect(live).toHaveLength(1);
  });

  it('title shows the wordmark, tagline, code and QR; the lobby adds rows', () => {
    ui.show({ kind: 'title' }, { code: FIXTURE_CODE });
    expect(q('[data-tv=title] .lobby-wordmark')).not.toBeNull();
    expect(q('[data-tv=title] .lobby-tagline')?.textContent).toBe('Net him if you can!');
    expect(q('[data-role=room-code]')?.textContent).toBe(FIXTURE_CODE);
    expect(q('.lobby-qr svg')).not.toBeNull();
    expect(document.body.querySelectorAll('[data-role=row]')).toHaveLength(0);
    ui.show(lobbyView(3), { code: FIXTURE_CODE });
    expect(q('[data-tv=lobby]')).not.toBeNull();
    expect(q('[data-tv=title]')).toBeNull();
    expect(document.body.querySelectorAll('[data-role=row]')).toHaveLength(3);
  });

  it('lobby rows show color, name, look, ready, monkey toggle and the been-monkey mark', () => {
    ui.show(lobbyView(4), { code: FIXTURE_CODE });
    const rows = [...document.body.querySelectorAll<HTMLElement>('[data-role=row]')];
    expect(rows.map((r) => r.querySelector('[data-role=player]')?.textContent)).toEqual([
      'Sam',
      'Robin',
      'Alex',
      'Jordan',
    ]);
    expect(rows[0]!.dataset.color).toBe('cobalt');
    expect(rows[1]!.querySelector('[data-role=look]')?.getAttribute('data-look')).toBe('woman');
    expect(rows[0]!.querySelector<HTMLElement>('[data-role=ready]')?.dataset.ready).toBe('true');
    expect(rows[1]!.querySelector<HTMLElement>('[data-role=ready]')?.dataset.ready).toBe('false');
    expect(rows[1]!.querySelector<HTMLElement>('[data-role=monkey-toggle]')?.dataset.on).toBe(
      'true',
    );
    expect(rows[0]!.querySelector('[data-role=been-monkey]')).toBeNull();
    expect(rows[1]!.querySelector('[data-role=been-monkey]')).not.toBeNull();
  });

  it('shows the Start hint at 3+ players and a need-more hint below', () => {
    ui.show(lobbyView(2), { code: FIXTURE_CODE });
    const hint = q('[data-role=start-hint]')!;
    expect(hint.dataset.canStart).toBe('false');
    expect(hint.textContent).toBe('Need 1 more player to start');
    ui.show(lobbyView(3), { code: FIXTURE_CODE });
    expect(hint.dataset.canStart).toBe('true');
    expect(hint.textContent).toContain('START');
  });

  it('head start covers every quadrant ("Hats off in… 7") with no meter, then GO!, then the meter', () => {
    ui.show({ kind: 'headStart', endsInMs: 6_400 }, { hud: hudModel(4) });
    const overlays = [...document.body.querySelectorAll('[data-role=overlay]')];
    expect(overlays).toHaveLength(4);
    for (const o of overlays) {
      expect(o.textContent).toBe('Hats off in…7');
      expect(o.classList.contains('tv-cover')).toBe(true);
    }
    const meters = () => [...document.body.querySelectorAll<HTMLElement>('.tv-meter')];
    expect(meters()).toHaveLength(4);
    for (const m of meters()) expect(m.hidden).toBe(true);
    ui.show({ kind: 'go' }, { hud: hudModel(4) });
    for (const o of document.body.querySelectorAll('[data-role=overlay]'))
      expect(o.textContent).toBe('GO!');
    for (const m of meters()) expect(m.hidden).toBe(false);
    ui.show({ kind: 'chase' }, { hud: hudModel(4) });
    for (const o of document.body.querySelectorAll<HTMLElement>('[data-role=overlay]'))
      expect(o.hidden).toBe(true);
  });

  it('shows the banners the spec names', () => {
    const banner = (view: TvView) => {
      ui.show(view, {});
      return q('[data-role=banner]')!;
    };
    expect(banner({ kind: 'paused', endsInMs: 9_000 }).textContent).toBe('Waiting for the monkey…');
    expect(banner({ kind: 'timeUp' }).textContent).toBe("Time's up!");
    const caught = banner({ kind: 'caught', catcherName: 'Alex', catcherColor: 'berry' });
    expect(caught.textContent).toBe('Caught!');
    // In the catching keeper's color (the pc-<color> class sets --pc, which .tv-caught reads).
    expect(caught.classList.contains('pc-berry')).toBe(true);
    expect(caught.classList.contains('tv-caught')).toBe(true);
  });

  it('"Reconnecting…" shows on the one dropped quadrant only', () => {
    ui.show({ kind: 'chase' }, { hud: hudModel(3, { reconnecting: 1 }) });
    const shown = [...document.body.querySelectorAll<HTMLElement>('[data-role=reconnecting]')].map(
      (e) => !e.hidden,
    );
    expect(shown).toEqual([false, true, false]);
    expect(q('[data-role=reconnecting]')?.textContent).toBe('Reconnecting…');
  });

  it('the round timer sits top center for 2 and 4 keepers and large in the panel for 3', () => {
    for (const n of [2, 4] as const) {
      ui.show({ kind: 'chase' }, { hud: hudModel(n, { timerMs: 43_000 }) });
      expect(q('[data-role=timer]')?.hidden).toBe(false);
      expect(q('[data-role=timer]')?.textContent).toBe('0:43');
      expect(q('[data-role=panel]')?.hidden).toBe(true);
      expect(q('[data-role=corner-code]')?.textContent).toBe(FIXTURE_CODE);
    }
    ui.show({ kind: 'chase' }, { hud: hudModel(3, { timerMs: 43_000 }) });
    expect(q('[data-role=timer]')?.hidden).toBe(true);
    expect(q('[data-role=panel]')?.hidden).toBe(false);
    expect(q('[data-role=panel-clock]')?.textContent).toBe('0:43');
    expect(q('[data-role=panel-code]')?.textContent).toBe(FIXTURE_CODE);
    expect(q('[data-role=panel] img')).not.toBeNull();
    expect(q('[data-role=corner-code]')?.hidden).toBe(true);
  });

  it('positions each quadrant by the rectangle it is given', () => {
    ui.show({ kind: 'chase' }, { hud: hudModel(2) });
    const quads = document.body.querySelectorAll<HTMLElement>('[data-role=quadrant]');
    expect(quads).toHaveLength(2);
    expect(quads[1]!.style.left).toBe('640px');
    expect(quads[1]!.style.width).toBe('640px');
    expect(quads[1]!.style.height).toBe('720px');
  });

  it('results carry no gate or vine stat (rev 7)', () => {
    ui.show(resultsView('caught', 4), {});
    expect(q('[data-tv=results]')!.textContent).not.toMatch(/gate|vine|climb|swing/i);
  });

  it('results: headline and the two sides', () => {
    ui.show(resultsView('caught', 3), {});
    expect(q('[data-tv=results] .tv-headline')?.textContent).toBe('KEEPERS WIN!');
    expect(q('[data-side=keepers]')).not.toBeNull();
    expect(q('[data-side=monkey]')).not.toBeNull();
    expect(document.body.querySelectorAll('[data-role=keeper]')).toHaveLength(3);
    expect(q('[data-catcher=true] .tv-tag')?.textContent).toBe('Sam');
    ui.show(resultsView('timeUp', 3), {});
    expect(q('.tv-headline')?.textContent).toBe('THE MONKEY ESCAPES!');
    expect(q('[data-catcher]')).toBeNull();
    expect(q('[data-role=monkey-name]')?.textContent).toBe('Casey');
  });
});
