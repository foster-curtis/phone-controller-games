// Economy balance report (SPEC §7 fee rule, §12.9; BUILD_PLAN TF17): turns a `HarnessRun` into numbers
// for the user's C4 checkpoint, as JSON and Markdown: earnings per minute by action, catch rate by
// catcher type, escape rate, haul percentiles, the Gini of match totals, activations and guards over
// time, and the §7 fee rule applied (tip fee ≈ 15–20 s of thief earnings, the wrong-grab penalty a bit
// higher, the pickpocket amount in the same range) with its inputs shown. A report, not a gate: it
// proposes values and changes none. Pure: the same run gives the same report.
import { balance as BALANCE } from '../../../content/balance';
import type { Balance } from '../../../content/types';
import { ACTIONS, CATCHERS, type Action, type HarnessRun, type PlayerRound } from './harness';
import { steals } from './spec';
import { BOT_TUNING } from './tuning';

/** The §7 fee rule's window: the tip fee is about 15–20 s of a thief's earnings. */
export const FEE_WINDOW_S: readonly [number, number] = [15, 20];

export interface FeeProposal {
  /** Net thief earnings per minute (the rule's input). */
  thiefPerMin: number;
  /** Gross (grabs + pickpocket takes) per minute, for reference. */
  thiefGrossPerMin: number;
  thiefSamples: number;
  feeWindow: [number, number];
  tipFee: { current: number; proposed: number };
  wrongGrab: { current: number; proposed: number };
  pickpocket: {
    current: [number, number];
    proposed: [number, number];
    /** Low-weighted median and mean of the proposed range (SPEC §6.4 roll, skew 2). */
    median: number;
    mean: number;
  };
}

type Pct = Record<'p10' | 'p25' | 'p50' | 'p75' | 'p90' | 'min' | 'max' | 'mean', number>;

export interface EconomyReport {
  config: HarnessRun['config'] & { botTuning: typeof BOT_TUNING };
  fees: FeeProposal;
  /** Mean denarii per player per minute of play, by action; `all` and per bot preset. */
  earningsPerMin: Record<string, Record<Action | 'haul', number>>;
  holds: Record<'grab' | 'pickpocket', { started: number; complete: number; caught: number }>;
  catches: {
    attempts: number;
    byCatcher: Record<string, { catches: number; perRound: number; ofAttempts: number }>;
  };
  chases: Record<
    'spot' | 'alert',
    { started: number; escaped: number; caught: number; escapeRate: number }
  >;
  tips: { sent: number; landed: number; landRate: number; feesPaid: number; cutsEarned: number };
  inPerson: { right: number; wrong: number };
  hauls: { round: Record<string, Pct>; match: Pct };
  gini: { mean: number; min: number; max: number; perSeed: number[] };
  /** Per round number: [seconds, mean activations, mean guards]. */
  series: Record<string, [number, number, number][]>;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: readonly number[]) => (xs.length ? sum(xs) / xs.length : 0);

/** Nearest-rank percentiles of `xs`. */
export function percentiles(xs: readonly number[]): Pct {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p: number) => (s.length ? s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)]! : 0);
  return {
    p10: at(10),
    p25: at(25),
    p50: at(50),
    p75: at(75),
    p90: at(90),
    min: s[0] ?? 0,
    max: s[s.length - 1] ?? 0,
    mean: r2(mean(s)),
  };
}

/** Gini coefficient of non-negative values (0 = equal, → 1 = one takes all). */
export function gini(xs: readonly number[]): number {
  const m = mean(xs);
  if (xs.length === 0 || m <= 0) return 0;
  let d = 0;
  for (const a of xs) for (const b of xs) d += Math.abs(a - b);
  return d / (2 * xs.length * xs.length * m);
}

