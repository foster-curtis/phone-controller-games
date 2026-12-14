// The balance report (BUILD_PLAN CTM7, CTM15; SPEC §7, §6.11): a harness run as Markdown for people
// and JSON for tools. Both come out already in Prettier's format (padded tables, expanded
// objects, short arrays inline), so a committed report passes `prettier --check` as written.
import { NEAR_MISS_BINS, type SuiteResult, type Summary } from './harness';

export interface ReportMeta {
  /** YYYY-MM-DD. */
  date: string;
  /** The command line that produced it (without the runner). */
  command: string;
  map: string;
  keepers: number[];
  rounds: number;
  seed: number;
  keeperSkill: number;
  monkeySkill: number;
  brain: string;
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;
const f1 = (x: number): string => x.toFixed(1);
const f2 = (x: number): string => x.toFixed(2);

function binLabel(i: number): string {
  const lo = NEAR_MISS_BINS[i]!;
  const hi = NEAR_MISS_BINS[i + 1];
  return hi === undefined ? `${lo} m+` : `${lo}–${hi} m`;
}

/** A Markdown table as Prettier prints it: every column padded to its widest cell. */
export function mdTable(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const width = head.map((h, c) => Math.max(3, h.length, ...rows.map((r) => r[c]!.length)));
  const line = (cells: readonly string[]) =>
    `| ${cells.map((s, c) => s.padEnd(width[c]!)).join(' | ')} |`;
  return [line(head), `| ${width.map((w) => '-'.repeat(w)).join(' | ')} |`, ...rows.map(line)].join(
    '\n',
  );
}

function summaryRow(s: Summary): string[] {
  return [
    s.mapId,
    String(s.keepers),
    String(s.rounds),
    pct(s.catchRate),
    `${f1(s.survivalS.p25)} / ${f1(s.survivalS.median)} / ${f1(s.survivalS.p75)}`,
    `${f2(s.dives)} / ${f2(s.misses)}`,
    `${f2(s.gatesClimbed)} / ${f2(s.vinesSwung)}`,
    `${pct(s.roundsWithGate)} / ${pct(s.roundsWithVine)} / ${pct(s.roundsWithBoth)}`,
    f1(s.spreadM),
    f2(s.nearestSpread),
  ];
}

export function reportMarkdown(meta: ReportMeta, suite: SuiteResult): string {
  const sums = suite.cells.map((c) => c.summary);
  const out = [
    `# Catch That Monkey! balance report, ${meta.date}`,
    '',
    'Headless bot rounds from the CTM7 harness (BUILD_PLAN CTM7, CTM15; SPEC §7). Each round runs the ' +
      "sim's real phases: the head start with the keepers locked in, the door, then the chase to a " +
      'catch or time up. Bots on every body; same seed, same numbers.',
    '',
    `- Command: \`${meta.command}\``,
    `- Maps: ${meta.map}; keepers: ${meta.keepers.join(', ')}; rounds per row: ${meta.rounds}; ` +
      `seeds ${meta.seed}–${meta.seed + meta.rounds - 1}`,
    `- Skill: keepers ${meta.keeperSkill}, monkey ${meta.monkeySkill} (0–1); brain: ${meta.brain}`,
    '',
    '## Results',
    '',
    mdTable(
      [
        'Map',
        'Keepers',
        'Rounds',
        'Catch rate',
        'Survival p25 / median / p75 (s)',
        'Dives / misses per round',
        'Gates / vines per round',
        'Rounds with gate / vine / both',
        'Keeper spread (m)',
        'Nearest-keeper spread',
      ],
      sums.map(summaryRow),
    ),
    '',
    '## Near misses',
    '',
    'Every missed dive by its closest gap between the net and the monkey (the "missed by 0.4 m" stat).',
    '',
    mdTable(
      ['Map', 'Keepers', ...NEAR_MISS_BINS.map((_, i) => binLabel(i))],
      sums.map((s) => [s.mapId, String(s.keepers), ...s.nearMiss.map(String)]),
    ),
    '',
    '## Reading it',
    '',
    '- **Survival:** seconds from "GO!" to the catch, or the full round clock at time up.',
    '- **Keeper spread:** mean distance between every pair of keepers through the chase. Low means ' +
      'the keepers bunch.',
    '- **Nearest-keeper spread:** per round, the largest minus the smallest share of chase time a ' +
      'keeper was the nearest one ("closest for longest"), averaged. 0 shares the chase evenly; near ' +
      '1 means one keeper did all of it.',
    '- Bots stand in for people: these numbers compare maps and settings, not real play.',
    '',
  ];
  return out.join('\n');
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

export function reportData(meta: ReportMeta, suite: SuiteResult): unknown {
  return {
    meta,
    cells: suite.cells.map(({ summary, results }) => ({
      summary: {
        ...summary,
        catchRate: round3(summary.catchRate),
        survivalS: {
          p25: round3(summary.survivalS.p25),
          median: round3(summary.survivalS.median),
          p75: round3(summary.survivalS.p75),
        },
        nearMissBins: NEAR_MISS_BINS.map((_, i) => binLabel(i)),
        dives: round3(summary.dives),
        misses: round3(summary.misses),
        gatesClimbed: round3(summary.gatesClimbed),
        vinesSwung: round3(summary.vinesSwung),
        roundsWithGate: round3(summary.roundsWithGate),
        roundsWithVine: round3(summary.roundsWithVine),
        roundsWithBoth: round3(summary.roundsWithBoth),
        spreadM: round3(summary.spreadM),
        nearestSpread: round3(summary.nearestSpread),
      },
      rounds: results.map((r) => ({
        seed: r.seed,
        outcome: r.outcome,
        survivalS: round3(r.survivalS),
        dives: r.dives,
        misses: r.misses,
        closestMissM: r.missGaps.length ? round3(Math.min(...r.missGaps)) : null,
        gatesClimbed: r.gatesClimbed,
        vinesSwung: r.vinesSwung,
        spreadM: round3(r.spreadM),
        nearestShare: r.nearestShare.map(round3),
      })),
    })),
  };
}

/**
 * JSON as Prettier prints it (2 spaces, 100 columns): objects always expanded, arrays of
 * primitives on one line when they fit, otherwise one item per line.
 */
export function prettyJson(value: unknown, indent = 0, prefix = 0): string {
  const pad = ' '.repeat(indent + 2);
  const end = ' '.repeat(indent);
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const prim = value.every((v) => v === null || typeof v !== 'object');
    if (prim) {
      const one = `[${value.map((v) => JSON.stringify(v)).join(', ')}]`;
      // `prefix`: the columns before the value on its line (indent, key, ": ") plus a trailing ",".
      if (prefix + one.length + 1 <= 100) return one;
    }
    return `[\n${value.map((v) => pad + prettyJson(v, indent + 2, indent + 2)).join(',\n')}\n${end}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length) return '{}';
  return `{\n${entries
    .map(([k, v]) => {
      const key = `${JSON.stringify(k)}: `;
      return pad + key + prettyJson(v, indent + 2, indent + 2 + key.length);
    })
    .join(',\n')}\n${end}}`;
}
