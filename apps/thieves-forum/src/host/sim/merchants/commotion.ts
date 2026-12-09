// Commotion near a stall (SPEC §6.6, §7 "Commotion step-out"; §11 #43; TF8-fix-2): a THIEF! shout (an
// NPC pointing at a pickpocket, a merchant's catch) or a catch (a thief in the caught beat). Events are
// cleared every step and the shouts and catches of the pickpocket and catches steps come after the
// merchants step, so a new commotion is found from world state instead: each pointing NPC, shouting
// merchant and caught thief is one event (keyed by who and until when), seen once.
import type { Vec2 } from '../../../content/types';
import type { Tick, World } from '../types';

export interface Commotion {
  /** Who and until when: one event per shout or catch. */
  key: string;
  at: Vec2;
  /** The merchant who shouted, if it was a merchant (he doesn't step out for his own catch). */
  by: number | null;
  until: Tick;
}

/** Every shout and catch going on now. */
export function commotionsNow(w: World): Commotion[] {
  const out: Commotion[] = [];
  for (const c of w.characters) {
    const a = c.activity;
    if (a.k === 'pointing' && a.until > w.tick)
      out.push({ key: `p${c.id}:${a.until}`, at: { x: c.x, y: c.y }, by: null, until: a.until });
    else if (a.k === 'caught' && a.until > w.tick)
      out.push({ key: `c${c.id}:${a.until}`, at: { x: c.x, y: c.y }, by: null, until: a.until });
  }
  for (const m of w.merchants) {
    const s = m.shouting;
    if (s !== null && s.until > w.tick)
      out.push({ key: `m${m.id}:${s.until}`, at: { x: m.x, y: m.y }, by: m.id, until: s.until });
  }
  return out;
}

/** The commotions already rolled for, per world (outside `World`, like the guards' bookkeeping). */
const seen = new WeakMap<World, Map<string, Tick>>();

/** Shouts and catches that started since the last call (each is returned once). */
export function newCommotions(w: World): Commotion[] {
  let s = seen.get(w);
  if (!s) seen.set(w, (s = new Map()));
  for (const [k, until] of s) if (until <= w.tick) s.delete(k);
  const out: Commotion[] = [];
  for (const c of commotionsNow(w)) {
    if (s.has(c.key)) continue;
    s.set(c.key, c.until);
    out.push(c);
  }
  return out;
}
