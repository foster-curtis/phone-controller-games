// Bank helpers (SPEC §6.10): entry kinds and ZzFX rendering. AU1 implements rendering (a vendored
// copy of ZzFX 1.4.0's `buildSamples`, MIT, parity-tested against the npm package).
import type { BankEntry, BankEntryKind } from '../types';

/**
 * ZzFX's own master level (`ZZFX.volume`), baked into every rendered buffer so sounds play as loud
 * as in the ZzFX designer (the brief's peaks were measured this way).
 */
export const ZZFX_VOLUME = 0.3;

export function entryKind(entry: BankEntry): BankEntryKind {
  if (Array.isArray(entry)) return 'zzfx';
  if ('layers' in entry) return 'layered';
  if ('sequence' in entry) return 'sequence';
  return 'file';
}
