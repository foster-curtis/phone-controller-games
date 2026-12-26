// Effects polish (SPEC §6.14, §6.16, §6.21; BUILD_PLAN TF20): effect choreography on top of the scene's
// own reactions (starbursts, bubbles, bangs, coin flights): ghosts along a tossed coin's arc, speed
// lines behind charging guards, and glints on the top earner's crown.
// Disguise (SPEC §6.11): during a round only guards get speed lines, never a citizen, however fast; the
// runners get theirs in the end-of-round rush, after the reveal has shown who everyone is. The toss is a
// tell by design (§6.9). `prefers-reduced-motion` drops all three.
import { CONTENT } from '../../../content';
import { getRevealStage } from '../../ui/revealStage';
import { reducedMotion } from '../../ui/motion';
import type { WorldView } from '../../sim/snapshot';
import type { SceneModule } from '../modules';
import type { SceneEntityId } from '../types';
import { CoinTrail, LINES_EVERY_MS, speedLinesBehind } from './trails';

const still = reducedMotion();

const trails = new Map<number, CoinTrail>();
/** ms until each runner's next speed lines. */
const nextLines = new Map<SceneEntityId, number>();
/** A crown glints this often, ms, at each of these spots (px from the head point) in turn. */
const CROWN_GLINT_MS = 620;
const CROWN_GLINTS = [
  { x: -24, y: -16 },
  { x: 22, y: -8 },
  { x: -14, y: -24 },
  { x: 18, y: -22 },
] as const;
let crownAge = 0;
let crownGlint = 0;

function dropTrail(coin: number): void {
  trails.get(coin)?.destroy();
  trails.delete(coin);
}

/** Who leaves speed lines this frame. */
export function runners(view: WorldView): { id: SceneEntityId; facing: number }[] {
  const rush = view.phase === 'rush';
  const guards = view.guards.filter((g) => g.gait === 'jog' && (g.cone.alert || rush));
  const fleeing = rush ? view.characters.filter((c) => c.gait === 'jog' || c.gait === 'run') : [];
  return [...guards, ...fleeing];
}

const effects: SceneModule = {
  event(e, _view, kit) {
    if (still) return;
    if (e.e === 'coinToss') {
      dropTrail(e.coin);
      const flight = CONTENT.balance.toss.flightMs;
      trails.set(
        e.coin,
        new CoinTrail(kit.world, kit.toScreen(e.from), kit.toScreen(e.to), flight),
      );
    } else if (e.e === 'phase' && e.phase !== 'play') {
      for (const id of [...trails.keys()]) dropTrail(id);
    }
  },

  frame(view, dtMs, kit) {
    if (still) return;
    for (const [id, t] of [...trails]) if (!t.update(dtMs)) dropTrail(id);

    const running = new Set<SceneEntityId>();
    for (const r of runners(view)) {
      running.add(r.id);
      const left = (nextLines.get(r.id) ?? 0) - dtMs;
      const foot = left <= 0 ? kit.foot(r.id) : null;
      if (foot) speedLinesBehind(kit.world, foot, r.facing);
      nextLines.set(r.id, foot ? LINES_EVERY_MS : Math.max(0, left));
    }
    for (const id of nextLines.keys()) if (!running.has(id)) nextLines.delete(id);

    // The crown is up once its wearer's card has opened (as `reveal.ts` draws it).
    const st = getRevealStage();
    const crowned = st ? st.entries.filter((x, i) => x.top && st.step > i) : [];
    if (crowned.length === 0) {
      crownAge = 0;
      return;
    }
    crownAge += dtMs;
    if (crownAge < CROWN_GLINT_MS) return;
    crownAge = 0;
    const at = CROWN_GLINTS[crownGlint++ % CROWN_GLINTS.length]!;
    for (const x of crowned) {
      const head = kit.head(x.character);
      if (head)
        kit.world.fx.spawn(
          'glint',
          { x: head.x + at.x, y: head.y + at.y },
          { scale: 0.8, ms: 600 },
        );
    }
  },
};

export default effects;
