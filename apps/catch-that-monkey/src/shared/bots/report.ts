// The balance report (BUILD_PLAN CTM7, CTMR6, CTM15; SPEC §7, §6.11, §10.5): a harness run as
// Markdown for people and JSON for tools. Both come out already in Prettier's format (padded tables,
// expanded objects, short arrays inline), so a committed report passes `prettier --check` as
// written. Every number in it is a bot number: it compares maps and keeper counts, it is not tuning.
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
  /** One row set per entry. */
  skills: { keeperSkill: number; monkeySkill: number }[];
  brain: string;
  /** Wall-clock seconds for the whole run, and the child processes it used. */
  runS?: number;
  jobs?: number;
  /** Each map's own keeper counts (the registry's), for the headline table. */
  homes?: Record<string, number | readonly number[]>;
  /** The report's name (`balance-<name>`), shown in the title, e.g. "c6" → "C6". Default c3. */
  name?: string;
  /** `--set`: balance.ts values this run used instead of the file's (CTM15). */
  set?: Record<string, number | readonly number[]>;
}

/** One sensitivity run (CTM15): a home row with one BALANCE value set changed. */
export interface SensitivityCell {
  /** Short key, e.g. "diveReach". */
  key: string;
  /** Plain words, e.g. "Dive reach". */
  label: string;
  /** The factor applied (0.8, 1.2). */
  factor: number;
  /** The BALANCE values the run used. */
  values: Record<string, number | readonly number[]>;
  summary: Summary;
}

const isHome = (
  homes: Record<string, number | readonly number[]>,
  mapId: string,
  keepers: number,
): boolean => {
  const h = homes[mapId];
  return h === undefined ? false : typeof h === 'number' ? h === keepers : h.includes(keepers);
};
const homeLabel = (h: number | readonly number[] | undefined): string =>
  h === undefined ? '' : typeof h === 'number' ? String(h) : h.join(' and ');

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

const fmtValue = (v: number | readonly number[]): string =>
  typeof v === 'number'
    ? String(Math.round(v * 1000) / 1000)
    : `[${v.map((x) => Math.round(x * 1000) / 1000).join(', ')}]`;

const skillLabel = (s: Summary): string =>
  s.keeperSkill === s.monkeySkill ? String(s.keeperSkill) : `${s.keeperSkill} / ${s.monkeySkill}`;
const survival = (s: Summary): string =>
  `${f1(s.survivalS.p25)} / ${f1(s.survivalS.median)} / ${f1(s.survivalS.p75)}`;

/** Plain-words warnings for the user at C3: what in these numbers looks off. */
export function flags(
  sums: readonly Summary[],
  homes: Record<string, number | readonly number[]> = {},
): string[] {
  const out: string[] = [];
  for (const s of sums) {
    const at = `${s.mapId} with ${s.keepers} keepers (skill ${skillLabel(s)})`;
    const home = isHome(homes, s.mapId, s.keepers) ? ' — its own keeper count' : '';
    if (s.catchRate >= 0.9)
      out.push(`${at}${home}: the keepers catch ${pct(s.catchRate)} of rounds.`);
    else if (s.catchRate <= 0.2)
      out.push(`${at}${home}: the monkey escapes ${pct(1 - s.catchRate)} of rounds.`);
    if (s.catchRate > 0 && s.survivalS.median < 15)
      out.push(`${at}${home}: half the rounds end within ${f1(s.survivalS.median)} s of "GO!".`);
    if (s.keepers > 1 && s.nearestSpread > 0.9)
      out.push(
        `${at}: one keeper does most of the chasing (nearest-keeper spread ${f2(s.nearestSpread)}).`,
      );
    if (s.divesPerCatch > 4) out.push(`${at}: ${f1(s.divesPerCatch)} dives per catch.`);
  }
  return out;
}

/**
 * `notes`: hand-written Markdown placed under the opening note (the harness reads
 * `reports/notes-<name>.md`), so a rerun keeps the commentary while the numbers regenerate.
 */
