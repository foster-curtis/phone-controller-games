// Economy balance report (SPEC §7 fee rule, §12.9; BUILD_PLAN TF17): turns a `HarnessRun` into numbers
// for the user's C4 checkpoint, as JSON and Markdown: earnings per minute by action, catch rate by
// catcher type, escape rate, haul percentiles, the Gini of match totals, activations and guards over
// time, and the §7 fee rule applied (tip fee ≈ 15–20 s of thief earnings, the wrong-grab penalty a bit
// higher, the pickpocket amount in the same range) with its inputs shown. TF17-fix-1 (C4, SPEC §6
// principle "risk pays", §11 #45): every earning method's attempts, success rate, coins per success and
// per minute, a flag on any non-legal method that succeeds more than ~70% of the time with a proposed
// fix, the §7 proposals against the first report's and the current values, and what changed since the
// first report. TF17-fix-2 (C4 second report, §11 #47): the Ask about window grab (no safe grab), the
// rule's verdict on the applied values, and what changed since the second report. TF17-fix-3 (C4 third
// pass, §11 #48): what changed since the third report, a breakdown of pickpocketing and Catch! (why
// their numbers fell at the third report), and the user's decision to keep the fees until C5. A report,
// not a gate: it proposes values and changes none. Pure: the same run gives the same report.
import { balance as BALANCE } from '../../../content/balance';
import type { Balance } from '../../../content/types';
import {
  ACTIONS,
  CATCHERS,
  METHODS,
  type Action,
  type HarnessRun,
  type Method,
  type MethodTally,
  type PlayerRound,
} from './harness';
import { steals } from './spec';
import { BOT_TUNING } from './tuning';

/** The §7 fee rule's window: the tip fee is about 15–20 s of a thief's earnings. */
export const FEE_WINDOW_S: readonly [number, number] = [15, 20];

/** SPEC §6 principle (§11 #45): a non-legal method that succeeds more often than this is flagged. */
export const FLAG_SUCCESS = 0.7;
/** Methods tried fewer times than this aren't judged (too few attempts to tell). */
export const FLAG_MIN_ATTEMPTS = 10;

/**
 * The first report (TF17, 270 s rounds, pre-C4 rules and bots), for "what changed" and the §7
 * comparison. Copied from that report's numbers.
 */
export const FIRST_REPORT = {
  roundS: 270,
  thiefPerMin: 19.88,
  proposed: { tipFee: 6, wrongGrab: 7, pickpocket: [5, 12] as [number, number] },
  attempts: 1354,
  catches: { merchant: 1, npc: 8, player: 13, guardTip: 116, guardSpot: 36, guardAlert: 4 },
  grab: { started: 1034, complete: 982, caught: 8 },
  pickpocket: { started: 320, complete: 57, caught: 15 },
  tips: { sent: 196, landed: 129 },
} as const;

/**
 * The second report (TF17-fix-1: C4 rules, 210 s rounds, the old §7 values, Ask about's safe grab),
 * for "since the second report" and the §7 comparison. Copied from that report: success rate and
 * d/min per method row (its "Ask about safe grab" row under `askWindow`).
 */
export const SECOND_REPORT = {
  thiefPerMin: 16.75,
  proposed: { tipFee: 5, wrongGrab: 6, pickpocket: [4, 10] as [number, number] },
  methods: {
    counter: [0.67, 1.15],
    'counter:serving': [0.79, 0.23],
    'counter:backTurned': [0.68, 0.71],
    'counter:notFacing': [0.6, 0.14],
    'counter:commotion': [1, 0.03],
    'counter:restock': [0.4, -0.03],
    'counter:calledAway': [0.72, 0.09],
    'counter:faced': [0, -0.02],
    shelf: [0.41, 8.2],
    'shelf:serving': [0.41, 6.16],
    'shelf:commotion': [0.67, 0.55],
    'shelf:restock': [0.25, 0.27],
    'shelf:calledAway': [0.41, 1.21],
    askWindow: [0.97, 1.59],
    pocket: [0.46, 1.77],
    'pocket:walking': [0.47, 1.16],
    'pocket:standing': [0.28, 0.15],
    'pocket:coin': [0.53, 0.23],
    'pocket:player': [0.55, 0.24],
    tip: [0.68, -1.74],
    catch: [0.25, 0],
    pickUp: [0.93, 0.13],
    legal: [1, 1.75],
  } as Record<string, readonly [number, number]>,
} as const;

/**
 * The third report (TF17-fix-2: the §11 #47 rules and values, a fixed 3 s Ask about turn-back, grab
 * base 500 ms), for "since the third report" and the §7 comparison. Copied from that report: success
 * rate and d/min per method row.
 */
