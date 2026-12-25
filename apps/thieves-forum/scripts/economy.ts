// Economy harness (SPEC §7 fee rule, §12.9; BUILD_PLAN TF17, TF17-fix-1, TF17-fix-4): seeded bots play whole matches
// headless under the C5 rules, at the balance sheet's round length (210 s), and the balance report is written to `docs/economy-report.md` (Markdown, with the report's JSON at
// its end; `--json <path>` also writes the JSON on its own). A report, not a gate: it exits 0 whatever
// the numbers say, and non-zero only on a bad argument or a crash.
//
//   pnpm --filter @pcg/thieves-forum exec tsx scripts/economy.ts --players 4 --seeds 20 --skill 0.5
//
// Options: --players N (2–8), --seeds N (matches; seeds --seed-from … +N−1, default 1), --rounds N
// (default the balance sheet's 3), --skill a[,b…] (cycled over the players), --bots preset[,…]
// (cycled; presets: balanced, thief, pickpocket, trader, watcher), --weights grab=3,tip=0,… (applied
// over every bot's preset weights), --seconds N (round length), --out <md>, --json <path>, --no-c5 (skip
// the before/after C5 sections, which play the same seeds at skills 0.2, 0.5 and 0.8 as well).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT } from '../src/content';
import { parseWeights, PRESET_WEIGHTS, type BotSpec } from '../src/host/sim/bots';
import { buildC5, c5Markdown, SKILLS } from '../src/host/sim/bots/c5';
import { runHarness } from '../src/host/sim/bots/harness';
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
  const play = (skill?: number) =>
    runHarness({
      players,
      seeds,
      rounds,
      bots: skill === undefined ? bots : bots.map((s) => ({ ...s, skill })),
      roundMs: seconds * 1000,
    });
  const run = play();
  const report = buildReport(run);
  // Before and after C5: the same seeds at each skill (the main run is reused where it has that skill).
  const c5 = process.argv.includes('--no-c5')
    ? null
    : buildC5(
        new Map(SKILLS.map((k) => [k, bots.every((s) => s.skill === k) ? run : play(k)] as const)),
      );
  const command = `pnpm --filter @pcg/thieves-forum exec tsx scripts/economy.ts ${process.argv
    .slice(2)
    .join(' ')}`.trim();
  const json = JSON.stringify(c5 ? { ...report, c5 } : report, null, 2);
  const md = `${reportMarkdown(report, command, c5 ? c5Markdown(c5) : [])}\n## Data (JSON)\n\n\`\`\`json\n${json}\n\`\`\`\n`;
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
    `economy: ${run.players.length} player-rounds; thief ${f.thiefPerMin} d/min → tip fee ${f.tipFee.proposed} d, wrong grab ${f.wrongGrab.proposed} d, pickpocket ${f.pickpocket.proposed[0]}–${f.pickpocket.proposed[1]} d; flagged (> 70%): ${flagged.join(', ') || 'none'}; wrote ${out}`,
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