export function reportMarkdown(
  meta: ReportMeta,
  suite: SuiteResult,
  notes?: string,
  sensitivity: readonly SensitivityCell[] = [],
): string {
  const sums = suite.cells.map((c) => c.summary);
  const homes = meta.homes ?? {};
  const maps = [...new Set(sums.map((s) => s.mapId))];
  const skills = meta.skills.map((s) =>
    s.keeperSkill === s.monkeySkill
      ? `${s.keeperSkill}`
      : `keepers ${s.keeperSkill}, monkey ${s.monkeySkill}`,
  );
  const headline = sums.filter((s) => isHome(homes, s.mapId, s.keepers));
  const warn = flags(sums, homes);
  const out = [
    `# Catch That Monkey! balance report: bot numbers for ${(meta.name ?? 'c3').toUpperCase()}`,
    '',
    '> **Bot numbers, not tuning.** Headless bot rounds from the harness (BUILD_PLAN CTMR6, CTM15; SPEC §7, ' +
      '§10.5). They compare map sizes and keeper counts with the same bots on every body; people ' +
      'will play differently. No `balance.ts` value was changed for this report (C6 decides).',
    '',
    ...(notes?.trim() ? [notes.trim(), ''] : []),
    `- Date: ${meta.date}`,
    `- Command: \`${meta.command}\``,
    `- Maps: ${meta.map === 'all' ? 'every zoo, each at its own keeper count and the neighbouring ones' : meta.map}; ` +
      `keeper counts asked: ${meta.keepers.join(', ')}`,
    `- Rounds per row: ${meta.rounds} (seeds ${meta.seed}–${meta.seed + meta.rounds - 1}); ` +
      `skill (0–1, both sides): ${skills.join(' and ')}; brain: ${meta.brain}`,
    ...(meta.set
      ? [
          `- Values changed for this run (\`balance.ts\` itself unchanged): ${Object.entries(
            meta.set,
          )
            .map(([k, v]) => `\`${k}\` ${fmtValue(v)}`)
            .join(', ')}`,
        ]
      : []),
    ...(meta.runS !== undefined
      ? [`- Run time: ${meta.runS} s with ${meta.jobs ?? 1} job${meta.jobs === 1 ? '' : 's'}`]
      : []),
    '',
  ];
  if (headline.length)
    out.push(
      '## Headline: each size at its own keeper count',
      '',
      mdTable(
        [
          'Map',
          'Keepers',
          'Skill',
          'Catch rate',
          'Monkey survives 90 s',
          'Survival p25 / median / p75 (s)',
          'Dives per catch',
        ],
        headline.map((s) => [
          s.mapId,
          String(s.keepers),
          skillLabel(s),
          pct(s.catchRate),
          pct(1 - s.catchRate),
          survival(s),
          f2(s.divesPerCatch),
        ]),
      ),
      '',
    );
  out.push('## Flags', '');
  if (warn.length) out.push(...warn.map((w) => `- ${w}`));
  else out.push('- Nothing stands out.');
  out.push('');
  for (const id of maps) {
    const rows = sums.filter((s) => s.mapId === id);
    out.push(
      `## ${id}${homes[id] !== undefined ? ` (the ${homeLabel(homes[id])}-keeper map)` : meta.homes ? ' (no keeper count plays it)' : ''}`,
      '',
      mdTable(
        [
          'Keepers',
          'Skill',
          'Rounds',
          'Catch rate',
          'Survival p25 / median / p75 (s)',
          'Dives / misses per round',
          'Dives per catch',
          'Slides per round (monkey / keepers)',
          'Rounds the monkey slid',
          'Keeper spread (m)',
          'Nearest-keeper spread',
          'Run time (s)',
        ],
        rows.map((s) => {
          const cell = suite.cells.find((c) => c.summary === s);
          return [
            String(s.keepers),
            skillLabel(s),
            String(s.rounds),
            pct(s.catchRate),
            survival(s),
            `${f2(s.dives)} / ${f2(s.misses)}`,
            f2(s.divesPerCatch),
            `${f2(s.monkeySlides)} / ${f2(s.keeperSlides)}`,
            pct(s.monkeySlideRounds),
            f1(s.spreadM),
            f2(s.nearestSpread),
            cell?.runS === undefined ? '–' : f1(cell.runS),
          ];
        }),
      ),
      '',
    );
  }
  if (sensitivity.length) out.push(...sensitivityMarkdown(sums, sensitivity));
  out.push(
    '## Near misses',
    '',
    'Every missed dive by its closest gap between the net and the monkey (the "missed by 0.4 m" ' +
      'stat; dives blocked by a ledge are left out, as in the game).',
    '',
    mdTable(
      ['Map', 'Keepers', 'Skill', ...NEAR_MISS_BINS.map((_, i) => binLabel(i))],
      sums.map((s) => [s.mapId, String(s.keepers), skillLabel(s), ...s.nearMiss.map(String)]),
    ),
    '',
    '## Reading it',
    '',
    '- **Survival:** seconds from "GO!" to the catch, or the full round clock at time up.',
    "- **Dives per catch:** every dive in the row over the rows' catches (0 with no catch).",
    '- **Slides:** slides started per round, head start included (the monkey often leaves the plaza ' +
      'down one); keepers counted together.',
    '- **Keeper spread:** mean distance between every pair of keepers through the chase. Low means ' +
      'the keepers bunch.',
    '- **Nearest-keeper spread:** per round, the largest minus the smallest share of chase time a ' +
      'keeper was the nearest one ("closest for longest"), averaged. 0 shares the chase evenly; near ' +
      '1 means one keeper did all of it.',
    '- **Flags** are automatic: a catch rate of 90% or more, 20% or less, a median survival under ' +
      '15 s, one keeper doing nearly all of the chasing (nearest-keeper spread over 0.9), or more than 4 dives per catch.',
    '- Bots stand in for people: the bot keepers share one plan and see the monkey a reaction time ' +
      'late; the bot monkey reads every keeper on the map. These numbers compare maps and settings, ' +
      'not real play.',
    '',
  );
  return out.join('\n');
}

