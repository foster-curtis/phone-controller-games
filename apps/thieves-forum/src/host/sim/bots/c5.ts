// The C5 comparison (BUILD_PLAN TF17-fix-4; SPEC §6 "risk pays", §11 #45, #49): the same seeds played by
// low-, middle- and high-skill bots under the C5 rules, against the fourth report's rules and bots
// (`fourthReport.ts`), per steal method; what the catches came from; and how long restock trips and
// commotions leave a stall unseen. A section of the economy report (`report.ts`); the what-if runs it
// cites were made for this report and aren't committed. Pure: the same runs give the same section.
import { balance as BALANCE } from '../../../content/balance';
import { FOURTH_REPORT } from './fourthReport';
import {
  METHODS,
  TRIP_REACT_MS,
  TRIPS,
  type HarnessRun,
  type RoundDetail,
  type Trip,
  type TripTally,
} from './harness';
import {
  buildReport,
  breaksPrinciple,
  methodRows,
  pct,
  r2,
  table,
  type MethodRow,
  type MethodRowId,
} from './report';

/** The skills compared: low, middle (the main report's) and high. */
export const SKILLS = [0.2, 0.5, 0.8] as const;
const SKILL_NAMES: Record<string, string> = { '0.2': 'low', '0.5': 'middle', '0.8': 'high' };

export type Spotted = RoundDetail['spotted'];

/** One skill's run, reduced: `methods` = attempts, successes, caught on the spot (counts), d/min. */
export interface SkillSummary {
  thiefPerMin: number;
  methods: Partial<Record<MethodRowId, readonly [number, number, number, number]>>;
  spotted: Spotted;
  trips: Record<Trip, TripTally>;
}

const theft = (r: MethodRow) => r.kind === 'theft';

export function summarize(run: HarnessRun): SkillSummary {
  const rep = buildReport(run);
  const spotted: Spotted = {
    grab: { warned: 0, unwarned: 0, other: 0 },
    pickpocket: { warned: 0, unwarned: 0, other: 0 },
  };
  for (const p of run.players)
    for (const k of ['grab', 'pickpocket'] as const)
      for (const h of ['warned', 'unwarned', 'other'] as const)
        spotted[k][h] += p.detail.spotted[k][h];
  const trips = Object.fromEntries(
    TRIPS.map((k) => {
      const t: TripTally = {
        trips: 0,
        withPlayer: 0,
        spots: 0,
        unseenMs: 0,
        outUnseenMs: 0,
        looked: 0,
        counter: { tiles: 0, fits: 0 },
        shelf: { tiles: 0, fits: 0 },
      };
      for (const r of run.rounds) {
        const x = r.trips[k];
        t.trips += x.trips;
        t.withPlayer += x.withPlayer;
        t.spots += x.spots;
        t.unseenMs += Math.round(x.unseenMs);
        t.outUnseenMs += Math.round(x.outUnseenMs);
        t.looked += x.looked;
        for (const row of ['counter', 'shelf'] as const) {
          t[row].tiles += x[row].tiles;
          t[row].fits += x[row].fits;
        }
      }
      return [k, t];
    }),
  ) as Record<Trip, TripTally>;
  return {
    thiefPerMin: rep.fees.thiefPerMin,
    methods: Object.fromEntries(
      rep.methods.map((r) => {
        const count = (k: 'success' | 'caught') =>
          run.players.reduce(
            (a, p) =>
              a +
              METHODS.filter((m) => m === r.id || m.startsWith(`${r.id}:`)).reduce(
                (b, m) => b + p.methods[m][k],
                0,
              ),
            0,
          );
        return [r.id, [r.attempts, count('success'), count('caught'), r.perMin]];
      }),
    ),
    spotted,
    trips,
  };
}

export interface C5Report {
  skills: Record<string, SkillSummary>;
  /** All skills' runs together, by method: what the ~70% line is judged on besides the main run. */
  pooled: MethodRow[];
}

/** `runs`: skill → run of the same seeds. */
export function buildC5(runs: ReadonlyMap<number, HarnessRun>): C5Report {
  const all = [...runs.values()];
  return {
    skills: Object.fromEntries([...runs].map(([k, run]) => [String(k), summarize(run)])),
    pooled: methodRows({
      config: all[0]!.config,
      players: all.flatMap((r) => r.players),
      rounds: all.flatMap((r) => r.rounds),
    }),
  };
}

const arrow = (a: string | number | undefined, b: string | number) => `${a ?? ''} → **${b}**`;

