// Save endpoint logic (PLATFORM decision #14): POST { game, bank } writes apps/<game>/src/audio/
// sounds.ts and nothing else. Separate from the Vite plugin so tests can call it directly.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { BANK_PATH_PATTERN, bankPath } from '@pcg/audio-kit';
import type { SaveResponse, SoundBankFile } from '@pcg/audio-kit';
import { parseBankText, serializeBank } from './serialize';

const GAME = /^[a-z0-9][a-z0-9-]*$/;

/** Repo-relative bank path for `game`, or an error string. */
export function resolveBank(root: string, game: unknown): { rel: string; abs: string } | string {
  if (typeof game !== 'string' || !GAME.test(game)) return `bad game '${String(game)}'`;
  const rel = bankPath(game);
  if (!BANK_PATH_PATTERN.test(rel)) return `path not allowed: ${rel}`;
  if (!existsSync(join(root, 'apps', game, 'package.json'))) return `unknown app '${game}'`;
  const abs = join(root, ...rel.split('/'));
  if (!abs.startsWith(root + sep) || !existsSync(abs)) return `no bank file at ${rel}`;
  return { rel, abs };
}

export async function handleSave(
  root: string,
  method: string,
  body: string,
): Promise<SaveResponse> {
  if (method !== 'POST') return { ok: false, error: 'POST only' };
  let req: { game?: unknown; bank?: unknown };
  try {
    req = JSON.parse(body) as typeof req;
  } catch {
    return { ok: false, error: 'bad JSON' };
  }
  if (typeof req !== 'object' || req === null) return { ok: false, error: 'bad request' };
  const where = resolveBank(root, req.game);
  if (typeof where === 'string') return { ok: false, error: where };
  const bank = req.bank as SoundBankFile | undefined;
  if (!bank || typeof bank.sounds !== 'object' || typeof bank.tuning !== 'object') {
    return { ok: false, error: 'bad bank' };
  }
  try {
    const text = readFileSync(where.abs, 'utf8');
    const next = await serializeBank(text, bank, { filepath: where.abs });
    const changed = next !== text;
    if (changed) writeFileSync(where.abs, next);
    return { ok: true, path: where.rel, changed };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** The bank as it is on disk now (Revert, and reload after an outside edit). */
export function readBank(root: string, game: string): SoundBankFile | string {
  const where = resolveBank(root, game);
  if (typeof where === 'string') return where;
  try {
    return parseBankText(readFileSync(where.abs, 'utf8'));
  } catch (err) {
    return (err as Error).message;
  }
}
