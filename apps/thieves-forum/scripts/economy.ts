// Economy harness (SPEC §7 fee rule, §12.9; BUILD_PLAN TF17, TF17-fix-1, TF17-fix-4, TF17-fix-5): seeded
// bots play whole matches headless at the balance sheet's round length (210 s), and the balance report is
// written to `docs/economy-report.md` (Markdown, with the report's JSON at its end; `--json <path>` also
// writes the JSON on its own). A report, not a gate: it exits 0 whatever the numbers say, and non-zero
// only on a bad argument or a crash. The matches are shared out to child processes (`--jobs N`, default
// one per CPU core) and put back in seed order, so the output doesn't depend on how many there are.
//
//   pnpm --filter @pcg/thieves-forum exec tsx scripts/economy.ts --players 4 --seeds 20 --skill 0.5
//
// Options: --players N (2–8), --seeds N (matches; seeds --seed-from … +N−1, default 1), --rounds N
// (default the balance sheet's 3), --skill a[,b…] (cycled over the players), --bots preset[,…]
// (cycled; presets: balanced, thief, pickpocket, trader, watcher), --weights grab=3,tip=0,… (applied
// over every bot's preset weights), --seconds N (round length), --out <md>, --json <path>, --jobs N,
// --no-follow-up (skip the first section, which plays the same seeds at skills 0.2, 0.5 and 0.8 under two
// policies: about 12 minutes on 4 cores with it, 2 without).
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT } from '../src/content';
import { parseWeights, PRESET_WEIGHTS, type BotSpec } from '../src/host/sim/bots';
import { buildFollowUp, followUpMarkdown, SKILLS } from '../src/host/sim/bots/followUp';
import { runHarness, type HarnessConfig, type HarnessRun } from '../src/host/sim/bots/harness';
import { buildReport, reportMarkdown } from '../src/host/sim/bots/report';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BOTS = ['balanced', 'thief', 'pickpocket', 'watcher'];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function num(name: string, def: number, min: number, max: number): number {
  const v = arg(name);
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`--${name} must be ${min}–${max}`);
  return n;
}

/** Options (with a value) that don't change the report, so its "Regenerate with" line leaves them out. */
const NOT_PLAY = ['--out', '--json', '--jobs'];

/** Seeds a child process plays at a time. */
const CHUNK = 4;

/** One chunk of matches in a child process (this file with `--worker`). */
function playApart(config: HarnessConfig): Promise<HarnessRun> {
  return new Promise((done, fail) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker'], {
      execArgv: process.execArgv,
    });
    let run: HarnessRun | null = null;
    child.once('message', (m) => {
      run = m as HarnessRun;
      child.disconnect();
    });
    child.once('error', fail);
    child.once('exit', (code) => (run ? done(run) : fail(new Error(`worker exited (${code})`))));
    child.send(config);
  });
}

/** Plays every config, `jobs` chunks at a time; each run is the same as `runHarness(config)`. */
async function playAll(configs: readonly HarnessConfig[], jobs: number): Promise<HarnessRun[]> {
  const parts = configs.map((c) =>
    Array.from({ length: Math.ceil(c.seeds.length / CHUNK) }, (_, i) => ({
      ...c,
      seeds: c.seeds.slice(i * CHUNK, (i + 1) * CHUNK),
    })),
  );
  const got: HarnessRun[][] = parts.map(() => []);
  const queue = parts.flatMap((ps, c) => ps.map((config, i) => ({ config, c, i })));
  const work = async () => {
    for (let q = queue.shift(); q; q = queue.shift()) got[q.c]![q.i] = await playApart(q.config);
  };
  await Promise.all(Array.from({ length: jobs }, work));
  return got.map((runs, c) => ({
    config: { ...runs[0]!.config, seeds: [...configs[c]!.seeds] },
    players: runs.flatMap((r) => r.players),
    rounds: runs.flatMap((r) => r.rounds),
  }));
}