function skillTable(rows: readonly MethodRow[], was: SkillSummary, now: SkillSummary): string {
  const NONE = [0, 0, 0, 0] as const;
  const rate = (n: number, x: number) => (n ? pct(x / n) : '–');
  return table(
    ['Method', 'Attempts', 'Success', 'Caught', 'Let go', 'd/min'],
    rows.filter(theft).map((r) => {
      const a = was.methods[r.id] ?? NONE;
      const b = now.methods[r.id] ?? NONE;
      return [
        r.label,
        arrow(a[0], b[0]),
        arrow(rate(a[0], a[1]), rate(b[0], b[1])),
        arrow(rate(a[0], a[2]), rate(b[0], b[2])),
        arrow(rate(a[0], a[0] - a[1] - a[2]), rate(b[0], b[0] - b[1] - b[2])),
        arrow(a[3], b[3]),
      ];
    }),
  );
}

/** Success rate over the three skills together. */
function familyRate(s: Record<string, SkillSummary>, id: MethodRowId): number {
  let n = 0;
  let ok = 0;
  for (const x of Object.values(s)) {
    const m = x.methods[id];
    if (!m) continue;
    n += m[0];
    ok += m[1];
  }
  return n ? ok / n : 0;
}
/** Sums the three skills' tallies of one side. */
function pooledOf(s: Record<string, SkillSummary>) {
  const spotted: Spotted = {
    grab: { warned: 0, unwarned: 0, other: 0 },
    pickpocket: { warned: 0, unwarned: 0, other: 0 },
  };
  const trips = {
    restock: { trips: 0, withPlayer: 0, unseenS: 0, looked: 0, counter: 0, shelf: 0 },
    commotion: { trips: 0, withPlayer: 0, unseenS: 0, looked: 0, counter: 0, shelf: 0 },
  };
  const all = Object.values(s);
  for (const x of all)
    for (const k of ['grab', 'pickpocket'] as const)
      for (const h of ['warned', 'unwarned', 'other'] as const) spotted[k][h] += x.spotted[k][h];
  const total = (f: (x: SkillSummary) => number) => all.reduce((a, x) => a + f(x), 0);
  const per = (a: number, n: number) => (n ? a / n : 0);
  for (const k of TRIPS) {
    const t = trips[k];
    t.trips = total((x) => x.trips[k].trips);
    t.withPlayer = total((x) => x.trips[k].withPlayer);
    t.unseenS = per(
      total((x) => x.trips[k].unseenMs) / 1000,
      total((x) => x.trips[k].spots),
    );
    t.looked = per(
      total((x) => x.trips[k].looked),
      t.trips,
    );
    for (const row of ['counter', 'shelf'] as const)
      t[row] = per(
        total((x) => x.trips[k][row].fits),
        total((x) => x.trips[k][row].tiles),
      );
  }
  return { spotted, trips };
}

/**
 * One proposed fix per method over the line, with what its uncommitted what-if run gave (same 20 seeds,
 * all three skills unless said). Proposals for the user: nothing here is applied.
 */
const FIXES: Partial<Record<MethodRowId, string>> = {
  'counter:commotion':
    'Few attempts, so this is near the line rather than clearly over it: 40 more seeds per skill brought it to 73% of 30. **Fix, if wanted:** a shorter step-out, 1.5–3 s instead of 3–5 s. What-if: 55% of 11 attempts, everything else within noise. **Advice: leave it.** It pays 0.02 d/min and cutting it makes stealing harder, against the C5 note.',
  tip: 'Skilled bots mostly tip on a steal they really saw, and it still loses money (a 5 d fee against a cut of about 1 d). **Fix, if wanted:** judge the tip only when it is sent, with a shorter hot-hands window (1.5 s, not 5 s). What-if (skill 0.8): 88% → 0%, because every such tip is sent later than that, so it is too harsh. **Advice: leave it;** the fee already makes it a cost, not an income.',
  pickUp:
    "Kept by the user at the second report (§11 #47 (c)). **Fix, if wanted:** a player can't pick up a coin they threw. What-if (skill 0.5): 113 → 42 pick-ups, 0.12 → 0.04 d/min, still 86% of the few left. **Advice: leave it;** it pays 1 d a coin.",
};

