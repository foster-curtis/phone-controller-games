// Headless harness (SPEC §7, §10.5, §12.11; BUILD_PLAN CTM7, CTMR6, CTM15): runs seeded bot rounds
// on the sim with no browser and writes the balance report, `reports/balance-<name>.md` and `.json`
// (`--name c6` by default, the report for the C6 checkpoint; `reports/balance-c3.md` is C3's). The
// rounds and numbers come from src/shared/bots/harness.ts (unit-tested); this file parses the command
// line, splits the rows over child processes (one row = one map × keeper count × skill, plus the
// sensitivity rows: a home row with one BALANCE value ±20%; each row's rounds are seeded the same
// wherever it runs, so the report doesn't depend on --jobs) and writes the files.
// Every row runs in its own child: a sensitivity row sets BALANCE before it loads the sim and the
// maps (the generator and a few sim constants read BALANCE at load, SPEC §7), so the sim modules
// are imported dynamically, after the overrides.
// Run from the repo root: `pnpm --filter @pcg/catch-that-monkey harness -- --help`.
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { BALANCE } from '../src/content/balance';
import type { MapDef } from '../src/content/maps/types';
import type { BotBrain } from '../src/shared/bots/index';
import type { SuiteResult, Summary } from '../src/shared/bots/harness';
import type { ReportMeta, SensitivityCell } from '../src/shared/bots/report';

type Value = number | readonly number[];

/**
 * The sensitivity set (BUILD_PLAN CTM15): each value ±20%, the rest as in balance.ts. Dive reach is
 * the dive's travel plus the net's reach, scaled together; the catch window scales its width about
 * its middle.
 */
const SENSITIVITY: Record<string, { label: string; apply: (f: number) => Record<string, Value> }> =
  {
    diveReach: {
      label: 'Dive reach',
      apply: (f) => ({ diveDistance: BALANCE.diveDistance * f, netReach: BALANCE.netReach * f }),
    },
    catchWindow: {
      label: 'Catch window',
      apply: (f) => {
        const [a, b] = BALANCE.catchWindow;
        const mid = (a + b) / 2;
        const half = ((b - a) / 2) * f;
        return { catchWindow: [mid - half, mid + half] };
      },
    },
    slideSpeed: {
      label: 'Slide speed',
      apply: (f) => ({ slideSpeedMult: BALANCE.slideSpeedMult * f }),
    },
    pathWidth: { label: 'Path width', apply: (f) => ({ pathWidthM: BALANCE.pathWidthM * f }) },
    blockDepth: { label: 'Block depth', apply: (f) => ({ blockDepthM: BALANCE.blockDepthM * f }) },
  };
const FACTORS = [0.8, 1.2] as const;

const USAGE = `Catch That Monkey! harness: seeded headless bot rounds and the balance report.

Usage: pnpm --filter @pcg/catch-that-monkey harness -- [options]

  --map <ids|all>     Map ids (comma list), or all: every zoo in the registry, each at its own keeper
                      count and the neighbouring ones in --keepers (SPEC §10.5). A named map runs at
                      every count in --keepers. Default: all.
  --keepers <list>    Keeper counts, e.g. 2,3,4 (default: 2,3,4).
  --rounds <n>        Rounds per row (default: 200).
  --seed <n>          First seed; round r of every row uses seed + r (default: 1).
  --skills <list>     Bot skill levels 0-1, one row set per level, the same for both sides
                      (default: 0.5,0.8).
  --skill <k,m>       One row set at keeper skill k and monkey skill m instead of --skills.
  --brain <name>      team (default) or legacy (the spike's bots, for comparison).
  --sensitivity <l>   Values to rerun ±20% on each home row (a map at a keeper count that plays it):
                      a comma list of ${Object.keys(SENSITIVITY).join(', ')}; all (default) or none.
  --set <k=v,...>     Run every row with these balance.ts values instead (numbers; a pair as a/b,
                      e.g. catchWindow=0.2/0.8), to check proposed values; balance.ts is not edited.
  --name <name>       Report file name: balance-<name>.md and .json (default: c6).
  --jobs <n>          Child processes running rows side by side (default: up to 4).
  --out <dir>         Where the report goes (default: the app's reports/); notes-<name>.md there,
                      if present, goes at the top of the Markdown report.
  --help              Show this help.
`;

