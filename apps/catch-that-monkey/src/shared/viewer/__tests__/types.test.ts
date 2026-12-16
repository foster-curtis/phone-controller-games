// Viewer formats (SPEC §12.5) mirror the sim without importing it: these assignments fail to
// compile (typecheck) if the two drift apart.
import { describe, expect, it } from 'vitest';
import type { KeeperState, MonkeyState, SimPhase } from '../../sim/types';
import {
  SNAPSHOT_BUDGET_BYTES,
  type KeeperSnap,
  type MonkeySnap,
  type SnapshotPhase,
} from '../types';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const monkeyMatches: Same<MonkeyState, MonkeySnap> = true;
const phaseMatches: Same<SimPhase, SnapshotPhase> = true;
type KeeperPart = Pick<KeeperState, 'pos' | 'facing' | 'mode' | 'modeStart' | 'slide'>;
const keeperMatches: Same<KeeperPart, Omit<KeeperSnap, 'connected'>> = true;

describe('viewer types (§12.5)', () => {
  it('mirror the sim types', () => {
    expect([monkeyMatches, phaseMatches, keeperMatches]).toEqual([true, true, true]);
  });

  it('budget a snapshot at 2 KB', () => {
    expect(SNAPSHOT_BUDGET_BYTES).toBe(2048);
  });
});
