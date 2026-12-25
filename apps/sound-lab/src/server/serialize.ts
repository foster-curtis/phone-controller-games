// Bank file serializer (PLATFORM decision #14, Sunny Side SPEC §6.10.8): rewrites only the region
// between the BANK_BEGIN / BANK_END markers, in the exact layout documented in
// packages/audio-kit/src/bankFile.ts, then runs the whole file through Prettier so a Save of an
// unchanged bank is byte-identical. Pure except `serializeBank`, which calls Prettier.
import { BANK_BEGIN, BANK_END } from '@pcg/audio-kit';
import type { BankEntry, CueTuning, SoundBankFile, SoundStep, ZzfxParams } from '@pcg/audio-kit';
import { format, resolveConfig } from 'prettier';

const ID = /^[a-z][a-z0-9_]*$/;
const IND = '    '; // sounds entries sit four spaces in

const num = (n: unknown, where: string): string => {
  if (typeof n !== 'number' || !Number.isFinite(n))
    throw new Error(`${where}: not a finite number`);
  return Object.is(n, -0) ? '0' : String(n);
};
const str = (s: string): string =>
  `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const key = (k: string, where: string): string => {
  if (!ID.test(k)) throw new Error(`${where}: id '${k}' must match ${ID}`);
  return k;
};

const step = (s: { at: number; sound: string }, id: string): string =>
  `{ at: ${num(s.at, id)}, sound: ${str(s.sound)} }`;

/** Comments on a sequence step line are an extension of the documented layout (sunny-side's
 * countdown has one); they follow the step with the same id, `at` and sound. */
const stepKey = (id: string, s: SoundStep): string => `${id}@${s.at}:${s.sound}`;

const isParams = (e: BankEntry): e is ZzfxParams => Array.isArray(e);

/** One `sounds` entry, comment-free (the caller appends the comment). Sequences return many lines. */
function entryLines(
  id: string,
  entry: BankEntry,
  comment: string,
  stepComment: (s: SoundStep) => string,
): string[] {
  const c = comment ? ` // ${comment}` : '';
  const k = key(id, 'sounds');
  if (isParams(entry)) {
    return [`${IND}${k}: [${entry.map((n) => num(n, id)).join(', ')}],${c}`];
  }
  if ('layers' in entry) {
    return [`${IND}${k}: { layers: [${entry.layers.map((s) => step(s, id)).join(', ')}] },${c}`];
  }
  if ('sequence' in entry) {
    return [
      `${IND}${k}: { sequence: [${c}`,
      ...entry.sequence.map((s) => {
        const sc = stepComment(s);
        return `${IND}  ${step(s, id)},${sc ? ` // ${sc}` : ''}`;
      }),
      `${IND}] },`,
    ];
  }
  return [`${IND}${k}: { file: ${str(entry.file)} },${c}`];
}

const tuningObj = (id: string, t: CueTuning): string => {
  const parts: string[] = [];
  for (const [name, v] of Object.entries(t)) {
    if (v === undefined) continue;
    const w = `tuning.${id}.${name}`;
    if (name === 'bus') parts.push(`bus: ${str(String(v))}`);
    else if (name === 'scale') {
      const s = v as NonNullable<CueTuning['scale']>;
      const r = (x: readonly [number, number]) => `[${num(x[0], w)}, ${num(x[1], w)}]`;
      const inner = [s.volume && `volume: ${r(s.volume)}`, s.pitch && `pitch: ${r(s.pitch)}`];
      parts.push(`scale: { ${inner.filter(Boolean).join(', ')} }`);
    } else parts.push(`${name}: ${num(v, w)}`);
  }
  return `{ ${parts.join(', ')} }`;
};

