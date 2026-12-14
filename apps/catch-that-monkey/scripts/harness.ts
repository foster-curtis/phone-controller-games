// Headless harness (SPEC §7, §12.11; BUILD_PLAN CTM7, CTM15): runs seeded bot rounds on the sim
// with no browser and writes the balance report, `reports/balance-<date>.md` and `.json`. The
// rounds and numbers come from src/shared/bots/harness.ts (unit-tested); this file parses the
// command line and writes the files.
// Run from the repo root: `pnpm --filter @pcg/catch-that-monkey harness --help`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mapById, mapsFor } from '../src/content/maps/index';
import type { BotBrain } from '../src/shared/bots/index';
import { runSuite, type Summary } from '../src/shared/bots/harness';
import { prettyJson, reportData, reportMarkdown, type ReportMeta } from '../src/shared/bots/report';
import { toZooMap, type ZooMap } from '../src/shared/sim/map';

const USAGE = `Catch That Monkey! harness: seeded headless bot rounds and the balance report.

Usage: pnpm --filter @pcg/catch-that-monkey harness -- [options]

  --map <id|all>      A registry map id, or every map for each keeper count (default: all).
  --keepers <list>    Keeper counts, e.g. 2,3,4 (default: 2,3,4).
  --rounds <n>        Rounds per map and keeper count (default: 50).
  --seed <n>          First seed; round r uses seed + r (default: 1).
  --skill <k[,m]>     Bot skill 0-1 for the keepers and the monkey (one value: both; default 0.7).
  --brain <name>      team (default) or legacy (the spike's bots, for comparison).
  --out <dir>         Where the report goes (default: the app's reports/).
  --help              Show this help.
`;

function fail(msg: string): never {
  console.error(`harness: ${msg}\n\n${USAGE}`);
  process.exit(1);
}

const args = process.argv.slice(2).filter((a) => a !== '--');
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const opts = new Map<string, string>();
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
  const [k, inline] = a.slice(2).split('=', 2) as [string, string | undefined];
  const v = inline ?? args[++i];
  if (v === undefined) fail(`--${k} needs a value`);
  opts.set(k, v);
}
for (const k of opts.keys())
  if (!['map', 'keepers', 'rounds', 'seed', 'skill', 'brain', 'out'].includes(k))
    fail(`unknown option --${k}`);

const int = (k: string, dflt: number, min: number): number => {
  const raw = opts.get(k);
  if (raw === undefined) return dflt;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) fail(`--${k} must be an integer ≥ ${min}`);
  return n;
};
const mapArg = opts.get('map') ?? 'all';
const keepers = (opts.get('keepers') ?? '2,3,4').split(',').map((s) => {
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > 4)
    fail(`--keepers takes counts from 1 to 4, got "${s}"`);
  return n;
});
const rounds = int('rounds', 50, 1);
const seed = int('seed', 1, 0);
const skills = (opts.get('skill') ?? '0.7').split(',').map((s) => {
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 1) fail(`--skill takes values from 0 to 1, got "${s}"`);
  return n;
});
if (skills.length > 2) fail('--skill takes one value or two (keepers,monkey)');
const keeperSkill = skills[0]!;
const monkeySkill = skills[1] ?? keeperSkill;
const brain = (opts.get('brain') ?? 'team') as BotBrain;
if (brain !== 'team' && brain !== 'legacy') fail('--brain is team or legacy');

// Which maps run at which keeper count: the registry's list for the count, or the one map asked.
const cells: { keepers: number; map: ZooMap }[] = [];
for (const k of keepers) {
  if (mapArg === 'all') {
    const defs = mapsFor(k);
    if (!defs.length) fail(`no map in the registry for ${k} keepers`);
    for (const d of defs) cells.push({ keepers: k, map: toZooMap(d) });
  } else {
    const d = mapById(mapArg);
    if (!d) fail(`no map "${mapArg}" in the registry`);
    cells.push({ keepers: k, map: toZooMap(d) });
  }
}

const started = performance.now();
const suite = runSuite({
  maps: cells,
  rounds,
  seed,
  keeperSkill,
  monkeySkill,
  brain,
  onCell: (s: Summary) =>
    console.log(
      `${s.mapId} × ${s.keepers} keepers: catch ${Math.round(s.catchRate * 100)}%, ` +
        `median survival ${s.survivalS.median.toFixed(1)} s, spread ${s.spreadM.toFixed(1)} m, ` +
        `gate+vine rounds ${Math.round(s.roundsWithBoth * 100)}%`,
    ),
});

const date = new Date().toISOString().slice(0, 10);
const meta: ReportMeta = {
  date,
  command: `pnpm --filter @pcg/catch-that-monkey harness -- ${args.join(' ')}`.trim(),
  map: mapArg,
  keepers,
  rounds,
  seed,
  keeperSkill,
  monkeySkill,
  brain,
};
const outDir = opts.get('out') ?? fileURLToPath(new URL('../reports/', import.meta.url));
mkdirSync(outDir, { recursive: true });
const base = `${outDir.replace(/[\\/]$/, '')}/balance-${date}`;
writeFileSync(`${base}.md`, reportMarkdown(meta, suite));
writeFileSync(`${base}.json`, `${prettyJson(reportData(meta, suite))}\n`);
console.log(
  `Wrote ${base}.md and .json (${suite.cells.length} rows, ` +
    `${((performance.now() - started) / 1000).toFixed(1)} s).`,
);
