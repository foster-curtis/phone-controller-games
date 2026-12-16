// Headless harness (SPEC §7, §10.5, §12.11; BUILD_PLAN CTM7, CTMR6, CTM15): runs seeded bot rounds
// on the sim with no browser and writes the balance report, `reports/balance-<name>.md` and `.json`
// (`--name c3` by default, the report for the C3 checkpoint). The rounds and numbers come from
// src/shared/bots/harness.ts (unit-tested); this file parses the command line, splits the rows
// over child processes (one row = one map × keeper count × skill; each row's rounds are seeded the
// same wherever it runs, so the report doesn't depend on --jobs) and writes the files.
// Run from the repo root: `pnpm --filter @pcg/catch-that-monkey harness -- --help`.
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { KEEPER_COUNTS, allMaps, mapById, mapsFor } from '../src/content/maps/index';
import type { BotBrain } from '../src/shared/bots/index';
import {
  neighbourCounts,
  runSuite,
  type SuiteResult,
  type Summary,
} from '../src/shared/bots/harness';
import { prettyJson, reportData, reportMarkdown, type ReportMeta } from '../src/shared/bots/report';
import { createBotWorld } from '../src/shared/bots/world';
import { toZooMap } from '../src/shared/sim/map';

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
  --name <name>       Report file name: balance-<name>.md and .json (default: c3).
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
}

type Cell = SuiteResult['cells'][number];

/** One row in this process (the child's work, and the --jobs 1 path). */
function runJob(job: Job): Cell {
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
    process.send!(runJob(job), () => process.exit(0));
  });
} else main();

function main(): void {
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
  const known = ['map', 'keepers', 'rounds', 'seed', 'skills', 'skill', 'brain', 'name', 'jobs'];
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
  const name = opts.get('name') ?? 'c3';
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

  // Rows: each map at its keeper counts, then each skill.
  const rows: { mapId: string; keepers: number }[] = [];
  if (mapArg === 'all') {
    for (const def of allMaps()) {
      const home = KEEPER_COUNTS.find((k) => mapsFor(k).includes(def));
      const counts = home === undefined ? keepers : neighbourCounts(home, keepers);
      for (const k of counts) rows.push({ mapId: def.id, keepers: k });
    }
  } else
    for (const id of mapArg.split(',')) {
      if (!mapById(id)) fail(`no map "${id}" in the registry`);
      for (const k of keepers) rows.push({ mapId: id, keepers: k });
    }
  if (!rows.length) fail('no map runs at those keeper counts');
  const jobs: Job[] = [];
  for (const sk of skills) for (const r of rows) jobs.push({ ...r, ...sk, rounds, seed, brain });

  const started = performance.now();
  const done: (Cell | undefined)[] = jobs.map(() => undefined);
  const log = (c: Cell): void => {
    const s: Summary = c.summary;
    console.log(
      `${s.mapId} × ${s.keepers} keepers, skill ${s.keeperSkill}/${s.monkeySkill}: ` +
        `catch ${Math.round(s.catchRate * 100)}%, median survival ${s.survivalS.median.toFixed(1)} s, ` +
        `spread ${s.spreadM.toFixed(1)} m (${(c.runS ?? 0).toFixed(1)} s)`,
    );
  };
  const finish = (): void => {
    const runS = (performance.now() - started) / 1000;
    const suite: SuiteResult = { cells: done as Cell[] };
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
        KEEPER_COUNTS.flatMap((k) => mapsFor(k).map((d) => [d.id, k] as const)),
      ),
    };
    const outDir = opts.get('out') ?? fileURLToPath(new URL('../reports/', import.meta.url));
    mkdirSync(outDir, { recursive: true });
    const base = `${outDir.replace(/[\\/]$/, '')}/balance-${name}`;
    // Hand-written commentary kept beside the report (reports/notes-<name>.md), if there is one.
    const notesFile = `${outDir.replace(/[\\/]$/, '')}/notes-${name}.md`;
    const notes = existsSync(notesFile) ? readFileSync(notesFile, 'utf8') : undefined;
    writeFileSync(`${base}.md`, reportMarkdown(meta, suite, notes));
    writeFileSync(`${base}.json`, `${prettyJson(reportData(meta, suite))}\n`);
    console.log(
      `Wrote ${base}.md and .json (${jobs.length} rows × ${rounds} rounds, ${runS.toFixed(1)} s ` +
        `with ${jobsN} job${jobsN === 1 ? '' : 's'}).`,
    );
  };

  if (jobsN === 1) {
    jobs.forEach((j, i) => log((done[i] = runJob(j))));
    finish();
    return;
  }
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
        log(cell);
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
