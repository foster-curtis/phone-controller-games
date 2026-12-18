// @vitest-environment jsdom
// Results screen (SPEC §6.11, BUILD_PLAN CTM13): a caught round and a time-up round each render
// every stat; no near-miss line without misses; the badge goes to the keeper with the most nearest
// time; the feedback QR is there.
import { beforeEach, describe, expect, it } from 'vitest';
import type { RoundRecord } from '../../round/types';
import { FIXTURE_COLORS, FIXTURE_NAMES, resultsView } from '../fixtures';
import { createTvUi, type TvUi } from '../tvUi';
import { resultsModel } from '../results';

let ui: TvUi;
beforeEach(() => {
  document.body.replaceChildren();
  ui = createTvUi(document.body, 'https://example.test');
});
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const qa = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];

function recordOf(outcome: 'caught' | 'timeUp', keepers = 3): RoundRecord {
  const v = resultsView(outcome, keepers);
  if (v.kind !== 'results') throw new Error('not results');
  return structuredClone(v.record);
}

function show(record: RoundRecord): void {
  ui.show(
    { kind: 'results', record, names: FIXTURE_NAMES },
    { colors: FIXTURE_COLORS, code: 'ABCD' },
  );
}

describe.each(['caught', 'timeUp'] as const)('results, %s', (outcome) => {
  it('renders every §6.11 stat, the sides and the feedback QR', () => {
    const rec = recordOf(outcome);
    show(rec);
    expect(q('[data-tv=results] h1')!.textContent).toBe(
      outcome === 'caught' ? 'KEEPERS WIN!' : 'THE MONKEY ESCAPES!',
    );
    // Monkey side: survival and distance.
    const monkey = q('[data-side=monkey]')!;
    expect(monkey.querySelector('[data-stat=survival]')).not.toBeNull();
    expect(monkey.querySelector('[data-stat=distance]')).not.toBeNull();
    expect(monkey.querySelector('[data-role=monkey-name]')!.textContent).toBe(
      FIXTURE_NAMES[rec.monkeyId],
    );
    // Keepers side: every keeper has distance, dives and misses.
    const rows = qa('[data-side=keepers] [data-role=keeper]');
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      for (const s of ['distance', 'dives', 'misses'])
        expect(row.querySelector(`[data-stat=${s}]`)).not.toBeNull();
    }
    // Catcher highlighted only after a catch.
    expect(qa('[data-catcher]')).toHaveLength(outcome === 'caught' ? 1 : 0);
    if (outcome === 'caught') expect(q('[data-catcher]')!.dataset.player).toBe(rec.catcherId);
    // Closest-for-longest badge, near-miss, QR.
    expect(qa('[data-closest]')).toHaveLength(1);
    expect(q('[data-role=near-miss]')!.textContent).toMatch(/ missed by 0\.4 m$/);
    expect(q('[data-role=feedback] svg.qr')).not.toBeNull();
  });
});

describe('results stats rules', () => {
  it('shows no near-miss line when nobody missed', () => {
    const rec = recordOf('timeUp');
    for (const s of Object.values(rec.stats)) s.misses = 0;
    show(rec);
    expect(q('[data-role=near-miss]')).toBeNull();
    rec.nearMiss = null;
    show(rec);
    expect(q('[data-role=near-miss]')).toBeNull();
  });

  it('gives the closest-for-longest badge to the keeper with the most nearest time', () => {
    const rec = recordOf('caught', 4);
    const ids = Object.keys(rec.stats).filter((id) => id !== rec.monkeyId);
    ids.forEach((id, i) => (rec.stats[id]!.nearestMs = i === 2 ? 20_000 : 1000 * i));
    rec.closestForLongestId = null;
    expect(
      resultsModel(rec, FIXTURE_NAMES, FIXTURE_COLORS).keepers.filter((k) => k.closest),
    ).toEqual([expect.objectContaining({ id: ids[2] })]);
    show(rec);
    expect(q('[data-closest]')!.dataset.player).toBe(ids[2]);
  });

  it('names the near-miss keeper', () => {
    const rec = recordOf('caught');
    const id = Object.keys(rec.stats).find((i) => i !== rec.monkeyId)!;
    rec.nearMiss = { keeperId: id, distanceM: 0.44 };
    expect(resultsModel(rec, FIXTURE_NAMES).nearMiss).toBe(`${FIXTURE_NAMES[id]} missed by 0.4 m`);
  });
});