/** The generated region: from `export const bank = {` to `} satisfies SoundBankFile;`, with `\n`. */
export function renderRegion(bank: SoundBankFile, comments: ReadonlyMap<string, string>): string {
  const out: string[] = ['export const bank = {', '  // prettier-ignore', '  sounds: {'];
  for (const [id, entry] of Object.entries(bank.sounds)) {
    out.push(
      ...entryLines(id, entry, comments.get(id) ?? '', (s) => comments.get(stepKey(id, s)) ?? ''),
    );
  }
  out.push('  },');
  const tun = Object.entries(bank.tuning);
  out.push(tun.length ? '  tuning: {' : '  tuning: {},');
  if (tun.length) {
    for (const [id, t] of tun) out.push(`    ${key(id, 'tuning')}: ${tuningObj(id, t)},`);
    out.push('  },');
  }
  const notes = Object.entries(bank.notes ?? {}).filter(([, v]) => v !== '');
  if (notes.length) {
    out.push('  notes: {');
    for (const [id, v] of notes) out.push(`    ${key(id, 'notes')}: ${str(v)},`);
    out.push('  },');
  }
  out.push('} satisfies SoundBankFile;');
  return out.join('\n') + '\n';
}

interface Region {
  /** Index just after the begin marker's line break. */
  start: number;
  /** Index of the start of the end marker's line. */
  end: number;
}

function findRegion(text: string): Region {
  const b = text.indexOf(BANK_BEGIN);
  const e = text.indexOf(BANK_END);
  if (b < 0 || e < 0 || e < b)
    throw new Error(`bank file: missing ${BANK_BEGIN} / ${BANK_END} markers`);
  if (text.indexOf(BANK_BEGIN, b + 1) >= 0 || text.indexOf(BANK_END, e + 1) >= 0) {
    throw new Error('bank file: duplicate markers');
  }
  const nl = text.indexOf('\n', b);
  const start = nl < 0 ? text.length : nl + 1;
  const end = text.lastIndexOf('\n', e) + 1;
  if (end < start) throw new Error('bank file: markers share a line');
  return { start, end };
}

/** Trailing `// …` comments of the `sounds` lines, by id (kept across Saves). */
export function extractComments(text: string): Map<string, string> {
  const { start, end } = findRegion(text);
  const out = new Map<string, string>();
  let seq = '';
  for (const line of text.slice(start, end).split('\n')) {
    const sm = /^ {6}\{ at: (-?[\d.]+), sound: '([^']+)' \},\s*\/\/ (.*)$/.exec(line);
    if (sm && seq) out.set(`${seq}@${sm[1]}:${sm[2]}`, sm[3]!.trim());
    const m = /^ {4}([a-z][a-z0-9_]*): /.exec(line);
    if (!m) continue;
    seq = m[1]!;
    const at = line.lastIndexOf(' // ');
    if (at < 0) continue;
    const before = line.slice(0, at);
    if ((before.match(/'/g)?.length ?? 0) % 2 === 0 && /[,[]$/.test(before)) {
      out.set(m[1]!, line.slice(at + 4).trim());
    }
  }
  return out;
}

/** Evaluates the region's `bank` literal (a local, trusted file). */
export function parseBankText(text: string): SoundBankFile {
  const { start, end } = findRegion(text);
  const body = text
    .slice(start, end)
    .replace(/^\s*export const bank =/, '')
    .replace(/satisfies SoundBankFile;\s*$/, '');
  return new Function(`return (${body})`)() as SoundBankFile;
}

/** Normalizes for comparison: drops empty notes. */
const norm = (b: SoundBankFile): string =>
  JSON.stringify({
    sounds: Object.entries(b.sounds),
    tuning: Object.entries(b.tuning),
    notes: Object.entries(b.notes ?? {}).filter(([, v]) => v !== ''),
  });

/** The file text with the region replaced, before Prettier. */
export function replaceRegion(text: string, bank: SoundBankFile): string {
  const r = findRegion(text);
  return text.slice(0, r.start) + renderRegion(bank, extractComments(text)) + text.slice(r.end);
}

export interface SerializeOptions {
  /** Absolute path, for Prettier's config lookup and parser. */
  filepath: string;
}

/** The new file text: region replaced, whole file formatted, and the result checked. */
export async function serializeBank(
  text: string,
  bank: SoundBankFile,
  { filepath }: SerializeOptions,
): Promise<string> {
  const config = (await resolveConfig(filepath)) ?? {};
  const out = await format(replaceRegion(text, bank), { ...config, filepath });
  let back: SoundBankFile;
  try {
    back = parseBankText(out);
  } catch (err) {
    throw new Error(`serialized bank does not parse: ${(err as Error).message}`, { cause: err });
  }
  if (norm(back) !== norm(bank)) throw new Error('serialized bank differs from the input');
  return out;
}