async function main(): Promise<void> {
  const players = num('players', 4, 2, 8);
  const count = num('seeds', 20, 1, 1000);
  const from = num('seed-from', 1, 0, 0x7fffffff);
  const rounds = num('rounds', CONTENT.balance.match.rounds, 1, 10);
  const seconds = num('seconds', CONTENT.balance.match.roundMs / 1000, 10, 600);
  const skills = (arg('skill') ?? '0.5').split(',').map((s) => {
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error('--skill values must be 0–1');
    return n;
  });
  const names = (arg('bots') ?? DEFAULT_BOTS.join(',')).split(',');
  const override = arg('weights');
  const slots = Math.max(names.length, skills.length);
  const bots: BotSpec[] = Array.from({ length: slots }, (_, i) => {
    const name = names[i % names.length]!;
    const base = PRESET_WEIGHTS[name];
    if (!base) throw new Error(`unknown bot preset "${name}"`);
    return {
      id: name,
      skill: skills[i % skills.length]!,
      weights: override ? parseWeights(override, base) : base,
    };
  });
  const seeds = Array.from({ length: count }, (_, i) => from + i);
  const jobs = num('jobs', availableParallelism(), 1, 64);
  const config = (specs: readonly BotSpec[]): HarnessConfig => ({
    players,
    seeds,
    rounds,
    bots: specs,
    roundMs: seconds * 1000,
  });
  // The follow-up section: the same seeds at each skill, by bots that let go at every warning (the main
  // run is reused where it has that skill) and bots that hold on when the bar fills first.
  const withFollowUp = !process.argv.includes('--no-follow-up');
  const skillSets = withFollowUp ? [...SKILLS] : [];
  const others = skillSets.filter((skill) => bots.some((s) => s.skill !== skill));
  const [run, ...plays] = await playAll(
    [
      config(bots),
      ...others.map((skill) => config(bots.map((s) => ({ ...s, skill })))),
      ...skillSets.map((skill) => config(bots.map((s) => ({ ...s, skill, holdsOn: true })))),
    ],
    jobs,
  );
  const report = buildReport(run!);
  const followUp = withFollowUp
    ? buildFollowUp({
        letsGo: new Map(skillSets.map((k) => [k, plays[others.indexOf(k)] ?? run!])),
        holdsOn: new Map(skillSets.map((k, i) => [k, plays[others.length + i]!])),
      })
    : null;
  const command = `pnpm --filter @pcg/thieves-forum exec tsx scripts/economy.ts ${process.argv
    .slice(2)
    .filter((a, i, all) => ![a, all[i - 1]].some((x) => x && NOT_PLAY.includes(x)))
    .join(' ')}`.trim();
  const json = JSON.stringify(followUp ? { ...report, followUp } : report, null, 2);
  const md = `${reportMarkdown(report, command, followUp ? followUpMarkdown(followUp) : [])}\n## Data (JSON)\n\n\`\`\`json\n${json}\n\`\`\`\n`;
  const out = resolve(arg('out') ?? resolve(APP, 'docs/economy-report.md'));
  // Prettier keeps the committed report passing `format:check`; formatting is layout only.
  const prettier = await import('prettier');
  const options = (await prettier.resolveConfig(out)) ?? {};
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await prettier.format(md, { ...options, filepath: out }));
  const jsonOut = arg('json');
  if (jsonOut) writeFileSync(resolve(jsonOut), `${json}\n`);
  const f = report.fees;
  const flagged = report.methods.filter((m) => m.flagged).map((m) => m.id);
  console.log(
    `economy: ${run!.players.length} player-rounds; thief ${f.thiefPerMin} d/min → tip fee ${f.tipFee.proposed} d, wrong grab ${f.wrongGrab.proposed} d, pickpocket ${f.pickpocket.proposed[0]}–${f.pickpocket.proposed[1]} d; flagged (> 70%): ${flagged.join(', ') || 'none'}; wrote ${out}`,
  );
}

if (process.argv.includes('--worker'))
  process.once('message', (m) => process.send!(runHarness(m as HarnessConfig)));
else
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
