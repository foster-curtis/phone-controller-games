// Pickpocket and tip-off hook group (BUILD_PLAN TF14; e2e `tf14-tipoff.spec.ts`; SPEC §6.8, §6.13): the
// last tip sheet sent to a phone (hit areas with their characters), standing an NPC still somewhere,
// a forced NPC glance on a player's next pickpocket, and an NPC's sim state. Debug only: these name
// players and characters, so nothing outside `?debug=1` may reach them (SPEC §6.11).
import type { HookGroup } from '../debug';
import { lastSheet } from '../net/snapshot';
import { forceGlance } from '../sim/pickpocket';
import type { Character } from '../sim/types';

const tf14: HookGroup = (rt, register) => {
  let glanceFor: string[] = [];
  const world = () => rt.sim()?.world ?? null;
  const npcOf = (id: number): Character | null =>
    world()?.characters.find((c) => c.id === id && c.control.k === 'npc') ?? null;

  /** The last tip sheet sent to `player`: snapshot hit areas (px) with each target's character id. */
  register('tipSheet', (player: string) => {
    const s = lastSheet(player);
    if (!s) return null;
    return {
      tip: s.tip,
      hits: s.hits.map((h) => ({
        ...h,
        character: s.targets.find((t) => t.targetId === h.targetId)?.character ?? null,
      })),
    };
  });

  /**
   * Moves the NPC nearest (x, y) there, facing `facing` (radians), and keeps it standing for `ms` (sim
   * time; its mind pauses). Returns its id, or null with no NPC on the map.
   */
  register('standNpc', (x: number, y: number, facing: number, ms = 60_000) => {
    const w = world();
    if (!w) return null;
    let best: Character | null = null;
    let bd = Infinity;
    for (const c of w.characters) {
      if (c.control.k !== 'npc' || c.activity.k !== 'free' || c.npc.state === 'entering') continue;
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return null;
    Object.assign(best, { x, y, vx: 0, vy: 0, facing });
    best.npc.state = 'wandering';
    best.npc.glance = null;
    const nav = best.npc.nav;
    if (nav) {
      nav.leg = 'none';
      nav.path = [];
      nav.alley = -1;
      nav.pauseUntil = w.tick + Math.round(ms / (1000 / 60));
      // Drop a look-around under way, so the mind doesn't turn him back (BUILD_PLAN §7 [TF14-fix-1]).
      nav.faceTo = null;
      nav.looks = 0;
      nav.moment = 'none';
    }
    return best.id;
  });

  /** An NPC's sim state (pose, facing, activity, glance stage and target). */
  register('npcState', (id: number) => {
    const c = npcOf(id);
    if (!c) return null;
    return {
      x: c.x,
      y: c.y,
      facing: c.facing,
      pose: c.pose,
      activity: c.activity.k,
      glance: c.npc.glance ? { stage: c.npc.glance.stage, at: c.npc.glance.at } : null,
    };
  });

  /** When `player` next holds PICKPOCKET on an NPC, it winds up a glance on the next step. */
  register('npcGlanceOnHold', (player: string) => void glanceFor.push(player));

  rt.onStep((sim) => {
    if (glanceFor.length === 0) return;
    const w = sim.world;
    glanceFor = glanceFor.filter((p) => {
      const id = rt.characterOf(p);
      const h = w.holds.find((x) => x.actor === id && x.result === null && x.kind === 'pickpocket');
      return !(h && forceGlance(w, h.id, w.tick));
    });
  });
};

export default tf14;