export const THIRD_REPORT = {
  thiefPerMin: 13.7,
  proposed: { tipFee: 4, wrongGrab: 5, pickpocket: [3, 8] as [number, number] },
  methods: {
    counter: [0.73, 1.27],
    'counter:serving': [0.65, 0.23],
    'counter:backTurned': [0.84, 0.87],
    'counter:notFacing': [0.62, 0.12],
    'counter:commotion': [1, 0.02],
    'counter:restock': [0.33, 0.01],
    'counter:calledAway': [0.63, 0.03],
    'counter:faced': [0, 0],
    shelf: [0.41, 7.42],
    'shelf:serving': [0.43, 5.4],
    'shelf:commotion': [0.5, 0.35],
    'shelf:restock': [0.36, 0.57],
    'shelf:calledAway': [0.35, 1.1],
    askWindow: [0.91, 1.59],
    pocket: [0.45, 0.13],
    'pocket:walking': [0.45, 0.04],
    'pocket:standing': [0.41, 0.03],
    'pocket:coin': [0.52, 0.06],
    'pocket:player': [0.46, 0.01],
    tip: [0.66, -1.48],
    catch: [0.06, -0.06],
    pickUp: [0.93, 0.14],
    legal: [1, 1.43],
  } as Record<string, readonly [number, number]>,
} as const;

/** The pickpocket and Catch! breakdown (TF17-fix-3): one column of the "looked into" tables. */
export interface Breakdown {
  pocket: {
    attempts: number;
    successRate: number;
    /** Completed holds that took coins: from NPCs, from players. */
    npcTakes: number;
    playerTakes: number;
    coins: number;
    avgTake: number;
    /** Pots lost while a pickpocket was the thief's latest steal (booked to it), and their coins. */
    pots: number;
    potCoins: number;
    /** The part of those coins in proportion to what pickpocketing had brought in that round. */
    proRata: number;
    /** The method table's d/min, and the same with only the pro-rata part of the pots. */
    perMin: number;
    proRataPerMin: number;
  };
  catch: {
    attempts: number;
    right: number;
    /** On a player whose steal hold had ended in the last 5 s; mean ms since it ended. */
    late: number;
    lateMs: number;
    /** On a player with no steal in the last 5 s. */
    innocent: number;
    /** On a shopper: the nearest character in reach was an NPC. */
    npc: number;
  };
}

/**
 * The second and third reports' breakdowns, from the same harness and seeds rerun on those commits
 * (TF17-fix-1 `1c019da`, TF17-fix-2 `a24112c`) with the TF17-fix-3 tallies; their method rows match
 * the published reports.
 */
export const EARLIER_BREAKDOWNS: Record<'second' | 'third', Breakdown> = {
  second: {
    pocket: {
      attempts: 529,
      successRate: 0.46,
      npcTakes: 207,
      playerTakes: 30,
      coins: 2573,
      avgTake: 10.86,
      pots: 119,
      potCoins: 1084,
      proRata: 527,
      perMin: 1.77,
      proRataPerMin: 2.43,
    },
    catch: { attempts: 20, right: 5, late: 4, lateMs: 800, innocent: 3, npc: 8 },
  },
  third: {
    pocket: {
      attempts: 467,
      successRate: 0.45,
      npcTakes: 179,
      playerTakes: 25,
      coins: 1145,
      avgTake: 5.61,
      pots: 152,
      potCoins: 1035,
      proRata: 480,
      perMin: 0.13,
      proRataPerMin: 0.79,
    },
    catch: { attempts: 16, right: 1, late: 2, lateMs: 1425, innocent: 1, npc: 12 },
  },
};

/** `find`: picking coins up off the ground; not theft, but not buying and reselling either. */
export type MethodKind = 'theft' | 'find' | 'tip' | 'catch' | 'legal';
/** A method, or a family total (all counter grabs, all back-shelf grabs, all pickpockets). */
export type MethodRowId = Method | 'counter' | 'shelf' | 'pocket';

export interface MethodRow {
  id: MethodRowId;
  label: string;
  kind: MethodKind;
  /** A family total over its methods. */
  total: boolean;
  attempts: number;
  successRate: number;
  /** Caught on the spot (merchant or NPC sight, glance, bystander). */
  caughtRate: number;
  /** Mean coins per success (item value, take, cut or pot, sale margin). */
  perSuccess: number;
  /** Coins lost to it: pots lost after its steals, tip fees, wrong-grab penalties. */
  lost: number;
  /** (gained − lost) per player-minute of play. */
  perMin: number;
  flagged: boolean;
  fix: string | null;
}

