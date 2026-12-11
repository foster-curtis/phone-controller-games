// Headless harness (SPEC §7, §12.11; BUILD_PLAN CTM7, CTM15): runs bot rounds on the sim with no
// browser and prints a balance report. CTM0 stub: prints usage; CTM7 builds the runner.
// Run from the repo root: `pnpm --filter @pcg/catch-that-monkey harness --help`.

const USAGE = `Catch That Monkey! harness (stub until CTM7)

Usage: pnpm --filter @pcg/catch-that-monkey harness [options]

  --help            Show this help.
  --map <id>        A registry map (default: every map).
  --keepers <n>     Keeper count, 2-4 (default: every count).
  --rounds <n>      Rounds per map and count.
  --seed <n>        First seed.
`;

const args = process.argv.slice(2).filter((a) => a !== '--');
if (args.includes('--help') || args.includes('-h') || args.length === 0) {
  console.log(USAGE);
  process.exit(0);
}
console.error('The harness is a stub until CTM7. Run with --help for usage.');
process.exit(1);