/** The sections put first in the report: before and after C5, the trip windows, methods over the line. */
export function c5Markdown(c5: C5Report): string[] {
  const now = c5.skills;
  const was = FOURTH_REPORT;
  const keys = SKILLS.map(String).filter((k) => now[k] && was[k]);
  const N = pooledOf(now);
  const W = pooledOf(was);
  const fam = (id: MethodRowId) => arrow(pct(familyRate(was, id)), pct(familyRate(now, id)));
  const nets = keys.map((k) => `${was[k]!.thiefPerMin} → ${now[k]!.thiefPerMin}`).join(', ');
  const share = (s: Spotted['grab']) => pct(s.unwarned / Math.max(1, s.warned + s.unwarned));
  const low = keys[0]!;
  const rows = c5.pooled;
  const over = rows.filter(
    (r) =>
      r.kind !== 'legal' &&
      (breaksPrinciple(r) ||
        keys.some((k) => {
          const m = now[k]!.methods[r.id];
          return (
            m &&
            m[0] > 0 &&
            breaksPrinciple({ kind: r.kind, attempts: m[0], successRate: m[1] / m[0] })
          );
        })),
  );
  const cell = (m: readonly [number, number, number, number] | undefined) =>
    m && m[0] ? `${pct(m[1] / m[0])} of ${m[0]}` : '–';
  const row = (id: MethodRowId) => rows.find((r) => r.id === id)!;
  const got = (id: MethodRowId) => `${pct(row(id).successRate)} of ${row(id).attempts}`;
  const [baseS, holdS] = [BALANCE.grab.baseMs / 1000, BALANCE.pickpocket.holdMs / 1000];
  const out: string[] = [
    '## Before and after C5',
    '',
    `The fourth report (before C5: the §11 #48 rules, bots that sometimes misread his front arc) against the C5 rules (§11 #49), same seeds, same bots otherwise, at low (${SKILLS[0]}), middle (${SKILLS[1]}) and high (${SKILLS[2]}) skill.`,
    '',
    `- **By the bots, stealing did not get easier; it got a little harder** (only the counter-grab drop is clearly beyond chance). Success over the three skills: counter grabs ${fam('counter')}, back shelf ${fam('shelf')}, Ask about window ${fam('askWindow')}, pickpockets ${fam('pocket')}. Thief net earnings by skill: ${nets} d/min.`,
    `- **Why:** the longer wind-up does its job, but most catches never had one. Grab catches after a glance warning went ${arrow(W.spotted.grab.warned, N.spotted.grab.warned)} (low skill: ${arrow(was[low]!.spotted.grab.warned, now[low]!.spotted.grab.warned)}), pickpocket ones ${arrow(W.spotted.pickpocket.warned, N.spotted.pickpocket.warned)}. The rest come from the merchant or victim simply turning round, or a bystander: ${share(N.spotted.grab)} of grab catches and ${share(N.spotted.pickpocket)} of pickpocket catches now. The longer holds (grab base ${baseS} s, pickpocket ${holdS} s) leave more time for that, and more grabs are let go on a warning.`,
    `- **It isn't the bots' caution.** A what-if bot that keeps holding through a warning when its bar will fill before he looks shows the same drop (middle skill: counter 52% → 47%, back shelf 27% → 21%, pickpocket 47% → 45%).`,
    `- **The start rule works:** no grab starts in his front arc any more (${row('counter:faced').attempts}; before, ${keys.reduce((a, k) => a + (was[k]!.methods['counter:faced']?.[0] ?? 0), 0)}, all caught).`,
    '- **Nothing is near-guaranteed in play** except the low-value cases listed below; a restock trip is, on paper, for a thief already at the counter.',
    '',
    `**How to read these numbers:** the bots found stealing much easier than the real players did. The C5 players called it "far too difficult" under the fourth report's rules, where the bots completed ${pct(familyRate(was, 'counter'))} of counter grabs and ${pct(familyRate(was, 'pocket'))} of pickpockets. The bots know the whole market at every moment, act the instant a window opens, never look from the TV to the phone and back, and follow a victim almost perfectly. So:`,
    '',
    '- Read a success rate as a ceiling for a good player, not as what your table will get. "Under 70% for bots" safely means not near-guaranteed for people; "45% for bots" does not mean easy.',
    "- Read the change more than the level, and even that with care. The longer warning mainly helps people who react late, and the bots react in 0.4–0.8 s. Real players may gain more from it than the bots did. This report can't show that; the next playtest can.",
    '',
  ];
  for (const k of keys)
    out.push(
      `### ${SKILL_NAMES[k]![0]!.toUpperCase()}${SKILL_NAMES[k]!.slice(1)} skill (${k})`,
      '',
      skillTable(rows, was[k]!, now[k]!),
      '',
    );
  const trip = (k: Trip, name: string) => {
    const a = W.trips[k];
    const b = N.trips[k];
    return [
      name,
      arrow(a.trips, b.trips),
      arrow(a.withPlayer, b.withPlayer),
      arrow(`${a.unseenS.toFixed(1)} s`, `${b.unseenS.toFixed(1)} s`),
      arrow(pct(a.looked), pct(b.looked)),
      arrow(pct(a.counter), pct(b.counter)),
      arrow(pct(a.shelf), pct(b.shelf)),
    ];
  };
  out.push(
    '_Before → **now**. Caught = on the spot; let go = released, or cancelled because he came back or the victim moved off. Rows with few attempts swing by chance._',
    '',
    '### Restock trips and commotions',
    '',
    `Every trip in the ${keys.length} runs, measured whether or not a thief was there. **Best case** = the share of free items a thief already at the counter, starting ${TRIP_REACT_MS / 1000} s after he sets off (or turns away), would finish before he faces or looks at them.`,
    '',
    table(
      [
        'Trip',
        'Trips',
        'With a player at the counter',
        'Longest time unseen (mean)',
        'A look back landed',
        'Best case, counter',
        'Best case, back shelf',
      ],
      [trip('restock', 'Restock trip'), trip('commotion', 'Commotion')],
    ),
    '',
    `- **Restock trip: the TF0-fix-5 finding holds.** A look back landed in ${pct(N.trips.restock.looked)} of trips, so a well-timed counter grab is safe from him. That was already so before C5 (${pct(W.trips.restock.counter)}), when a look landed in ${pct(W.trips.restock.looked)}. In play it is rare and bots don't manage it: a player was at the counter for ${N.trips.restock.withPlayer} of ${N.trips.restock.trips} trips, and grabs started while he was out succeeded ${got('counter:restock')} (he comes back facing the counter and catches them).`,
    `- **The back shelf during a restock trip is now a trap:** the shortest shelf grab no longer fits (best case ${pct(W.trips.restock.shelf)} → ${pct(N.trips.restock.shelf)}), yet the row still opens. Bots got ${got('shelf:restock')}, most of them caught.`,
    `- **Commotion:** counter grabs ${got('counter:commotion')} in play, back shelf ${got('shelf:commotion')}. A look back nearly always lands, but late enough for one well-timed grab.`,
    '',
    '### Methods over about 70%, and one fix each',
    '',
    `Over the line at any one skill or over the three together, at least 10 attempts. The what-if runs were made for this report and aren't committed; **nothing is applied**.`,
    '',
    table(
      ['Method', ...keys.map((k) => `${SKILL_NAMES[k]} skill`), 'All three'],
      over.map((r) => [r.label, ...keys.map((k) => cell(now[k]!.methods[r.id])), got(r.id)]),
    ),
    '',
    ...over.map((r) => `- **${r.label.replace(/\*\*/g, '')}:** ${FIXES[r.id] ?? r.fix ?? ''}`),
    "- **Counter grab on a restock trip (best case only, 100%):** **Fix:** he doesn't set off while anyone, player or shopper, is browsing his counter; he waits until it is clear. What-if: trips starting with a player at the counter 125 → 0, about as many trips in all, and every other method within noise. Quicker looks back don't fix it: at 0.5–1.5 s (middle skill) a look landed on every trip, the best case stayed 100%, and commotion shelf grabs all but vanished. **Advice: apply it;** it costs honest play nothing.",
    '',
    '### If stealing is still too hard at the next playtest',
    '',
    'For the bots the holds are the lever, not the glances. The user asked for longer holds, so this is theirs to weigh. Keeping every other C5 value (longer wind-ups, rarer glances, no start while seen), what-if runs gave:',
    '',
    table(
      ['Holds', 'Counter', 'Back shelf', 'Ask about', 'Pickpocket', 'Thief net d/min', 'Over 70%?'],
      [
        [
          'Now: grab base 1.4 s, pickpocket 2.5 s (three skills)',
          ...(['counter', 'shelf', 'askWindow', 'pocket'] as const).map((id) =>
            pct(row(id).successRate),
          ),
          r2(keys.reduce((a, k) => a + now[k]!.thiefPerMin, 0) / keys.length),
          'as listed above',
        ],
        ['1.2 s and 2.2 s (three skills)', '53%', '20%', '58%', '47%', 6.83, 'no new method'],
        [
          'Now (middle skill)',
          ...(['counter', 'shelf', 'askWindow', 'pocket'] as const).map((id) => {
            const m = now[String(SKILLS[1])]?.methods[id];
            return m && m[0] ? pct(m[1] / m[0]) : '–';
          }),
          now[String(SKILLS[1])]?.thiefPerMin ?? '',
          '',
        ],
        ['1.0 s and 2.0 s, as before C5 (middle skill)', '55%', '22%', '64%', '49%', 6.24, 'no'],
      ],
    ),
    '',
    'So 1.2 s and 2.2 s would bring the bots back to about where they were before C5, with the longer warning kept, and under the line. A warning before he turns round (today only glances have one) would address most of the remaining catches, but that is a rule change for the user to decide.',
    '',
  );
  return out;
}
