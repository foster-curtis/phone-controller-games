// The C5 follow-up comparison (BUILD_PLAN TF17-fix-5; SPEC §6 "risk pays", §11 #45, #51–#53): the same
// seeds played by low-, middle- and high-skill bots under two policies (lets go at every warning; holds
// on when its bar fills first), against the C5 report's rules with the same bots (`c5Report.ts`): success
// and catches per steal method, which catches had no warning, what is over the ~70% line, and how many
// warnings the TV shows. The first section of the economy report (`report.ts`); the what-if runs it cites
// were made for this report and aren't committed. Pure: the same runs give the same section.
import { balance as BALANCE } from '../../../content/balance';
import { C5_REPORT } from './c5Report';
import {
  METHODS,
  SPOTS,
  TRIPS,
  WINDUPS,
  type HarnessRun,
  type Method,
  type Spot,
  type Trip,
  type TripTally,
  type Windup,
} from './harness';
import {
  breaksPrinciple,
  buildReport,
  FLAG_MIN_ATTEMPTS,
  FLAG_SUCCESS,
  METHOD_INFO,
  pct,
  r2,
  ROW_ORDER,
  table,
  type MethodRowId,
} from './report';

/** The skills compared: low, middle (the main report's) and high. */
export const SKILLS = [0.2, 0.5, 0.8] as const;
const SKILL_NAMES: Record<string, string> = { '0.2': 'low', '0.5': 'middle', '0.8': 'high' };

/** What a bot does on a warning (`BotSpec.holdsOn`). */
export const POLICIES = ['letsGo', 'holdsOn'] as const;
export type Policy = (typeof POLICIES)[number];
const POLICY_NAMES: Record<Policy, string> = {
  letsGo: 'Lets go at every warning',
  holdsOn: 'Holds on when the bar fills first',
};

type Counts = readonly [attempts: number, success: number, caught: number];
type Spotted = Record<'grab' | 'pickpocket', Record<Spot, number>>;

/** One policy at one skill, reduced to counts. */
export interface PlaySummary {
  rounds: number;
  thiefPerMin: number;
  methods: Partial<Record<Method, Counts>>;
  spotted: Spotted;
  windups: Record<Windup, number>;
  trips: Record<Trip, TripTally>;
}

/** Policy → skill → summary. */
export type Plays = Record<Policy, Record<string, PlaySummary>>;

const sum = (xs: readonly number[]) => xs.reduce((a, x) => a + x, 0);
const record = <K extends string, V>(keys: readonly K[], f: (k: K) => V) =>
  Object.fromEntries(keys.map((k) => [k, f(k)])) as Record<K, V>;

export function summarize(run: HarnessRun): PlaySummary {
  const methods: PlaySummary['methods'] = {};
  for (const m of METHODS) {
    const of = (k: 'attempts' | 'success' | 'caught') =>
      sum(run.players.map((p) => p.methods[m][k]));
    if (of('attempts') > 0) methods[m] = [of('attempts'), of('success'), of('caught')];
  }
  return {
    rounds: run.rounds.length,
    thiefPerMin: buildReport(run).fees.thiefPerMin,
    methods,
    spotted: record(['grab', 'pickpocket'], (k) =>
      record(SPOTS, (h) => sum(run.players.map((p) => p.detail.spotted[k][h]))),
    ),
    windups: record(WINDUPS, (k) => sum(run.rounds.map((r) => r.windups[k]))),
    trips: record(TRIPS, (k) => ({
      trips: sum(run.rounds.map((r) => r.trips[k].trips)),
      withPlayer: sum(run.rounds.map((r) => r.trips[k].withPlayer)),
    })),
  };
}

/** Success or catches differ by more than chance would give 1 time in 100 (two-proportion z-test). */
export function beyondChance(a: number, n: number, b: number, m: number): boolean {
  if (n === 0 || m === 0) return false;
  const p = (a + b) / (n + m);
  if (p === 0 || p === 1) return false;
  return Math.abs(b / m - a / n) / Math.sqrt(p * (1 - p) * (1 / n + 1 / m)) >= 2.58;
}

