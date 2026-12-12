// One sim, two callers (SPEC §2, §4; BUILD_PLAN CTM2): the monkey's chunk and the host resolve to
// the very same src/shared/sim/sim.ts, and no copy of the sim exists under src/controller/.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SIM = join(SRC, 'shared/sim/sim.ts');

/** Relative import specifiers in a TS file (static and dynamic, type-only skipped). */
function relImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  const re =
    /(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  for (const m of text.matchAll(re)) {
    if (m[1]) continue;
    out.push((m[2] ?? m[3])!);
  }
  return out;
}

function resolveTs(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, join(base, 'index.ts')])
    if (existsSync(c) && statSync(c).isFile() && c.endsWith('.ts')) return c;
  return null;
}

/** Every app source file reachable from `entry` through relative imports. */
function graph(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const spec of relImports(f)) {
      const r = resolveTs(f, spec);
      if (r) stack.push(r);
    }
  }
  return seen;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

describe('the monkey predicts with the host sim (§4)', () => {
  it('reaches src/shared/sim/sim.ts from the monkey chunk and from the host', () => {
    const monkey = graph(join(SRC, 'controller/monkey/index.ts'));
    const host = graph(join(SRC, 'host/main.ts'));
    expect(monkey.has(join(SRC, 'controller/monkey/scene.ts'))).toBe(true);
    expect(monkey.has(SIM)).toBe(true);
    expect(host.has(SIM)).toBe(true);
  });

  it('has no copy of the sim under src/controller/', () => {
    const files = walk(join(SRC, 'controller')).filter(
      (f) => f.endsWith('.ts') && !f.includes('__tests__'),
    );
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(f.endsWith('/sim.ts'), f).toBe(false);
      expect(/function\s+(createSim|restoreSim|simFrom|stepMonkey|moveBody)\b/.test(text), f).toBe(
        false,
      );
    }
  });
});
