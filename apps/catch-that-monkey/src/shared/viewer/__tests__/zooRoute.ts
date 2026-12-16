// A scripted monkey route on a generated zoo for the viewer's network tests (SPEC §6.5, §12.5;
// BUILD_PLAN CTMR3 acceptance): from the plaza, into a plaza slide, round ring 1 to the next avenue,
// up the plaza ramp, across the plaza to the next plaza slide, and so on round the four biomes.
// Waypoints come from the map data (slide tops and bottoms, ring 1's centerline, the plaza ramps), so
// a layout change moves the route with it. Test helper only.
import type { MapDef } from '../../../content/maps/types';
import { slideDir } from '../../sim/slides';
import type { StickInput } from '../../sim/types';
import type { MonkeySnap, V2 } from '../types';

export interface Waypoint {
  at: V2;
  /** Run into this slide's top: the waypoint is done once the monkey is on it. */
  slide?: string;
}

const angleOf = (def: MapDef, p: V2): number => Math.atan2(p.z - def.center.z, p.x - def.center.x);
/** a − b wrapped to (−π, π]. */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The route's waypoints for `quarters` biomes, starting with the plaza slide nearest the monkey. */
export function plazaLoopRoute(def: MapDef, quarters = 8): Waypoint[] {
  const ring = def.paths.find((p) => p.kind === 'ring')!; // ring 1 comes first
  const slides = def.slides.filter((s) => s.kind === 'plaza');
  const ramps = def.ramps.filter((r) => r.id.startsWith('ramp-plaza'));
  const ringAngle = (i: number) => angleOf(def, ring.centerline[i]!);
  const nearestRing = (p: V2) => {
    let best = 0;
    let bd = Infinity;
    ring.centerline.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) [best, bd] = [i, d];
    });
    return best;
  };
  const spawn = def.monkeySpawn;
  let slide = slides.reduce((a, b) =>
    Math.hypot(a.top.x - spawn.x, a.top.z - spawn.z) <=
    Math.hypot(b.top.x - spawn.x, b.top.z - spawn.z)
      ? a
      : b,
  );
  const out: Waypoint[] = [];
  for (let q = 0; q < quarters; q++) {
    const d = slideDir(slide);
    out.push({ at: { x: slide.top.x - d.x * 2.5, z: slide.top.z - d.z * 2.5 } });
    out.push({ at: { x: slide.top.x + d.x, z: slide.top.z + d.z }, slide: slide.id });
    // Round ring 1 against its point order (anticlockwise on the map) to the next plaza ramp.
    const from = angleOf(def, slide.bottom);
    const ramp = ramps.reduce((a, b) => {
      const da = wrap(from - angleOf(def, a.to.at));
      const db = wrap(from - angleOf(def, b.to.at));
      return (da > 0 ? da : da + 2 * Math.PI) <= (db > 0 ? db : db + 2 * Math.PI) ? a : b;
    });
    const n = ring.centerline.length;
    let i = nearestRing(slide.bottom);
    const end = nearestRing(ramp.from.h < ramp.to.h ? ramp.from.at : ramp.to.at);
    while (i !== end) {
      i = (i - 1 + n) % n;
      if (i % 3 === 0 || i === end) out.push({ at: { ...ring.centerline[i]! } });
    }
    // The low end sits on ring 1's inner edge; climb to the plaza.
    const [low, high] = ramp.from.h < ramp.to.h ? [ramp.from, ramp.to] : [ramp.to, ramp.from];
    out.push({ at: { ...low.at } }, { at: { ...high.at } });
    // The next plaza slide round the same way (the one just past this ramp).
    const ra = ringAngle(end);
    slide = slides.reduce((a, b) => {
      const da = wrap(ra - angleOf(def, a.top));
      const db = wrap(ra - angleOf(def, b.top));
      return (da > 0 ? da : da + 2 * Math.PI) <= (db > 0 ? db : db + 2 * Math.PI) ? a : b;
    });
  }
  return out;
}

/**
 * A stick script that runs the route from what the phone shows (as a player steers by their
 * screen): full stick at the next waypoint, done within `reach` m (a slide waypoint once on it).
 */
export function routeScript(
  route: readonly Waypoint[],
  reach = 0.9,
): { stick(t: number, me: MonkeySnap | null): StickInput; readonly index: number } {
  let i = 0;
  return {
    stick(_t, me) {
      if (!me) return { x: 0, z: 0, button: false };
      while (i < route.length) {
        const w = route[i]!;
        const done = w.slide
          ? me.move?.id === w.slide
          : Math.hypot(w.at.x - me.pos.x, w.at.z - me.pos.z) < reach;
        if (!done) break;
        i++;
      }
      const w = route[i];
      if (!w || me.move) return { x: 0, z: 0, button: false };
      const dx = w.at.x - me.pos.x;
      const dz = w.at.z - me.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      return { x: dx / l, z: dz / l, button: false };
    },
    get index() {
      return i;
    },
  };
}