/** The §7 rule (decided): tip fee ≈ 15–20 s of thief earnings; wrong grab a bit higher; pickpocket same. */
export function proposeFees(
  thiefPerMin: number,
  thiefGrossPerMin: number,
  samples: number,
  b: Pick<Balance, 'tip' | 'catch' | 'pickpocket' | 'luck'> = BALANCE,
): FeeProposal {
  const [lo, hi] = FEE_WINDOW_S;
  const mid = (lo + hi) / 2;
  const fee = Math.max(1, Math.round((thiefPerMin * mid) / 60));
  // "A bit higher": the current sheet's margin (12 over 10, +20%), at least 1 d.
  const margin = b.catch.wrongGrabPenalty / b.tip.fee - 1;
  const wrong = fee + Math.max(1, Math.round(fee * margin));
  // "In the same range": the current 8–20 d scaled with the fee, keeping its shape.
  const k = fee / b.tip.fee;
  const [pmin, pmax] = b.pickpocket.amount;
  const min = Math.max(1, Math.round(pmin * k));
  const max = Math.max(min + 1, Math.round(pmax * k));
  const skew = b.luck.skew;
  return {
    thiefPerMin: r2(thiefPerMin),
    thiefGrossPerMin: r2(thiefGrossPerMin),
    thiefSamples: samples,
    feeWindow: [r2((thiefPerMin * lo) / 60), r2((thiefPerMin * hi) / 60)],
    tipFee: { current: b.tip.fee, proposed: fee },
    wrongGrab: { current: b.catch.wrongGrabPenalty, proposed: wrong },
    pickpocket: {
      current: [pmin, pmax],
      proposed: [min, max],
      median: r2(min + (max - min) * Math.pow(0.5, skew)),
      mean: r2(min + (max - min) / (skew + 1)),
    },
  };
}

export function buildReport(run: HarnessRun): EconomyReport {
  const minutes = run.config.roundMs / 60_000;
  const groups = new Map<string, PlayerRound[]>([['all', run.players]]);
  for (const p of run.players) {
    const g = groups.get(p.bot) ?? [];
    g.push(p);
    groups.set(p.bot, g);
  }
  const earningsPerMin: EconomyReport['earningsPerMin'] = {};
  for (const [name, ps] of groups) {
    const row = {} as Record<Action | 'haul', number>;
    for (const a of ACTIONS) row[a] = r2(mean(ps.map((p) => p.money[a] / minutes)));
    row.haul = r2(mean(ps.map((p) => p.haul / minutes)));
    earningsPerMin[name] = row;
  }

  // The rule's thief: bots that steal; net = grabs + takes − tosses − pots lost.
  const thieves = run.players.filter((p) =>
    steals(run.config.bots.find((s) => s.id === p.bot)!.weights),
  );
  const net = (p: PlayerRound) => p.money.grab + p.money.pickpocket + p.money.toss + p.money.caught;
  const thiefPerMin = mean(thieves.map((p) => net(p) / minutes));
  const grossPerMin = mean(thieves.map((p) => (p.money.grab + p.money.pickpocket) / minutes));
  const fees = proposeFees(thiefPerMin, grossPerMin, thieves.length);

  const holds = {
    grab: { started: 0, complete: 0, caught: 0 },
    pickpocket: { started: 0, complete: 0, caught: 0 },
  };
  for (const p of run.players)
    for (const k of ['grab', 'pickpocket'] as const) {
      holds[k].started += p.holds[k].started;
      holds[k].complete += p.holds[k].complete;
      holds[k].caught += p.holds[k].caught;
    }

  const attempts = sum(run.rounds.map((r) => r.attempts));
  const byCatcher: EconomyReport['catches']['byCatcher'] = {};
  for (const c of CATCHERS) {
    const n = sum(run.rounds.map((r) => r.catches[c]));
    byCatcher[c] = {
      catches: n,
      perRound: r2(n / Math.max(1, run.rounds.length)),
      ofAttempts: r2(attempts ? n / attempts : 0),
    };
  }

  const chases = {} as EconomyReport['chases'];
  for (const k of ['spot', 'alert'] as const) {
    const started = sum(run.rounds.map((r) => r.chases[k].started));
    const escaped = sum(run.rounds.map((r) => r.chases[k].escaped));
    const caught = sum(run.rounds.map((r) => r.chases[k].caught));
    chases[k] = { started, escaped, caught, escapeRate: r2(started ? escaped / started : 0) };
  }

  const sent = sum(run.players.map((p) => p.tips.sent));
  const landed = sum(run.players.map((p) => p.tips.landed));
  const tips = {
    sent,
    landed,
    landRate: r2(sent ? landed / sent : 0),
    feesPaid: sum(run.players.map((p) => p.tips.fees)),
    cutsEarned: sum(run.players.map((p) => p.tips.cuts)),
  };
  const inPerson = {
    right: sum(run.players.map((p) => p.grabs.right)),
    wrong: sum(run.players.map((p) => p.grabs.wrong)),
  };

  const roundHauls: Record<string, Pct> = {};
  for (const [name, ps] of groups) roundHauls[name] = percentiles(ps.map((p) => p.haul));
  // Match totals per (seed, player); Gini on totals + 3 starting purses, which is never negative
  // (a round's haul is at least −startPurse: the bag never goes below 0, items count at full value).
  const totals = new Map<string, number>();
  for (const p of run.players) {
    const key = `${p.seed}:${p.player}`;
    totals.set(key, (totals.get(key) ?? 0) + p.haul);
  }
  const shift = run.config.rounds * BALANCE.match.startPurse;
  const perSeed = run.config.seeds.map((seed) =>
    r2(
      gini(
        [...totals.entries()]
          .filter(([k]) => k.startsWith(`${seed}:`))
          .map(([, v]) => Math.max(0, v + shift)),
      ),
    ),
  );

  const series: EconomyReport['series'] = {};
  for (let round = 1; round <= run.config.rounds; round++) {
    const rs = run.rounds.filter((r) => r.round === round);
    const n = Math.min(...rs.map((r) => r.series.length));
    const rows: [number, number, number][] = [];
    for (let i = 0; i < n; i++)
      rows.push([
        rs[0]!.series[i]![0],
        r2(mean(rs.map((r) => r.series[i]![1]))),
        r2(mean(rs.map((r) => r.series[i]![2]))),
      ]);
    series[`round${round}`] = rows;
  }

  return {
    config: { ...run.config, botTuning: BOT_TUNING },
    fees,
    earningsPerMin,
    holds,
    catches: { attempts, byCatcher },
    chases,
    tips,
    inPerson,
    hauls: { round: roundHauls, match: percentiles([...totals.values()]) },
    gini: {
      mean: r2(mean(perSeed)),
      min: perSeed.length ? Math.min(...perSeed) : 0,
      max: perSeed.length ? Math.max(...perSeed) : 0,
      perSeed,
    },
    series,
  };
}