/** The 95% range a success rate could really have, given its sample (Wilson). */
export function range95(x: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = x / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/** Counts of a report row (a method or a family) over some summaries. */
function countsOf(plays: readonly PlaySummary[], id: MethodRowId): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const m of METHODS) {
    if (m !== id && !m.startsWith(`${id}:`)) continue;
    for (const s of plays) s.methods[m]?.forEach((x, i) => (out[i]! += x));
  }
  return out;
}

const rate = (x: number, n: number) => (n ? pct(x / n) : '–');
const label = (id: MethodRowId) => METHOD_INFO[id].label;
const plain = (id: MethodRowId) => label(id).replace(/\*\*/g, '');

/** `a → **b**`, marked when the change is beyond chance. */
function change(i: 1 | 2, was: readonly number[], now: readonly number[]): string {
  const real = beyondChance(was[i]!, was[0]!, now[i]!, now[0]!);
  const up = now[i]! / Math.max(1, now[0]!) > was[i]! / Math.max(1, was[0]!);
  return `${rate(was[i]!, was[0]!)} → **${rate(now[i]!, now[0]!)}**${real ? (up ? ' ▲' : ' ▼') : ''}`;
}

/** Steal rows with any attempt, before or after. */
const theftRows = (sides: readonly (readonly PlaySummary[])[]): MethodRowId[] =>
  ROW_ORDER.filter(
    (id) => METHOD_INFO[id].kind === 'theft' && sides.some((s) => countsOf(s, id)[0] > 0),
  );
const FAMILIES = ['counter', 'shelf', 'askWindow', 'pocket'] as const;
const FAMILY_NAMES: Record<(typeof FAMILIES)[number], string> = {
  counter: 'counter grabs',
  shelf: 'back shelf',
  askWindow: 'Ask about',
  pocket: 'pickpockets',
};

/** Catches by a shout (merchant, victim, bystander), and those with no warning while the hold ran. */
function shouts(plays: readonly PlaySummary[], kind: 'grab' | 'pickpocket') {
  const n = record(SPOTS, (h) => sum(plays.map((s) => s.spotted[kind][h])));
  const all = n.warned + n.spent + n.coin + n.unwarned;
  return { ...n, all, silent: all - n.warned };
}

/** Wind-ups a round, by kind and in all. */
function windupsPerRound(plays: readonly PlaySummary[]) {
  const rounds = Math.max(1, sum(plays.map((s) => s.rounds)));
  const by = record(WINDUPS, (k) => sum(plays.map((s) => s.windups[k])) / rounds);
  return { by, all: sum(Object.values(by)) };
}

const WINDUP_NAMES: Record<Windup, string> = {
  glance: 'Merchant glances at a customer',
  glanceBack: 'Merchant, out on a trip, glances back at his stall',
  turn: 'Merchant warns before he turns, at his stall',
  turnTrip: 'Merchant warns before he comes home from a trip',
  shopperGlance: 'Shopper glances at a pickpocket',
  shopperTurn: 'Shopper warns before it turns to a pickpocket',
  bystander: 'Bystander notices a pickpocket',
};

/** The methods over the ~70% line at any skill or over all of them, for one policy. */
export function overLine(plays: Record<string, PlaySummary>): MethodRowId[] {
  const sets = [Object.values(plays), ...Object.values(plays).map((s) => [s])];
  return ROW_ORDER.filter((id) =>
    sets.some((s) => {
      const [attempts, ok] = countsOf(s, id);
      const { kind } = METHOD_INFO[id];
      return breaksPrinciple({ kind, attempts, successRate: attempts ? ok / attempts : 0 });
    }),
  );
}

/**
 * One proposed fix per method over the line, with what its uncommitted what-if run gave (the bots that
 * hold on, all three skills). Proposals for the user: nothing here is applied.
 */