const METHOD_INFO: Record<MethodRowId, { label: string; kind: MethodKind }> = {
  counter: { label: '**Counter grab (all windows)**', kind: 'theft' },
  'counter:serving': { label: 'counter, he serves another customer', kind: 'theft' },
  'counter:backTurned': { label: 'counter, his back turned at the shelf', kind: 'theft' },
  'counter:notFacing': { label: 'counter, at the counter not facing you', kind: 'theft' },
  'counter:commotion': { label: 'counter, he stepped out (commotion)', kind: 'theft' },
  'counter:restock': { label: 'counter, he is on a restock trip', kind: 'theft' },
  'counter:calledAway': { label: 'counter, called away (NPC, guard)', kind: 'theft' },
  'counter:faced': { label: 'counter, in his front arc (a misread)', kind: 'theft' },
  shelf: { label: '**Back-shelf grab (all windows)**', kind: 'theft' },
  'shelf:serving': { label: 'back shelf, he serves another customer', kind: 'theft' },
  'shelf:commotion': { label: 'back shelf, he stepped out (commotion)', kind: 'theft' },
  'shelf:restock': { label: 'back shelf, he is on a restock trip', kind: 'theft' },
  'shelf:calledAway': { label: 'back shelf, called away (NPC, guard)', kind: 'theft' },
  askWindow: { label: '**Ask about window grab**', kind: 'theft' },
  pocket: { label: '**Pickpocket (all victims)**', kind: 'theft' },
  'pocket:walking': { label: 'pickpocket, walking NPC (walk with it)', kind: 'theft' },
  'pocket:standing': { label: 'pickpocket, standing NPC', kind: 'theft' },
  'pocket:coin': { label: 'pickpocket, coin-distracted NPC', kind: 'theft' },
  'pocket:player': { label: 'pickpocket, a player', kind: 'theft' },
  tip: { label: '**Tip-off** (cut − fee)', kind: 'tip' },
  catch: { label: '**Catch!** (pot − penalty)', kind: 'catch' },
  pickUp: { label: '**Coin pick-up**', kind: 'find' },
  legal: { label: '**Legal buy / resell** (sale − value)', kind: 'legal' },
};

/** Rows in report order: each family total, then its methods. */
const ROW_ORDER: readonly MethodRowId[] = [
  'counter',
  ...METHODS.filter((m) => m.startsWith('counter:')),
  'shelf',
  ...METHODS.filter((m) => m.startsWith('shelf:')),
  'askWindow',
  'pocket',
  ...METHODS.filter((m) => m.startsWith('pocket:')),
  'tip',
  'catch',
  'pickUp',
  'legal',
];

/**
 * True when a row breaks the SPEC §6 principle (§11 #45): anything but legal buying and reselling, tried
 * enough, succeeding more than ~70% of the time.
 */
export const breaksPrinciple = (r: Pick<MethodRow, 'kind' | 'attempts' | 'successRate'>) =>
  r.kind !== 'legal' && r.attempts >= FLAG_MIN_ATTEMPTS && r.successRate > FLAG_SUCCESS;

/**
 * The proposed fix for a flagged method (SPEC §6 principle: either a much cheaper reward or a harder
 * rule). `scale` is the reward factor that would bring its expected take per attempt down to what it
 * pays at the ~70% line.
 */
export function proposeFix(r: Pick<MethodRow, 'id' | 'successRate' | 'perSuccess'>): string {
  const scale = Math.min(1, FLAG_SUCCESS / Math.max(r.successRate, 1e-9) - 0.15);
  const cheaper = `or pay less: about ${pct(scale)} of today's ${r2(r.perSuccess)} d per success`;
  // Grabs got 0.5 s longer and the Ask about turn-back random at the C4 third pass (§11 #48).
  const counterFix = `Harder: a counter-row penalty on top of the 0.5 s added to every grab at §11 #48 (as the back shelf has its +${BALANCE.grab.reachPenaltyMs} ms reach), so a counter grab outlasts a glance's wind-up plus a reaction more often`;
  switch (r.id) {
    case 'askWindow':
      return `Harder: a shorter turn-back range than today's ${BALANCE.merchants.askAboutMs[0] / 1000}–${BALANCE.merchants.askAboutMs[1] / 1000} s (rolled per ask, §11 #48), so fewer counter items fit before he turns; ${cheaper}.`;
    case 'counter:serving':
    case 'shelf:serving':
    case 'counter:notFacing':
    case 'counter:backTurned':
    case 'counter:commotion':
    case 'counter:restock':
    case 'counter:calledAway':
      return `${counterFix}; ${cheaper}.`;
    case 'counter':
      return `The family is over the line. ${counterFix}; ${cheaper}.`;
    case 'shelf':
    case 'shelf:commotion':
    case 'shelf:restock':
    case 'shelf:calledAway':
      return `Harder: the back-shelf reach penalty rises from +500 ms to +1500 ms, so a shelf grab often outlasts his trip; ${cheaper}.`;
    case 'pocket':
    case 'pocket:walking':
    case 'pocket:standing':
    case 'pocket:coin':
    case 'pocket:player':
      return `Harder: the NPC victim's glance chance rises from 25% to 40% per hold; ${cheaper}.`;
    case 'pickUp':
      return `Kept as it is by the user at the second report (§11 #47 (c)): it pays 1 d a coin and about nothing per minute; most pick-ups are a thrower taking back a coin no shopper claimed. If a rule is wanted later: a player can't pick up a coin they threw themselves (a toss is then always a sunk 1 d).`;
    case 'tip':
      return `Harder: a tip lands only on a character hot at the snapshot (not at send time); ${cheaper}.`;
    case 'catch':
      return `Harder: Catch! counts only while the target's hold is live (no 300 ms grace); ${cheaper}.`;
    default:
      return `Pay less: ${cheaper.slice(3)}.`;
  }
}