// ---- Markdown --------------------------------------------------------------------------------

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A Markdown table; `align` has one `l` or `r` per column (default: first left, rest right). */
const table = (
  head: readonly string[],
  rows: readonly (readonly (string | number)[])[],
  align = `l${'r'.repeat(head.length - 1)}`,
) =>
  [
    `| ${head.join(' | ')} |`,
    `|${head.map((_, i) => (align[i] === 'r' ? '--:' : '---')).join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

const ACTION_NOTES: Record<Action | 'haul', string> = {
  grab: 'stall grabs at full item value',
  pickpocket: 'pickpocket takes',
  trade: 'sale price − item value',
  toss: 'coin tosses',
  tip: 'tipper cuts − tip fees',
  catch: 'in-person pots − wrong-grab penalties',
  caught: 'pots lost when caught',
  robbed: "lost to other players' pickpockets",
  other: 'grabs handed back inside the catch grace',
  haul: '**round haul** (sum of the above)',
};

const CATCHER_NOTES: Record<string, string> = {
  merchant: 'merchant glance (stops the grab, alert)',
  npc: 'NPC victim glance (stops the pickpocket, alert)',
  player: 'in-person Catch! (right grabs)',
  guardTip: 'guard, landed tip-off',
  guardSpot: 'guard, own spot and chase',
  guardAlert: "guard, chase after a merchant's or NPC's shout",
};

export function reportMarkdown(rep: EconomyReport, command: string): string {
  const c = rep.config;
  const f = rep.fees;
  const groups = Object.keys(rep.earningsPerMin);
  const out: string[] = [];
  out.push(
    "# Thieves' Forum economy report",
    '',
    '_Generated by the TF17 economy harness (SPEC §12.9). A report, not a gate: it proposes §7 values for',
    'the user at checkpoint C4 and changes none. Regenerate with:_',
    '',
    '```sh',
    command,
    '```',
    '',
    '## Config',
    '',
    `- Players: ${c.players}; matches (seeds): ${c.seeds.length} (${c.seeds[0]}–${c.seeds[c.seeds.length - 1]}); rounds per match: ${c.rounds}; round length: ${c.roundMs / 1000} s of play.`,
    `- Bots (cycled over the player slots), skill and strategy weights (grab, pickpocket, trade, toss, tip, catch):`,
    '',
    table(
      ['Slot', 'Bot', 'Skill', 'grab', 'pickpocket', 'trade', 'toss', 'tip', 'catch'],
      c.bots.map((s, i) => [
        i + 1,
        s.id,
        s.skill,
        s.weights.grab,
        s.weights.pickpocket,
        s.weights.trade,
        s.weights.toss,
        s.weights.tip,
        s.weights.catch,
      ]),
      'llrrrrrrr',
    ),
    '',
    `- Bot model (\`src/host/sim/bots/tuning.ts\`): wind-up reaction ${BOT_TUNING.reactMs.max}–${BOT_TUNING.reactMs.min} ms from skill 0 to 1 (± ${BOT_TUNING.reactJitterMs} ms; wind-ups are ${BALANCE.merchants.windupMs} ms); a grab is noticed on the TV with chance ${BOT_TUNING.noticeGrab.base} + ${BOT_TUNING.noticeGrab.perSkill} × skill, a pickpocket ${BOT_TUNING.noticePocket.base} + ${BOT_TUNING.noticePocket.perSkill} × skill; a wrong suspicion ${BOT_TUNING.falseSuspectPerS}/s × (1 − skill); Catch! only within ${BOT_TUNING.catchRange} tiles, else Tip guard.`,
    '',
    '## §7 fee rule applied',
    '',
    'The rule (SPEC §7, decided): tip fee ≈ 15–20 s of thief earnings, the wrong-grab penalty a bit higher,',
    'the pickpocket amount in the same range.',
    '',
    table(
      ['Input / output', 'Value'],
      [
        [
          'Net thief earnings per minute (grabs + pickpocket takes − tosses − pots lost; mean over stealing bots)',
          `${f.thiefPerMin} d/min`,
        ],
        ['Gross thief earnings per minute (grabs + takes)', `${f.thiefGrossPerMin} d/min`],
        ['Samples (stealing bot × round)', f.thiefSamples],
        [
          `${FEE_WINDOW_S[0]}–${FEE_WINDOW_S[1]} s of net earnings`,
          `${f.feeWindow[0]}–${f.feeWindow[1]} d`,
        ],
        [
          '**Proposed tip fee** (17.5 s, rounded)',
          `**${f.tipFee.proposed} d** (now ${f.tipFee.current} d)`,
        ],
        [
          '**Proposed wrong-grab penalty** (fee + the current +20% margin, ≥ 1 d)',
          `**${f.wrongGrab.proposed} d** (now ${f.wrongGrab.current} d)`,
        ],
        [
          '**Proposed pickpocket amount** (current range × proposed fee ÷ current fee)',
          `**${f.pickpocket.proposed[0]}–${f.pickpocket.proposed[1]} d** (now ${f.pickpocket.current[0]}–${f.pickpocket.current[1]} d); low-weighted median ${f.pickpocket.median} d, mean ${f.pickpocket.mean} d`,
        ],
      ],
      'll',
    ),
    '',
    '## Earnings per minute by action',
    '',
    'Mean denarii per player per minute of play (a negative number is a cost).',
    '',
    table(
      ['Action', ...groups, 'What'],
      [...ACTIONS, 'haul' as const].map((a) => [
        a,
        ...groups.map((g) => rep.earningsPerMin[g]![a]),
        ACTION_NOTES[a],
      ]),
      `l${'r'.repeat(groups.length)}l`,
    ),
    '',
    '## Catch rate by catcher type',
    '',
    `Steal holds started by players: ${rep.catches.attempts}. Rate = catches ÷ steal holds started.`,
    '',
    table(
      ['Catcher', 'Catches', 'Per round', 'Rate', 'What'],
      CATCHERS.map((k) => {
        const x = rep.catches.byCatcher[k]!;
        return [k, x.catches, x.perRound, pct(x.ofAttempts), CATCHER_NOTES[k]!];
      }),
      'lrrrl',
    ),
    '',
    'Steal holds by kind:',
    '',
    table(
      ['Hold', 'Started', 'Completed', 'Caught mid-hold', 'Let go / cancelled'],
      (['grab', 'pickpocket'] as const).map((k) => {
        const h = rep.holds[k];
        const s = Math.max(1, h.started);
        return [
          k,
          h.started,
          `${h.complete} (${pct(h.complete / s)})`,
          `${h.caught} (${pct(h.caught / s)})`,
          `${h.started - h.complete - h.caught} (${pct((h.started - h.complete - h.caught) / s)})`,
        ];
      }),
    ),
    '',
    `Tip-offs: ${rep.tips.sent} sent, ${rep.tips.landed} landed (${pct(rep.tips.landRate)}); fees paid ${rep.tips.feesPaid} d, cuts earned ${rep.tips.cutsEarned} d. In-person grabs: ${rep.inPerson.right} right, ${rep.inPerson.wrong} wrong.`,
    '',
    '## Escape rate',
    '',
    'A chase starts when a guard first chases a thief and ends when none does: escaped (out of sight',
    `${BALANCE.guards.escapeMs / 1000} s) or caught.`,
    '',
    table(
      ['Chase after', 'Started', 'Escaped', 'Caught', 'Escape rate'],
      (['spot', 'alert'] as const).map((k) => {
        const x = rep.chases[k];
        return [
          k === 'spot' ? 'guard spot' : 'merchant/NPC shout',
          x.started,
          x.escaped,
          x.caught,
          pct(x.escapeRate),
        ];
      }),
    ),
    '',
    '## Haul percentiles',
    '',
    'Round hauls (end bag + pack value − starting purse), per player-round:',
    '',
    table(
      ['Bot', 'p10', 'p25', 'p50', 'p75', 'p90', 'min', 'max', 'mean'],
      groups.map((g) => {
        const p = rep.hauls.round[g]!;
        return [g, p.p10, p.p25, p.p50, p.p75, p.p90, p.min, p.max, p.mean];
      }),
    ),
    '',
    'Match totals (sum of the round hauls), per player-match:',
    '',
    table(
      ['', 'p10', 'p25', 'p50', 'p75', 'p90', 'min', 'max', 'mean'],
      [
        [
          'all',
          rep.hauls.match.p10,
          rep.hauls.match.p25,
          rep.hauls.match.p50,
          rep.hauls.match.p75,
          rep.hauls.match.p90,
          rep.hauls.match.min,
          rep.hauls.match.max,
          rep.hauls.match.mean,
        ],
      ],
    ),
    '',
    '## Gini of match totals',
    '',
    `Per match, over the players' totals plus ${c.rounds} starting purses (never negative). Mean **${rep.gini.mean}**, min ${rep.gini.min}, max ${rep.gini.max} across ${c.seeds.length} matches.`,
    '',
    '## Activations and guards over time',
    '',
    'Mean over matches, by round (starting guards differ by round, SPEC §6.12): activations so far / guards on the map.',
    '',
  );
  const keys = Object.keys(rep.series);
  const len = Math.max(0, ...keys.map((k) => rep.series[k]!.length));
  const rows: (string | number)[][] = [];
  for (let i = 0; i < len; i++) {
    const t = keys.map((k) => rep.series[k]![i]?.[0]).find((x) => x !== undefined) ?? 0;
    rows.push([
      t,
      ...keys.map((k) => {
        const s = rep.series[k]![i];
        return s ? `${s[1]} / ${s[2]}` : '';
      }),
    ]);
  }
  out.push(table(['Play s', ...keys.map((k) => k.replace('round', 'Round '))], rows), '');
  out.push(...notes(rep));
  return out.join('\n');
}