const FIXES: Partial<Record<MethodRowId, string>> = {
  'counter:serving':
    '**Advice: add 500 ms to a counter grab while he serves someone else or is out,** the reach penalty the back shelf already has. Tested on 40 matches a skill: 72% of 297 → **59% of 284**, beyond chance; all counter grabs 63 → 59%. (Without it, 60 matches a skill give 74% of 471, so it really is at or just over the line.) A shorter serving glance (2–4 s), the first idea, does nothing for bots that hold on: 73% of 158 → 73% of 163.',
  'counter:commotion':
    'The same +500 ms: 94% of 16 → 47% of 19, beyond chance but on few grabs. Nothing else needed.',
  'counter:calledAway':
    'The same +500 ms: 73% of 64 → 54% of 56, which may still be luck. Glancing back twice as often while out (1.5–3 s) did not help: 79% of 24 → 77% of 26, for 25 more head turns a round.',
  'counter:restock':
    'Leave it. Tested: trips of at most 3 s, 86% of 21 → 92% of 12, no help; the +500 ms gives 90% of 20. He now only leaves an empty counter, so this comes up about once in 17 rounds.',
  tip: 'Leave it. Only high-skill bots, which see the whole map at once, are over the line, and tipping still loses them money (−0.9 d/min). Tested: hot hands for 3 s instead of 5 s changed nothing (bots always tip within 3 s), and even 0.3 s only gave 86 → 83%.',
  pickUp:
    'Leave it. This is picking up a coin nobody else took, worth 0.1 d/min. Tested: not being able to pick up your own tossed coin cuts the pick-ups from 97 to 39 (middle skill), at 85% success.',
};

/** What greying GRAB on his way home gave (an uncommitted what-if run). */
const GREY_FIX =
  'Tested fix, not advised yet: greying GRAB from that warning until he is back removes these catches entirely (30 → 0 for bots that hold on, 20 matches a skill), but it removes the risk too: grabs while he is not facing you go 60% of 105 → 88% of 68, over the line, and stay there (86% of 132, 40 matches a skill) with the +500 ms below added. See in the playtest whether these catches feel unfair first.';

export interface FollowUp {
  now: Plays;
}

/** `runs`: policy → skill → run of the same seeds. */
export function buildFollowUp(runs: Record<Policy, ReadonlyMap<number, HarnessRun>>): FollowUp {
  return {
    now: record(POLICIES, (p) =>
      Object.fromEntries([...runs[p]].map(([k, run]) => [String(k), summarize(run)])),
    ),
  };
}