/** Per-method rows from the run's tallies (family totals included), flagged per the SPEC §6 principle. */
export function methodRows(run: HarnessRun): MethodRow[] {
  const minutes = (run.players.length * run.config.roundMs) / 60_000;
  const sumOf = (ms: readonly Method[]): MethodTally => {
    const t: MethodTally = { attempts: 0, success: 0, caught: 0, gained: 0, lost: 0 };
    for (const p of run.players)
      for (const m of ms) {
        const x = p.methods[m];
        t.attempts += x.attempts;
        t.success += x.success;
        t.caught += x.caught;
        t.gained += x.gained;
        t.lost += x.lost;
      }
    return t;
  };
  return ROW_ORDER.map((id) => {
    const members =
      id === 'counter' || id === 'shelf' || id === 'pocket'
        ? METHODS.filter((m) => m.startsWith(`${id}:`))
        : [id];
    const t = sumOf(members);
    const info = METHOD_INFO[id];
    const row: MethodRow = {
      id,
      label: info.label,
      kind: info.kind,
      total: members.length > 1,
      attempts: t.attempts,
      successRate: r2(t.attempts ? t.success / t.attempts : 0),
      caughtRate: r2(t.attempts ? t.caught / t.attempts : 0),
      perSuccess: r2(t.success ? t.gained / t.success : 0),
      lost: t.lost,
      perMin: r2(minutes > 0 ? (t.gained - t.lost) / minutes : 0),
      flagged: false,
      fix: null,
    };
    row.flagged = breaksPrinciple(row);
    if (row.flagged) row.fix = proposeFix(row);
    return row;
  });
}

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
  /** TF17-fix-1: by earning method, with the SPEC §6 principle's flags and proposed fixes. */
  methods: MethodRow[];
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
  /** TF17-fix-3: pickpocketing and Catch!, broken down. */
  breakdown: Breakdown;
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

  // The rule's thief: bots that steal; net = grabs + takes − tosses + coins picked up − pots lost.
  const thieves = run.players.filter((p) =>
    steals(run.config.bots.find((s) => s.id === p.bot)!.weights),
  );
  const net = (p: PlayerRound) =>
    p.money.grab + p.money.pickpocket + p.money.toss + p.money.pickUp + p.money.caught;
  const thiefPerMin = mean(thieves.map((p) => net(p) / minutes));
  const grossPerMin = mean(thieves.map((p) => (p.money.grab + p.money.pickpocket) / minutes));
  const fees = proposeFees(thiefPerMin, grossPerMin, thieves.length);
  const methods = methodRows(run);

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
    const n = rs.length ? Math.min(...rs.map((r) => r.series.length)) : 0;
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
    methods,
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
    breakdown: breakdownOf(run, methods),
  };
}

