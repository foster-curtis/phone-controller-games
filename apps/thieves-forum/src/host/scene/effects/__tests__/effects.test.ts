// Who leaves speed lines (SPEC §6.11, §6.14, §6.16; BUILD_PLAN TF20): in a round only guards on alert,
// never a citizen, because a running player must get nothing an NPC lacks; everyone running in the rush.
import { describe, expect, it } from 'vitest';
import type { CharacterView, GuardView, WorldView } from '../../../sim/snapshot';
import { runners } from '../runners';

const GAITS = ['idle', 'shuffle', 'walk', 'brisk', 'jog', 'run'] as const;

function view(phase: WorldView['phase']): WorldView {
  const characters = GAITS.map(
    (gait, i) => ({ id: i + 1, gait, facing: 0, x: 0, y: 0 }) as CharacterView,
  );
  const guard = (id: number, gait: GuardView['gait'], alert: boolean) =>
    ({ id, gait, facing: 0, cone: { dir: 0, range: 1, halfAngle: 1, alert } }) as GuardView;
  const guards = [guard(11, 'jog', true), guard(12, 'jog', false), guard(13, 'walk', true)];
  return { phase, characters, guards } as unknown as WorldView;
}

const ids = (phase: WorldView['phase']) => runners(view(phase)).map((r) => r.id);

describe('speed lines', () => {
  it('follow only charging guards during a round, whatever the citizens do', () => {
    for (const phase of ['opening', 'play', 'handsUp'] as const) expect(ids(phase)).toEqual([11]);
  });

  it('follow every runner in the end-of-round rush', () => {
    expect(ids('rush')).toEqual([11, 12, 5, 6]);
  });
});
