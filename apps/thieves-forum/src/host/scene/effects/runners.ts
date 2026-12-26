// Who gets speed lines (SPEC §6.11, §6.14, §6.16; BUILD_PLAN TF20). Phaser-free, so the disguise rule is
// tested headless: in a round only guards on alert, never a citizen, however fast; every runner once
// the end-of-round rush starts.
import type { WorldView } from '../../sim/snapshot';
import type { SceneEntityId } from '../types';

/** Who leaves speed lines this frame. */
export function runners(view: WorldView): { id: SceneEntityId; facing: number }[] {
  const rush = view.phase === 'rush';
  const guards = view.guards.filter((g) => g.gait === 'jog' && (g.cone.alert || rush));
  const fleeing = rush ? view.characters.filter((c) => c.gait === 'jog' || c.gait === 'run') : [];
  return [...guards, ...fleeing];
}