/** TF17-fix-3: pickpocketing and Catch! broken down from the run's tallies. */
export function breakdownOf(run: HarnessRun, rows: readonly MethodRow[]): Breakdown {
  const minutes = (run.players.length * run.config.roundMs) / 60_000;
  const tot = (f: (p: PlayerRound) => number) => sum(run.players.map(f));
  const pocketRow = rows.find((r) => r.id === 'pocket')!;
  const catchRow = rows.find((r) => r.id === 'catch')!;
  const npcTakes = tot((p) => p.detail.takes.npc);
  const playerTakes = tot((p) => p.detail.takes.player);
  const coins = tot((p) => p.detail.takes.npcCoins + p.detail.takes.playerCoins);
  const potCoins = tot((p) => p.detail.pocketPots.coins);
  const proRata = Math.round(sum(run.players.map((p) => p.detail.pocketPots.proRata)));
  const late = tot((p) => p.detail.catches.late);
  return {
    pocket: {
      attempts: pocketRow.attempts,
      successRate: pocketRow.successRate,
      npcTakes,
      playerTakes,
      coins,
      avgTake: r2(npcTakes + playerTakes ? coins / (npcTakes + playerTakes) : 0),
      pots: tot((p) => p.detail.pocketPots.n),
      potCoins,
      proRata,
      perMin: pocketRow.perMin,
      proRataPerMin: r2(pocketRow.perMin + (minutes > 0 ? (potCoins - proRata) / minutes : 0)),
    },
    catch: {
      attempts: catchRow.attempts,
      right: tot((p) => p.detail.catches.right),
      late,
      lateMs: late ? Math.round(tot((p) => p.detail.catches.lateMs) / late) : 0,
      innocent: tot((p) => p.detail.catches.innocent),
      npc: tot((p) => p.detail.catches.npc),
    },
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
  pickUp: 'coins picked up off the ground',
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
    '_Generated by the TF17 economy harness (SPEC §12.9), rerun at TF17-fix-3 under the C4 third-pass rules (SPEC §11 #48: every grab 0.5 s longer, a random 0.5–3 s Ask about turn-back; fees kept). A report, not a gate: it proposes §7 values for',
    'the user and changes none. Regenerate with:_',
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
    `- Bot model (\`src/host/sim/bots/tuning.ts\`): wind-up reaction ${BOT_TUNING.reactMs.max}–${BOT_TUNING.reactMs.min} ms from skill 0 to 1 (± ${BOT_TUNING.reactJitterMs} ms; wind-ups are ${BALANCE.merchants.windupMs} ms); his next glance misread by up to ± ${BOT_TUNING.timeErr * 100}% × (1 − skill); the Ask about turn-back (rolled per ask, ${BALANCE.merchants.askAboutMs[0] / 1000}–${BALANCE.merchants.askAboutMs[1] / 1000} s) can't be known, so each counter visit a bot bets on a time ${BOT_TUNING.askGuess.min * 100}% to ${BOT_TUNING.askGuess.max * 100}% − ${BOT_TUNING.askGuess.skillCut * 100}% × skill of the way through that range and starts a counter grab ${BOT_TUNING.askStartMs.max}–${BOT_TUNING.askStartMs.min} ms after he turns only if its bet says it finishes first; a grab is noticed on the TV with chance ${BOT_TUNING.noticeGrab.base} + ${BOT_TUNING.noticeGrab.perSkill} × skill, a pickpocket ${BOT_TUNING.noticePocket.base} + ${BOT_TUNING.noticePocket.perSkill} × skill; a wrong suspicion ${BOT_TUNING.falseSuspectPerS}/s × (1 − skill); Catch! only within ${BOT_TUNING.catchRange} tiles, else Tip guard.`,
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
          'Net thief earnings per minute (grabs + pickpocket takes − tosses + coins picked up − pots lost; mean over stealing bots)',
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
    'Against the values in force (§11 #47, kept at §11 #48) and what the third report proposed:',
    '',
    table(
      ['Value', 'Current §7 (kept)', 'Third report proposal', '**Now proposed**'],
      [
        [
          'Thief net earnings',
          '',
          `${THIRD_REPORT.thiefPerMin} d/min`,
          `**${f.thiefPerMin} d/min**`,
        ],
        [
          'Tip-off fee',
          `${f.tipFee.current} d`,
          `${THIRD_REPORT.proposed.tipFee} d`,
          `**${f.tipFee.proposed} d**`,
        ],
        [
          'Wrong-grab penalty',
          `${f.wrongGrab.current} d`,
          `${THIRD_REPORT.proposed.wrongGrab} d`,
          `**${f.wrongGrab.proposed} d**`,
        ],
        [
          'Pickpocket amount',
          `${f.pickpocket.current[0]}–${f.pickpocket.current[1]} d`,
          `${THIRD_REPORT.proposed.pickpocket[0]}–${THIRD_REPORT.proposed.pickpocket[1]} d`,
          `**${f.pickpocket.proposed[0]}–${f.pickpocket.proposed[1]} d**`,
        ],
      ],
      'lrrr',
    ),
    '',
    feeVerdict(f),
    '',
    ...methodSection(rep, c.players * c.seeds.length * c.rounds),
    ...sinceThirdSection(rep),
    ...breakdownSection(rep),
    ...changedSection(rep),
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
  return out.join('\n');
}

/** Earning methods (TF17-fix-1): the table, then each flagged method with its proposed fix. */
function methodSection(rep: EconomyReport, playerRounds: number): string[] {
  const rows = rep.methods;
  const flagged = rows.filter((r) => r.flagged);
  const minutes = (playerRounds * rep.config.roundMs) / 60_000;
  const out = [
    '## Earning methods (SPEC §6 "risk pays")',
    '',
    `Every attempt by every bot, by method (${playerRounds} player-rounds, ${r2(minutes)} player-minutes). A grab's window is read from the world just before the step that starts its hold. **Success** = completed ÷ attempts (tip-offs: landed; Catch!: right); **caught** = caught on the spot (merchant or NPC sight, glance, bystander); **d / success** = coins per success (item value, take, cut or pot, sale − value); **lost** = pots lost after its steals, tip fees, wrong-grab penalties; **d/min** = (gained − lost) per player-minute of play. Flag ⚑ = anything but legal buying and reselling, at least ${FLAG_MIN_ATTEMPTS} attempts and success above ${pct(FLAG_SUCCESS)} (SPEC §6, §11 #45).`,
    '',
    table(
      ['Method', 'Attempts', 'Success', 'Caught', 'd / success', 'Lost', 'd/min', 'Flag'],
      rows.map((r) => [
        r.label,
        r.attempts,
        pct(r.successRate),
        pct(r.caughtRate),
        r.perSuccess,
        r.lost,
        r.perMin,
        r.flagged ? '⚑' : '',
      ]),
      'lrrrrrrl',
    ),
    '',
    '### Flagged methods and proposed fixes',
    '',
  ];
  if (flagged.length === 0) out.push('No method is above the line.', '');
  for (const r of flagged)
    out.push(
      `- **${r.label.replace(/\*\*/g, '')}** succeeds ${pct(r.successRate)} of ${r.attempts} attempts (${r.perSuccess} d per success). ${r.fix}`,
    );
  if (flagged.length > 0) out.push('');
  return out;
}

/**
 * The §7 rule's verdict on the applied values (TF17-fix-2): do they still fit, how many seconds of
 * thief earnings the current fee is, and what the rule would now propose.
 */
export function feeVerdict(f: FeeProposal): string {
  const same =
    f.tipFee.proposed === f.tipFee.current &&
    f.wrongGrab.proposed === f.wrongGrab.current &&
    f.pickpocket.proposed[0] === f.pickpocket.current[0] &&
    f.pickpocket.proposed[1] === f.pickpocket.current[1];
  const secs = f.thiefPerMin > 0 ? r2((f.tipFee.current * 60) / f.thiefPerMin) : 0;
  const head = `**Verdict:** the current ${f.tipFee.current} d tip fee is ${secs} s of net thief earnings (the rule's window is ${FEE_WINDOW_S[0]}–${FEE_WINDOW_S[1]} s).`;
  if (same)
    return `${head} The applied values still fit: the rule proposes the same ${f.tipFee.current} d / ${f.wrongGrab.current} d / ${f.pickpocket.current[0]}–${f.pickpocket.current[1]} d. ${KEPT_NOTE}`;
  return `${head} The rule would now propose tip fee ${f.tipFee.proposed} d, wrong grab ${f.wrongGrab.proposed} d and pickpocket ${f.pickpocket.proposed[0]}–${f.pickpocket.proposed[1]} d. The pickpocket amount feeds back into the rule: thief earnings include pickpocket takes, so each cut to the range lowers the earnings that set the next fee. ${KEPT_NOTE}`;
}

/** The user's decision at the C4 third pass (SPEC §11 #48): the fees stay until C5. */
export const KEPT_NOTE =
  '**Decision (user, C4 third pass, SPEC §11 #48): "keep the fees where they\'re at."** The tip fee stays 5 d, the wrong-grab penalty 6 d and the pickpocket amount 4–10 d until checkpoint C5; the proposal above is shown, not applied.';

/** Since the third report (TF17-fix-3): each method's success and d/min, then and now. */
function sinceThirdSection(rep: EconomyReport): string[] {
  const S = THIRD_REPORT;
  const [lo, hi] = BALANCE.merchants.askAboutMs;
  return [
    '## Since the third report',
    '',
    `The third report (TF17-fix-2) ran the §11 #47 rules and values with a fixed 3 s Ask about turn-back and the 500 ms grab base. This one runs the C4 third pass (§11 #48): every grab takes 0.5 s longer (base ${BALANCE.grab.baseMs} ms, so counter grabs run about 1.1–1.65 s and the back shelf keeps its +${BALANCE.grab.reachPenaltyMs} ms reach on top), and he turns back from an Ask about fetch after a random ${lo / 1000}–${hi / 1000} s, rolled per ask, so the bots bet on a guess instead of racing a known time. Fees unchanged (${rep.fees.tipFee.current} d / ${rep.fees.wrongGrab.current} d / ${rep.fees.pickpocket.current[0]}–${rep.fees.pickpocket.current[1]} d). Thief net earnings: ${S.thiefPerMin} → **${rep.fees.thiefPerMin} d/min**.`,
    '',
    table(
      [
        'Method',
        'Success (third)',
        '**Success (now)**',
        'd/min (third)',
        '**d/min (now)**',
        'Flag',
      ],
      rep.methods.map((r) => {
        const was = S.methods[r.id];
        return [
          r.label,
          was ? pct(was[0]) : '',
          `**${pct(r.successRate)}**`,
          was ? was[1] : '',
          `**${r.perMin}**`,
          r.flagged ? '⚑' : '',
        ];
      }),
      'lrrrrl',
    ),
    '',
  ];
}

/**
 * Pickpocketing and Catch!, looked into (TF17-fix-3): the second and third reports' breakdowns (rerun
 * with the same tallies) and now, with what explains the third report's drops.
 */
function breakdownSection(rep: EconomyReport): string[] {
  const E = EARLIER_BREAKDOWNS;
  const cols = [E.second, E.third, rep.breakdown];
  const P = (b: Breakdown) => b.pocket;
  const C = (b: Breakdown) => b.catch;
  const minutes =
    (rep.config.players * rep.config.seeds.length * rep.config.rounds * rep.config.roundMs) /
    60_000;
  const s = E.second.pocket;
  const t = E.third.pocket;
  const now = rep.breakdown.pocket;
  const ct = E.third.catch;
  const cn = rep.breakdown.catch;
  const wrongNpc = (c: Breakdown['catch']) => `${c.npc} of ${c.attempts - c.right}`;
  return [
    '## Pickpocketing and Catch!, looked into',
    '',
    `At the third report pickpocketing fell from ${s.perMin} to ${t.perMin} d/min while its success stayed about ${pct(t.successRate)}, and Catch! fell from ${pct(E.second.catch.right / E.second.catch.attempts)} to ${pct(ct.right / ct.attempts)} right. The same harness and seeds were rerun on the second and third reports' commits with this report's extra tallies (their method rows match the published reports), so the three columns compare like with like.`,
    '',
    table(
      ['Pickpocket', 'Second report', 'Third report', '**Now**'],
      [
        ['Attempts (holds started)', ...cols.map((b) => P(b).attempts)],
        ['Success', ...cols.map((b) => pct(P(b).successRate))],
        [
          'Takes from NPCs / from players',
          ...cols.map((b) => `${P(b).npcTakes} / ${P(b).playerTakes}`),
        ],
        ['Coins taken (average take)', ...cols.map((b) => `${P(b).coins} (${P(b).avgTake} d)`)],
        [
          'Pots booked to it (count, coins)',
          ...cols.map((b) => `${P(b).pots}, ${P(b).potCoins} d`),
        ],
        ['… of which in proportion to its takes', ...cols.map((b) => `${P(b).proRata} d`)],
        ['d/min (method table)', ...cols.map((b) => P(b).perMin)],
        ['d/min with pro-rata pots', ...cols.map((b) => P(b).proRataPerMin)],
      ],
      'lrrr',
    ),
    '',
    `**Why pickpocketing's d/min fell (${s.perMin} → ${t.perMin}):** the take halved and the pots it is charged did not. The §11 #47 cut of the amount from 8–20 d to 4–10 d took the average take from ${s.avgTake} d to ${t.avgTake} d, so with about the same success and a few fewer attempts its coins fell from ${s.coins} d to ${t.coins} d. The method table books a pot lost to the thief's **latest** steal, and a pot is 25% of the whole bag (purse, grab loot and takes), not of the take; so the pots booked to pickpocketing stayed about the same in coins (${s.potCoins} d → ${t.potCoins} d; more but smaller pots, ${s.pots} → ${t.pots}, ${r2(s.potCoins / s.pots)} → ${r2(t.potCoins / t.pots)} d each, as everyone's bags were smaller). Coins in minus pots out went from ${s.coins - s.potCoins} d to ${t.coins - t.potCoins} d over ${r2(minutes)} player-minutes. Charging only the share of each pot that its takes made of that round's steal takings, it nets ${t.proRataPerMin} d/min (was ${s.proRataPerMin}). Success and catches by victim (walking, standing, coin-distracted, player) moved only within noise; no sim bug was found: the drop is the §11 #47 amount cut seen through this booking rule. Now: ${now.perMin} d/min (${now.proRataPerMin} with pro-rata pots), ${now.coins} d taken and ${now.potCoins} d of pots booked to it (§11 #48 doesn't change pickpocketing).`,
    '',
    table(
      ['Catch!', 'Second report', 'Third report', '**Now**'],
      [
        ['Attempts', ...cols.map((b) => C(b).attempts)],
        ['Right (mid-steal or in the 300 ms grace)', ...cols.map((b) => C(b).right)],
        ['Wrong: touched a shopper (nearest in reach)', ...cols.map((b) => C(b).npc)],
        [
          'Wrong: a player just after its steal ended (mean ms late)',
          ...cols.map((b) => `${C(b).late}${C(b).late ? ` (${C(b).lateMs} ms)` : ''}`),
        ],
        ['Wrong: a player with no steal in the last 5 s', ...cols.map((b) => C(b).innocent)],
      ],
      'lrrr',
    ),
    '',
    `**Why Catch! fell (${pct(E.second.catch.right / E.second.catch.attempts)} → ${pct(ct.right / ct.attempts)}):** mostly chance on a tiny sample, through one mechanism. Catch! grabs the nearest character in reach in front of the catcher (SPEC §6.13), and the bots walk straight at their suspect without checking for shoppers in between; in the crowd, and with pickpocket victims standing right in front of the thief, a shopper is often nearer. At the third report ${wrongNpc(ct)} wrong grabs touched a shopper (second report ${wrongNpc(E.second.catch)}), leaving ${ct.right} right of ${ct.attempts}. With ${E.second.catch.attempts} and ${ct.attempts} attempts in ${r2(minutes)} player-minutes the difference is within chance (at a true 25%, 1 or fewer right of 16 happens about 6% of the time). Now ${cn.right} of ${cn.attempts} (${pct(cn.attempts ? cn.right / cn.attempts : 0)}), ${wrongNpc(cn)} wrong ones on a shopper. Not a sim bug: a person can see who stands between them and the thief; the bots don't, so these numbers understate Catch!.`,
    '',
  ];
}

/** What changed since the first report (TF17-fix-1): catch rates by catcher, hold completion. */
function changedSection(rep: EconomyReport): string[] {
  const F = FIRST_REPORT;
  const g = rep.holds.grab;
  const p = rep.holds.pickpocket;
  const rate = (n: number, d: number) => (d ? pct(n / d) : '0%');
  return [
    '## What changed since the first report',
    '',
    `The first report ran the pre-C4 rules at ${F.roundS} s rounds with bots that grabbed whenever no glance was running and pickpocketed only standing marks. This one runs the C4 rules with the second report's changes (front-arc instant catch, serving-another window with its 2–4 s glance, the Ask about window with no safe grab, commotion and restock trips with a glance back at the stall, coins that attract shoppers, walk with your victim, bystanders) and the third pass's (every grab 0.5 s longer, a random Ask about turn-back) at ${rep.config.roundMs / 1000} s with bots that grab only in a window and walk with their victims.`,
    '',
    table(
      ['Catcher', 'First report', 'Now'],
      CATCHERS.map((k) => [
        k,
        `${F.catches[k]} (${rate(F.catches[k], F.attempts)})`,
        `${rep.catches.byCatcher[k]!.catches} (${pct(rep.catches.byCatcher[k]!.ofAttempts)})`,
      ]),
      'lrr',
    ),
    '',
    table(
      ['Hold', 'First report', 'Now'],
      [
        [
          'grab completed',
          `${F.grab.complete} of ${F.grab.started} (${rate(F.grab.complete, F.grab.started)})`,
          `${g.complete} of ${g.started} (${rate(g.complete, g.started)})`,
        ],
        [
          'grab caught mid-hold',
          `${F.grab.caught} (${rate(F.grab.caught, F.grab.started)})`,
          `${g.caught} (${rate(g.caught, g.started)})`,
        ],
        [
          '**pickpocket completed**',
          `${F.pickpocket.complete} of ${F.pickpocket.started} (${rate(F.pickpocket.complete, F.pickpocket.started)})`,
          `**${p.complete} of ${p.started} (${rate(p.complete, p.started)})**`,
        ],
        [
          'pickpocket caught mid-hold',
          `${F.pickpocket.caught} (${rate(F.pickpocket.caught, F.pickpocket.started)})`,
          `${p.caught} (${rate(p.caught, p.started)})`,
        ],
        [
          'tip-offs landed',
          `${F.tips.landed} of ${F.tips.sent} (${rate(F.tips.landed, F.tips.sent)})`,
          `${rep.tips.landed} of ${rep.tips.sent} (${pct(rep.tips.landRate)})`,
        ],
      ],
      'lrr',
    ),
    '',
  ];
}