/** What the numbers point at, for the C4 read (generated from the run, so they track its data). */
function notes(rep: EconomyReport): string[] {
  const g = rep.holds.grab;
  const p = rep.holds.pickpocket;
  const m = rep.catches.byCatcher.merchant!;
  const t = rep.tips;
  return [
    '## Notes for C4',
    '',
    `- **Merchant glances caught ${m.catches} of ${g.started} grabs (${pct(g.started ? m.catches / g.started : 0)}).** A merchant never glances at the customer he is facing unless they are already grabbing, and re-rolls his ${BALANCE.merchants.glanceIntervalMs[0] / 1000}–${BALANCE.merchants.glanceIntervalMs[1] / 1000} s timer when nobody at his counter is a target (SPEC §6.6), so a lone customer he is serving rarely sees a wind-up start mid-grab. Grab income is therefore close to the bots' walking speed, not to the merchant's risk; worth a look before the fees are set.`,
    `- **Tip-offs returned ${t.cutsEarned} d for ${t.feesPaid} d of fees** (${t.landed} of ${t.sent} landed). The tipper's ${BALANCE.tip.share * 100}% of a ${BALANCE.catch.potShare * 100}% pot is about ${Math.round(BALANCE.tip.share * BALANCE.catch.potShare * 1000) / 10}% of the thief's bag, and thieves carry their loot as items (pots come from the bag only, SPEC §6.13), so a landed tip rarely repays even a lowered fee.`,
    `- **Pickpocket holds completed ${pct(p.started ? p.complete / p.started : 0)} of the time** (${p.complete} of ${p.started}); most cancel because the mark walks out of reach inside the ${BALANCE.pickpocket.holdMs / 1000} s hold. The take matters less than how often a hold lands.`,
    '',
  ];
}
