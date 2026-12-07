// Tip-off and pickpocket host wiring (SPEC §6.8, §6.13, §6.17, §12.6; BUILD_PLAN TF14): the tip handlers
// and the PICKPOCKET provider are in the registries; a sheet's hit-area targets exclude the tipper and
// are numbered in screen order (never entity ids); `tipOpen` records the sheet in the sim at once.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../content';
import type { HostMsg } from '../../../shared/messages';
import type { SimCommand } from '../../sim/types';
import { createSim } from '../../sim/world';
import { roundStart } from '../../sim/__tests__/helpers';
import { loadContextProviders, loadHandlers, mainAction } from '../registry';
import { openTip, sheetTargets } from '../snapshot';
import type { HandlerCtx } from '../types';

function playing(players = 3) {
  const sim = createSim(roundStart(3, players));
  sim.world.phase = 'play';
  return sim;
}

describe('tip-off wiring', () => {
  it('registers the tip-off and blob-ack handlers and the PICKPOCKET provider', () => {
    const h = loadHandlers();
    for (const t of ['tipOpen', 'tipSend', 'tipCancel', 'blobAck'])
      expect(h.get(t as never)?.t, t).toBe(t);
    expect(loadContextProviders().map((p) => p.action)).toContain('pickpocket');
  });

  it('PICKPOCKET shows behind someone within reach, blank otherwise', () => {
    const sim = playing(2);
    const a = sim.world.characters[0]!;
    const b = sim.world.characters[1]!;
    Object.assign(b, { x: 20, y: 14, facing: 0 });
    Object.assign(a, { x: 19.3, y: 14, facing: 0 });
    const providers = loadContextProviders();
    const input = { world: sim.world, character: a, content: CONTENT };
    expect(mainAction(providers, input)).toBe('pickpocket');
    Object.assign(a, { x: 25 });
    expect(mainAction(providers, input)).toBeNull();
  });

  it('targets: every character but the tipper, numbered 1… left to right, not by entity id', () => {
    const sim = playing(3);
    const [p1, p2, p3] = sim.world.characters;
    Object.assign(p1!, { x: 30, y: 14 });
    Object.assign(p2!, { x: 5, y: 14 });
    Object.assign(p3!, { x: 15, y: 28 });
    const { boxes, targets } = sheetTargets(sim.world, p3!.id);
    expect(targets).toEqual([
      { targetId: 1, character: p2!.id },
      { targetId: 2, character: p1!.id },
    ]);
    expect(boxes.map((b) => b.id)).toEqual([1, 2]);
    // Boxes stand on the foot point in TV canvas px (48 px tiles, ground factor 0.6).
    expect(boxes[0]!.y + boxes[0]!.h).toBeCloseTo(14 * 48 * 0.6, 6);
    expect(boxes[0]!.x + boxes[0]!.w / 2).toBeCloseTo(5 * 48, 6);
  });

  it('tipOpen queues the sheet for the next step (no capture: no image, the sheet still opens)', async () => {
    const sim = playing(2);
    const cmds: SimCommand[] = [];
    const sent: HostMsg[] = [];
    const ctx = {
      now: () => 0,
      world: () => sim.world,
      character: (p: string) =>
        sim.world.characters.find((c) => c.control.k !== 'npc' && c.control.playerId === p) ?? null,
      playing: () => true,
      command: (c: SimCommand) => void cmds.push(c),
      match() {},
      send: (m: HostMsg) => void sent.push(m),
      resync() {},
      inputs: null as never,
    } satisfies HandlerCtx;
    await openTip(ctx, 'p2');
    expect(cmds).toHaveLength(1);
    const open = cmds[0]!;
    if (open.k !== 'tipOpen') throw new Error(open.k);
    expect(open.targets.map((t) => t.character)).toEqual([1]);
    sim.step(new Map(), cmds);
    expect(sim.world.tips).toHaveLength(1);
    expect(sim.world.characters[1]!.activity.k).toBe('tipping');
    expect(sent).toEqual([]);
  });
});