/**
 * The sensitivity section (CTM15): each home row's base numbers, then the same row with one value
 * set 20% lower or higher. Cells read "monkey survives % · median s".
 */
export function sensitivityMarkdown(
  base: readonly Summary[],
  cells: readonly SensitivityCell[],
): string[] {
  const rowKey = (s: Summary): string =>
    `${s.mapId}|${s.keepers}|${s.keeperSkill}|${s.monkeySkill}`;
  const cell = (s: Summary | undefined): string =>
    s ? `${pct(1 - s.catchRate)} · ${f1(s.survivalS.median)} s` : '–';
  const out = [
    '## Sensitivity (±20%)',
    '',
    'Each home row again with one value 20% lower or higher, everything else as in `balance.ts` ' +
      '(same seeds, so the Base row matches the headline). Cells: share of rounds the monkey ' +
      "survives the 90 s · median survival. Dive reach scales the dive travel and the net's reach " +
      'together; the catch window scales its width about its middle; path width and block depth ' +
      'regenerate the zoo.',
    '',
  ];
  const skills = [
    ...new Map(
      cells.map((c) => [`${c.summary.keeperSkill}|${c.summary.monkeySkill}`, c.summary]),
    ).values(),
  ];
  for (const sk of skills) {
    const mine = cells.filter(
      (c) => c.summary.keeperSkill === sk.keeperSkill && c.summary.monkeySkill === sk.monkeySkill,
    );
    const rows = [...new Map(mine.map((c) => [rowKey(c.summary), c.summary])).values()];
    const changes = [...new Map(mine.map((c) => [`${c.key}|${c.factor}`, c])).values()];
    const baseOf = (r: Summary) => base.find((b) => rowKey(b) === rowKey(r));
    out.push(
      `### Skill ${skillLabel(sk)}`,
      '',
      mdTable(
        ['Change', 'Values', ...rows.map((r) => `${r.mapId} × ${r.keepers}`)],
        [
          ['Base (`balance.ts`)', '–', ...rows.map((r) => cell(baseOf(r)))],
          ...changes.map((ch) => [
            `${ch.label} ${ch.factor < 1 ? '−' : '+'}${Math.round(Math.abs(ch.factor - 1) * 100)}%`,
            Object.entries(ch.values)
              .map(([k, v]) => `${k} ${fmtValue(v)}`)
              .join(', '),
            ...rows.map((r) =>
              cell(
                mine.find(
                  (c) =>
                    c.key === ch.key && c.factor === ch.factor && rowKey(c.summary) === rowKey(r),
                )?.summary,
              ),
            ),
          ]),
        ],
      ),
      '',
    );
  }
  return out;
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

export function reportData(
  meta: ReportMeta,
  suite: SuiteResult,
  sensitivity: readonly SensitivityCell[] = [],
): unknown {
  return {
    meta,
    flags: flags(
      suite.cells.map((c) => c.summary),
      meta.homes,
    ),
    cells: suite.cells.map(({ summary, results, runS }) => ({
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
        divesPerCatch: round3(summary.divesPerCatch),
        monkeySlides: round3(summary.monkeySlides),
        keeperSlides: round3(summary.keeperSlides),
        monkeySlideRounds: round3(summary.monkeySlideRounds),
        spreadM: round3(summary.spreadM),
        nearestSpread: round3(summary.nearestSpread),
      },
      runS: runS === undefined ? null : round3(runS),
      rounds: results.map((r) => ({
        seed: r.seed,
        outcome: r.outcome,
        survivalS: round3(r.survivalS),
        dives: r.dives,
        misses: r.misses,
        closestMissM: r.missGaps.length ? round3(Math.min(...r.missGaps)) : null,
        monkeySlides: r.monkeySlides,
        keeperSlides: r.keeperSlides,
        spreadM: round3(r.spreadM),
        nearestShare: r.nearestShare.map(round3),
      })),
    })),
    ...(sensitivity.length
      ? {
          sensitivity: sensitivity.map((c) => ({
            key: c.key,
            factor: c.factor,
            values: c.values,
            mapId: c.summary.mapId,
            keepers: c.summary.keepers,
            keeperSkill: c.summary.keeperSkill,
            monkeySkill: c.summary.monkeySkill,
            catchRate: round3(c.summary.catchRate),
            survivalS: {
              p25: round3(c.summary.survivalS.p25),
              median: round3(c.summary.survivalS.median),
              p75: round3(c.summary.survivalS.p75),
            },
            divesPerCatch: round3(c.summary.divesPerCatch),
            monkeySlides: round3(c.summary.monkeySlides),
            spreadM: round3(c.summary.spreadM),
          })),
        }
      : {}),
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