/** The section put first in the report. */
export function followUpMarkdown({ now }: FollowUp): string[] {
  const was = C5_REPORT;
  const keys = SKILLS.map(String);
  const W = record(POLICIES, (p) => keys.map((k) => was[p][k]!));
  const N = record(POLICIES, (p) => keys.map((k) => now[p][k]!));
  const allW = [...W.letsGo, ...W.holdsOn];
  const allN = [...N.letsGo, ...N.holdsOn];
  const over = ROW_ORDER.filter((id) => POLICIES.some((p) => overLine(now[p]).includes(id)));
  const cell = (s: readonly PlaySummary[], id: MethodRowId) => {
    const [n, ok] = countsOf(s, id);
    return n ? `${pct(ok / n)} of ${n}` : '–';
  };
  const silent = (s: readonly PlaySummary[]) => {
    const g = shouts(s, 'grab');
    const p = shouts(s, 'pickpocket');
    return `${rate(g.silent + p.silent, g.all + p.all)} (${g.silent + p.silent} of ${g.all + p.all})`;
  };
  const nets = (s: readonly PlaySummary[]) => r2(sum(s.map((x) => x.thiefPerMin)) / s.length);
  const up = windupsPerRound(allW);
  const un = windupsPerRound(allN);
  const g = shouts(allN, 'grab');
  const both = (pol: Policy, id: MethodRowId, i: 1 | 2) =>
    change(i, countsOf(W[pol], id), countsOf(N[pol], id));
  return [
    '## Is stealing fair now? (before and after the C5 follow-up)',
    '',
    `The C5 report's rules against today's (SPEC §11 #51: merchants and shoppers warn before they turn; #52: no restock trip while anyone is at the counter; #53: tip-off fee 3 d). 4 bots, 20 matches of 3 rounds at each of three skills (low 0.2, middle 0.5, high 0.8), so ${sum(N.letsGo.map((s) => s.rounds))} rounds per column, same seeds before and after. Two kinds of bot: one **lets go** at every warning, one **holds on** when its bar fills before he turns or looks (it judges that perfectly, so read it as a ceiling).`,
    '',
    `- **Fairer: yes.** Being caught on the spot fell for every kind of steal: ${POLICIES.map((pol) => `${pol === 'letsGo' ? 'bots that let go' : 'bots that hold on'}: ${FAMILIES.map((id) => `${FAMILY_NAMES[id]} ${both(pol, id, 2)}`).join(', ')}`).join('; ')}.`,
    `- **Near-guaranteed: no kind of steal as a whole, but some moments for a counter grab are.** Success: ${POLICIES.map((pol) => `${pol === 'letsGo' ? 'lets go' : 'holds on'}: ${FAMILIES.map((id) => `${FAMILY_NAMES[id]} ${both(pol, id, 1)}`).join(', ')}`).join('; ')}. The moments over the line are when he is busy with someone else or out (below).`,
    `- **Judging the bar pays:** a thief who always lets go nets ${nets(W.letsGo)} → **${nets(N.letsGo)}** d/min, one who holds on when the bar fills first ${nets(W.holdsOn)} → **${nets(N.holdsOn)}** d/min. That is the new skill to learn.`,
    `- **Catches with no warning while the hold ran:** ${silent(allW)} before, **${silent(allN)}** now. Nearly all of those left are grabs begun just after his warning had ended, as he comes home (below).`,
    `- **The TV shows about twice as many head turns:** ${up.all.toFixed(0)} → **${un.all.toFixed(0)}** a round with 4 players, one about every ${(BALANCE.match.roundMs / 1000 / un.all).toFixed(1)} s somewhere on the map.`,
    '',
    '**How to read these numbers:** bots know the whole market, act the instant a window opens and never look from the TV to the phone and back. Read a success rate as a ceiling for a good player, and the change more than the level.',
    '',
    '### Per method, before and after',
    '',
    ...POLICIES.flatMap((pol) => [
      `**${POLICY_NAMES[pol]}** (three skills together)`,
      '',
      table(
        ['Method', 'Attempts', 'Success', 'Caught on the spot'],
        theftRows([W[pol], N[pol]]).map((id) => {
          const a = countsOf(W[pol], id);
          const b = countsOf(N[pol], id);
          return [label(id), `${a[0]} → **${b[0]}**`, change(1, a, b), change(2, a, b)];
        }),
      ),
      '',
    ]),
    '_Before → **now**; the rest were let go, or cancelled because the shelf closed or the victim moved off. ▲ ▼ = a change beyond chance (less than 1 in 100 by luck); unmarked changes may be luck. "Before" is the C5 rules with these same bots, both policies._',
    '',
    '**By skill** (success / caught on the spot, now)',
    '',
    table(
      [
        'Method',
        ...POLICIES.flatMap((pol) =>
          keys.map((k) => `${pol === 'letsGo' ? 'Lets go' : 'Holds on'}, ${SKILL_NAMES[k]}`),
        ),
      ],
      FAMILIES.map((id) => [
        label(id),
        ...POLICIES.flatMap((pol) =>
          keys.map((k) => {
            const [n, ok, caught] = countsOf([now[pol][k]!], id);
            return `${rate(ok, n)} / ${rate(caught, n)} of ${n}`;
          }),
        ),
      ]),
    ),
    '',
    `Thief net earnings (mean of the three skills): lets go ${nets(W.letsGo)} → **${nets(N.letsGo)}** d/min, holds on ${nets(W.holdsOn)} → **${nets(N.holdsOn)}** d/min.`,
    '',
    '### Catches with no warning',
    '',
    'Holds ended by a shout (merchant, victim or bystander), both policies together, by whether the one who shouted gave a wind-up while the hold ran.',
    '',
    table(
      ['Caught', 'Grabs', 'Pickpockets'],
      (
        [
          ['all', 'By a shout'],
          ['warned', 'Warned, and held on or let go too late'],
          ['spent', 'He had warned just before the grab began'],
          ['coin', 'The victim turned to a coin it was picking up'],
          ['unwarned', 'No warning at all'],
        ] as const
      ).map(([k, name]) => [
        name,
        ...(['grab', 'pickpocket'] as const).map(
          (kind) => `${shouts(allW, kind)[k]} → **${shouts(allN, kind)[k]}**`,
        ),
      ]),
    ),
    '',
    `- **Just after his warning (${g.spent} grabs):** he warns once a trip, before he starts home, and that one warning covers him until he is back at his counter (§6.6). A grab begun in those last seconds has a live GRAB on the phone and no head turn on the TV, and he catches it as he turns in. The rule works as written, but to a player it looks like a catch with no warning. ${GREY_FIX}`,
    '- **The coin:** a shopper picking up a coin never glances (§6.8), so the one turn it makes to face the coin can still catch without a warning. Rare enough to leave.',
    '- Not counted here: a guard or another player taking the thief mid-hold.',
    '',
    '### Methods over about 70%, and one fix each',
    '',
    `Over the line for either policy, at any one skill or over the three together, with at least ${FLAG_MIN_ATTEMPTS} attempts. The line is judged on the bots that hold on: people learn that quickly. **Likely range** = where the true rate lies 19 times in 20, given the sample.`,
    '',
    table(
      [
        'Method',
        'Lets go, all',
        ...keys.map((k) => `Holds on, ${SKILL_NAMES[k]}`),
        'Holds on, all',
        'Likely range',
      ],
      over.map((id) => {
        const [n, ok] = countsOf(N.holdsOn, id);
        const [lo, hi] = range95(ok, n);
        return [
          label(id),
          cell(N.letsGo, id),
          ...keys.map((k) => cell([now.holdsOn[k]!], id)),
          cell(N.holdsOn, id),
          n ? `${pct(lo)}–${pct(hi)}` : '–',
        ];
      }),
    ),
    '',
    `Nothing is applied (line: ${pct(FLAG_SUCCESS)}).`,
    '',
    ...over.map(
      (id) =>
        `- **${plain(id)}:** ${FIXES[id] ?? 'New over the line in this run: no fix tested yet.'}`,
    ),
    '',
    '### Warnings on the TV',
    '',
    `Wind-ups (a head turn with the swoosh) in one round, 4 players, mean over ${sum(allN.map((s) => s.rounds))} rounds:`,
    '',
    table(
      ['Wind-up', 'Before', 'Now'],
      [
        ...WINDUPS.map((k) => [WINDUP_NAMES[k], up.by[k].toFixed(1), un.by[k].toFixed(1)]),
        ['**All**', `**${up.all.toFixed(1)}**`, `**${un.all.toFixed(1)}**`],
      ],
    ),
    '',
    `With 8 players a trial of 15 rounds (bots that let go, middle skill) gave about 156 a round, one every 1.3 s. Warnings run whether or not anyone is stealing, so they give nobody away (§6.11), and each plays the swoosh. Whether that is too busy is for the playtest and the audio check.`,
    '',
    `**Restock trips (§11 #52):** he set off with a player at his counter on ${sum(allW.map((s) => s.trips.restock.withPlayer))} of ${sum(allW.map((s) => s.trips.restock.trips))} trips before, ${sum(allN.map((s) => s.trips.restock.withPlayer))} of ${sum(allN.map((s) => s.trips.restock.trips))} now.`,
    '',
  ];
}
