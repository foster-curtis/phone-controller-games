// Tone.js is lazy (SPEC §6.10.6, decision #6): only src/music/loadTone.ts reaches it, through a
// dynamic import. Anything else that pulled in a value import of 'tone' would put Tone in the
// host's main chunk.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = join(import.meta.dirname, '..', 'src');

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? tsFiles(join(dir, e.name))
      : e.name.endsWith('.ts')
        ? [join(dir, e.name)]
        : [],
  );
}

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');

// Static import / export statements naming 'tone' (or a tone subpath), type-only ones excepted.
const staticTone =
  /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s*)?['"]tone(?:\/[^'"]*)?['"]/m;
const dynamicTone = /\bimport\(\s*['"]tone['"]\s*\)/g;

describe('Tone.js import boundary', () => {
  const files = tsFiles(srcDir).map((path) => ({
    path: relative(srcDir, path).replaceAll('\\', '/'),
    // Comments may mention `import('tone')` (the types do); only code counts.
    text: stripComments(readFileSync(path, 'utf8')),
  }));

  it('finds the kit sources', () => {
    expect(files.some((f) => f.path === 'music/loadTone.ts')).toBe(true);
  });

  it('has no static value import of tone anywhere in src', () => {
    const offenders = files.filter((f) => staticTone.test(f.text)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it('reaches tone dynamically only from music/loadTone.ts', () => {
    const users = files.filter((f) => (f.text.match(dynamicTone) ?? []).length > 0);
    expect(users.map((f) => f.path)).toEqual(['music/loadTone.ts']);
  });

  it('the scan catches what it should', () => {
    const bad = [
      "import * as Tone from 'tone';",
      "import { Gain } from 'tone';",
      "import 'tone';",
      "export { Gain } from 'tone';",
      'import Tone, { type Gain } from "tone/build/esm/index.js";',
    ];
    for (const line of bad) expect(staticTone.test(line), line).toBe(true);
    const ok = ["import type * as Tone from 'tone';", "import type { Gain } from 'tone';"];
    for (const line of ok) expect(staticTone.test(line), line).toBe(false);
  });
});