interface Job {
  mapId: string;
  keepers: number;
  keeperSkill: number;
  monkeySkill: number;
  rounds: number;
  seed: number;
  brain: BotBrain;
  /** A sensitivity row: the key, factor and the BALANCE values set before loading. */
  vary?: { key: string; factor: number; values: Record<string, Value> };
  /** `--set` values, applied before `vary`. */
  set?: Record<string, Value>;
}

type Cell = SuiteResult['cells'][number];

/** One row, in a fresh child process (BALANCE overrides first, then the sim and maps load). */
async function runJob(job: Job): Promise<Cell> {
  if (job.set) Object.assign(BALANCE as Record<string, unknown>, job.set);
  if (job.vary) Object.assign(BALANCE as Record<string, unknown>, job.vary.values);
  const { mapById } = await import('../src/content/maps/index');
  const { runSuite } = await import('../src/shared/bots/harness');
  const { createBotWorld } = await import('../src/shared/bots/world');
  const { toZooMap } = await import('../src/shared/sim/map');
  const def = mapById(job.mapId);
  if (!def) throw new Error(`no map ${job.mapId}`);
  const map = toZooMap(def);
  // A field never changes, so a process playing many rounds on one map keeps every one.
  createBotWorld(map).fields.max = Infinity;
  const started = performance.now();
  const suite = runSuite({
    maps: [{ keepers: job.keepers, map }],
    rounds: job.rounds,
    seed: job.seed,
    keeperSkill: job.keeperSkill,
    monkeySkill: job.monkeySkill,
    brain: job.brain,
  });
  return { ...suite.cells[0]!, runS: (performance.now() - started) / 1000 };
}

// Child: run the one row it is sent and send the cell back.
if (process.argv.includes('--worker')) {
  process.once('message', (job: Job) => {
    void runJob(job).then(
      (cell) => process.send!(cell, () => process.exit(0)),
      (err: unknown) => {
        console.error(err);
        process.exit(1);
      },
    );
  });
} else void main();

async function main(): Promise<void> {
  const { KEEPER_COUNTS, allMaps, mapById, mapsFor } = await import('../src/content/maps/index');
  const { reportData, reportMarkdown, prettyJson } = await import('../src/shared/bots/report');
  const fail = (msg: string): never => {
    console.error(`harness: ${msg}\n\n${USAGE}`);
    process.exit(1);
  };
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
    opts.set(k, v!);
  }
  const known = [
    'map',
    'keepers',
    'rounds',
    'seed',
    'skills',
    'skill',
    'brain',
    'name',
    'jobs',
    'sensitivity',
    'set',
  ];
  for (const k of opts.keys()) if (![...known, 'out'].includes(k)) fail(`unknown option --${k}`);

  const int = (k: string, dflt: number, min: number): number => {
    const raw = opts.get(k);
    if (raw === undefined) return dflt;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min) fail(`--${k} must be an integer ≥ ${min}`);
    return n;
  };
  const level = (s: string): number => {
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 1) fail(`skill takes values from 0 to 1, got "${s}"`);
    return n;
  };
  const mapArg = opts.get('map') ?? 'all';
  const keepers = (opts.get('keepers') ?? '2,3,4').split(',').map((s) => {
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 4)
      fail(`--keepers takes counts from 1 to 4, got "${s}"`);
    return n;
  });
  const rounds = int('rounds', 200, 1);
  const seed = int('seed', 1, 0);
  const jobsN = int('jobs', Math.max(1, Math.min(4, availableParallelism())), 1);
  const name = opts.get('name') ?? 'c6';
  // --set: checked against BALANCE's own keys and shapes, then applied here too, so the
  // sensitivity values are ±20% of the set values.
  const set: Record<string, Value> = {};
  for (const pair of opts.get('set')?.split(',') ?? []) {
    const [k, raw] = pair.split('=') as [string, string | undefined];
    const cur = (BALANCE as Record<string, unknown>)[k];
    const nums = (raw ?? '').split('/').map(Number);
    const shapeOk = Array.isArray(cur)
      ? nums.length === cur.length
      : typeof cur === 'number' && nums.length === 1;
    if (!raw || !shapeOk || nums.some((n) => !Number.isFinite(n)))
      fail(`--set ${pair}: needs a numeric balance.ts key and a value of its shape`);
    set[k] = Array.isArray(cur) ? nums : nums[0]!;
  }
  Object.assign(BALANCE as Record<string, unknown>, set);
  const sensArg = opts.get('sensitivity') ?? 'all';
  const sensKeys =
    sensArg === 'none'
      ? []
      : sensArg === 'all'
        ? Object.keys(SENSITIVITY)
        : sensArg.split(',').map((k) => (SENSITIVITY[k] ? k : fail(`no sensitivity value "${k}"`)));
  if (!/^[\w.-]+$/.test(name)) fail('--name takes letters, digits, ".", "-" and "_"');
  let skills: { keeperSkill: number; monkeySkill: number }[];
  if (opts.has('skill')) {
    const ks = opts.get('skill')!.split(',').map(level);
    if (ks.length > 2) fail('--skill takes one value or two (keepers,monkey)');
    skills = [{ keeperSkill: ks[0]!, monkeySkill: ks[1] ?? ks[0]! }];
  } else
    skills = (opts.get('skills') ?? '0.5,0.8')
      .split(',')
      .map(level)
      .map((s) => ({ keeperSkill: s, monkeySkill: s }));
  const brain = (opts.get('brain') ?? 'team') as BotBrain;
  if (brain !== 'team' && brain !== 'legacy') fail('--brain is team or legacy');

  // A map's own keeper counts: the counts whose registry list holds it (zoo-r4 plays 3 and 4).
  const homesOf = (def: MapDef): number[] => KEEPER_COUNTS.filter((k) => mapsFor(k).includes(def));
  // Rows: each map at its keeper counts, then each skill. With `all`, a keeper count runs on its
  // own map and the neighbouring ring counts (SPEC §10.5): 2 keepers (zoo-r3) also on zoo-r2 and
  // zoo-r4, 3 and 4 keepers (zoo-r4) also on zoo-r3.
  const rows: { mapId: string; keepers: number }[] = [];
  if (mapArg === 'all') {
    for (const def of allMaps()) {
      const counts = keepers.filter((k) =>
        mapsFor(k).some((h) => Math.abs(h.rings.length - def.rings.length) <= 1),
      );
      for (const k of counts) rows.push({ mapId: def.id, keepers: k });
    }
  } else
    for (const id of mapArg.split(',')) {
      if (!mapById(id)) fail(`no map "${id}" in the registry`);
      for (const k of keepers) rows.push({ mapId: id, keepers: k });
    }
  if (!rows.length) fail('no map runs at those keeper counts');
  const jobs: Job[] = [];
  for (const sk of skills)
    for (const r of rows) jobs.push({ ...r, ...sk, rounds, seed, brain, set });
  const base = jobs.length;
  // Sensitivity: each home row again with one value ±20%.
  const homeRows = rows.filter((r) => homesOf(mapById(r.mapId)!).includes(r.keepers));
  for (const key of sensKeys)
    for (const factor of FACTORS) {
      const values = SENSITIVITY[key]!.apply(factor);
      for (const sk of skills)
        for (const r of homeRows)
          jobs.push({ ...r, ...sk, rounds, seed, brain, set, vary: { key, factor, values } });
    }

  const started = performance.now();
  const done: (Cell | undefined)[] = jobs.map(() => undefined);
  const log = (c: Cell, j: Job): void => {
    const s: Summary = c.summary;
    const vary = j.vary ? ` [${j.vary.key} ×${j.vary.factor}]` : '';
    console.log(
      `${s.mapId} × ${s.keepers} keepers, skill ${s.keeperSkill}/${s.monkeySkill}${vary}: ` +
        `catch ${Math.round(s.catchRate * 100)}%, median survival ${s.survivalS.median.toFixed(1)} s, ` +
        `spread ${s.spreadM.toFixed(1)} m (${(c.runS ?? 0).toFixed(1)} s)`,
    );
  };
  const finish = (): void => {
    const runS = (performance.now() - started) / 1000;
    const suite: SuiteResult = { cells: (done as Cell[]).slice(0, base) };
    const sensitivity: SensitivityCell[] = jobs.slice(base).map((j, i) => ({
      key: j.vary!.key,
      label: SENSITIVITY[j.vary!.key]!.label,
      factor: j.vary!.factor,
      values: j.vary!.values,
      summary: done[base + i]!.summary,
    }));
    const meta: ReportMeta = {
      date: new Date().toISOString().slice(0, 10),
      command: `pnpm --filter @pcg/catch-that-monkey harness -- ${args.join(' ')}`.trim(),
      map: mapArg,
      keepers,
      rounds,
      seed,
      skills,
      brain,
      runS: Math.round(runS),
      jobs: jobsN,
      homes: Object.fromEntries(
        allMaps()
          .map((d) => [d.id, homesOf(d)] as const)
          .filter(([, h]) => h.length),
      ),
      name,
      ...(Object.keys(set).length ? { set } : {}),
    };
    const outDir = opts.get('out') ?? fileURLToPath(new URL('../reports/', import.meta.url));
    mkdirSync(outDir, { recursive: true });
    const file = `${outDir.replace(/[\\/]$/, '')}/balance-${name}`;
    // Hand-written commentary kept beside the report (reports/notes-<name>.md), if there is one.
    const notesFile = `${outDir.replace(/[\\/]$/, '')}/notes-${name}.md`;
    const notes = existsSync(notesFile) ? readFileSync(notesFile, 'utf8') : undefined;
    writeFileSync(`${file}.md`, reportMarkdown(meta, suite, notes, sensitivity));
    writeFileSync(`${file}.json`, `${prettyJson(reportData(meta, suite, sensitivity))}\n`);
    console.log(
      `Wrote ${file}.md and .json (${jobs.length} rows × ${rounds} rounds, ${runS.toFixed(1)} s ` +
        `with ${jobsN} job${jobsN === 1 ? '' : 's'}).`,
    );
  };

  // Biggest maps first, so the slow rows don't start last.
  const order = jobs.map((_, i) => i).sort((a, b) => jobs[b]!.mapId.localeCompare(jobs[a]!.mapId));
  let next = 0;
  let running = 0;
  const self = fileURLToPath(import.meta.url);
  const launch = (): void => {
    while (running < jobsN && next < order.length) {
      const i = order[next++]!;
      running++;
      const child = fork(self, ['--worker'], { execArgv: process.execArgv });
      child.once('message', (cell: Cell) => {
        done[i] = cell;
        log(cell, jobs[i]!);
      });
      child.once('exit', (code) => {
        running--;
        if (code !== 0 || !done[i]) {
          console.error(`harness: row ${jobs[i]!.mapId} × ${jobs[i]!.keepers} failed (${code})`);
          process.exit(1);
        }
        if (done.every(Boolean)) finish();
        else launch();
      });
      child.send(jobs[i]!);
    }
  };
  launch();
}
