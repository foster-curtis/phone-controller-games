// Disguise audit (SPEC §6.6, §6.8, §6.11, §6.13, §6.20, §11 #49–#51, §12.3, §12.9; BUILD_PLAN TF21): the
// soak's 8 phone-driven bots play a whole round through the real runtime, and every step's sim state,
// world view, TV events and sounds are checked against what the room may see. It covers the rules as a
// whole; the scripted beats are in `disguise-events.test.ts`, the scene's imports and frame keys in
// `scene/__tests__/disguise.test.ts`, and each system's own rules in its tests (turn warnings in
// `merchants/__tests__/turn.test.ts`, the watched notice in `pickpocket/__tests__/watched.test.ts`).
import { beforeAll, describe, expect, it } from 'vitest';
import { playMatch } from '../../../scripts/soak';
import { CONTENT } from '../../content';
import { cuesBetween, cuesFor } from '../audio/cues';
import { createRuntime } from '../game';
import { runners } from '../scene/effects/runners';
import type { PhoneEvent, TvEvent } from '../sim/events';
import { glanceToward } from '../sim/merchants';
import { isWarning } from '../sim/merchants/turn';
import { gaitFor, npcSpeedRange, playerSpeed } from '../sim/movement';
import { CHARACTER_VIEW_KEYS } from '../sim/snapshot';
import type { TvView } from '../ui/types';

const B = CONTENT.balance;
/** Private outcomes: the room must see and hear nothing of them (SPEC §6.11). */
const SILENT = ['holdStart', 'grabbed', 'pickpocketed', 'robbed', 'tipPayout', 'tipPaid'] as const;
type Silent = (typeof SILENT)[number];

/** Poses only a player's character takes, each a visible act the spec lists (§6.9, §6.11, §6.13, §8). */
const PLAYER_ACTS = new Set(['run', 'throw', 'caught', 'stocks', 'pickpocket']);

/** What one audited round gathered. Rule breaks are kept as text, so a failure says where. */
interface Audit {
  steps: number;
  poses: { player: Set<string>; npc: Set<string> };
  /** Poses of a player's character that stands at a counter holding GRAB, and of anyone browsing. */
  grabPoses: Set<string>;
  browsePoses: Set<string>;
  silent: Record<Silent, number>;
  warnings: { merchant: number; shopper: number };
  /** Merchant warnings with a player's character, and without one, at the counter. */
  warned: { withPlayer: number; shoppersOnly: number };
  breaks: Record<string, string[]>;
}

function auditRound(seed: number): Audit {
  const a: Audit = {
    steps: 0,
    poses: { player: new Set(), npc: new Set() },
    grabPoses: new Set(),
    browsePoses: new Set(),
    silent: { holdStart: 0, grabbed: 0, pickpocketed: 0, robbed: 0, tipPayout: 0, tipPaid: 0 },
    warnings: { merchant: 0, shopper: 0 },
    warned: { withPlayer: 0, shoppersOnly: 0 },
    breaks: {},
  };
  const broke = (rule: string, text: string) => void (a.breaks[rule] ??= []).push(text);
  const pool = B.outfit;
  const keys = [...CHARACTER_VIEW_KEYS].sort().join();
  let tvWas: TvView | null = null;
  const result = playMatch(createRuntime, seed, [0.5, 0.8], {
    rounds: 1,
    watch(rt, sim) {
      const w = sim.world;
      if (w.phase !== 'play' && w.phase !== 'opening') return;
      const at = `tick ${w.tick}`;
      a.steps++;
      const view = sim.view();
      const tvView = rt.tvView();
      const tv = sim.events().filter((e): e is TvEvent => e.ch === 'tv');
      const phone = sim.events().filter((e): e is PhoneEvent => e.ch === 'phone');

      // ---- what the TV gets: no id, no name, only the allowlisted keys ----
      const stream = JSON.stringify([tvView, view, tv]);
      if (/"p\d+"|Bot p|player/i.test(stream)) broke('stream', `${at}: a player on the TV`);
      for (const c of view.characters)
        if (Object.keys(c).sort().join() !== keys) broke('keys', `${at}: ${Object.keys(c).join()}`);

      // ---- one look for everyone ----
      for (const c of w.characters) {
        const who = c.control.k === 'npc' ? 'npc' : 'player';
        const v = view.characters.find((x) => x.id === c.id)!;
        a.poses[who].add(v.pose);
        const o = v.outfit;
        if (
          !pool.tunics.includes(o.tunic) ||
          !pool.mantles.includes(o.mantle) ||
          !(o.hair >= 0 && o.hair < pool.hairTones) ||
          !(o.skin >= 0 && o.skin < pool.skinTones)
        )
          broke('outfit', `${at}: ${JSON.stringify(o)}`);
        if (v.gait !== gaitFor(Math.hypot(c.vx, c.vy), B)) broke('gait', `${at}: ${v.gait}`);
        if (c.activity.k === 'browsing') a.browsePoses.add(v.pose);
        const hold = w.holds.find((h) => h.actor === c.id && h.result === null);
        if (hold?.target.k === 'item') a.grabPoses.add(v.pose);
      }

      // ---- turn warnings (SPEC §6.6, §6.8, §11 #51) ----
      for (const e of tv) {
        if (e.e !== 'glanceWindup' && e.e !== 'glanceLook') continue;
        const c = w.characters.find((x) => x.id === e.by);
        if (!c) continue;
        a.warnings.shopper++;
        if (c.control.k !== 'npc') broke('player warns', `${at}: ${e.e} by a player's character`);
        // A victim, or a bystander that noticed a hold (`Glance.hold`). Only the wind-up needs one now: a
        // look may outlive the hold it answers.
        const answers = w.holds.some(
          (h) =>
            h.target.k === 'pocket' && (h.target.victim === c.id || h.id === c.npc.glance?.hold),
        );
        if (e.e === 'glanceWindup' && !answers) broke('shopper warns', `${at}: ${c.id}, no hold`);
      }
      for (const m of w.merchants) {
        if (!isWarning(m)) continue;
        const d = CONTENT.layout.stalls[m.stall]!;
        const aim = { x: (d.customer.x0 + d.customer.x1) / 2, y: d.counterY };
        const to = glanceToward(w, m.id);
        if (to?.x !== aim.x || to.y !== aim.y)
          broke('merchant aim', `${at}: ${JSON.stringify(to)}`);
        const started = tv.find((e) => e.e === 'glanceWindup' && e.by === m.id);
        if (started?.e !== 'glanceWindup') continue;
        a.warnings.merchant++;
        const { by: _by, ...shape } = started;
        if (JSON.stringify(shape) !== JSON.stringify({ ch: 'tv', e: 'glanceWindup', toward: aim }))
          broke('merchant event', `${at}: ${JSON.stringify(started)}`);
        const waiting = m.desk?.turn?.unseen ?? [];
        const player = w.characters.some((c) => waiting.includes(c.id) && c.control.k !== 'npc');
        a.warned[player ? 'withPlayer' : 'shoppersOnly']++;
      }

      // ---- speed lines (SPEC §6.16, TF20) ----
      for (const r of runners(view))
        if (!view.guards.some((g) => g.id === r.id)) broke('speed lines', `${at}: on ${r.id}`);

      // ---- private outcomes: nothing on the TV names who, nothing sounds (SPEC §6.11, §6.20) ----
      for (const e of phone) {
        if (!(SILENT as readonly string[]).includes(e.e)) continue;
        a.silent[e.e as Silent]++;
        const me = w.characters.find(
          (c) => c.control.k !== 'npc' && c.control.playerId === e.player,
        );
        // Their own catch in the same step is a visible act; everything else about them is a tell.
        if (!me || phone.some((x) => x.player === e.player && x.e === 'caught')) continue;
        for (const t of tv) {
          // A guard who sees the hold and a shout at the thief are the spec's own alarms (§6.6, §6.12).
          if (t.e === 'guardSpot' || t.e === 'shout') continue;
          const ids = Object.entries(t).filter(
            ([k, v]) => k !== 'toward' && v === me.id && isId(k),
          );
          if (ids.length > 0) broke('silent', `${at}: ${e.e} with ${JSON.stringify(t)}`);
          for (const cue of cuesFor(t))
            if (cue.at === me.id) broke('sound', `${at}: ${e.e} plays ${cue.cue}`);
        }
      }
      if (cuesBetween(tvWas, tvView).length > 0) broke('sound', `${at}: a cue between TV views`);
      tvWas = tvView;
    },
  });
  // The soak's own checks are its business, but the audit is worthless on a round that crashed.
  expect(result.violationCount['exception']).toBeUndefined();
  return a;
}

/** TV event fields that hold an entity id (`coins`, `coin`, `slot`, `stall` and ticks don't). */
const isId = (k: string) =>
  ['by', 'at', 'thief', 'to', 'character', 'guard', 'merchant'].includes(k);

describe('disguise audit: a whole round with 8 players', () => {
  let a: Audit;
  beforeAll(() => {
    a = auditRound(5); // a seed with every private outcome in its first round
  }, 120_000);

  const holds = (...rules: string[]) => {
    for (const r of rules) expect(a.breaks[r] ?? [], r).toEqual([]);
  };

  it('had something to audit', () => {
    expect(a.steps).toBeGreaterThan(10_000);
    for (const k of SILENT) expect(a.silent[k], k).toBeGreaterThan(0);
    expect(a.warnings.shopper).toBeGreaterThan(0);
    expect(a.warned.withPlayer).toBeGreaterThan(0);
    expect(a.warned.shoppersOnly).toBeGreaterThan(0);
  });

  it('the TV stream names no player and carries only the allowed character keys', () => {
    holds('stream', 'keys');
  });

  it('everyone wears the one outfit pool, and gait follows speed alone', () => {
    holds('outfit', 'gait');
  });

  it("a player's character takes no pose an NPC doesn't, but for the acts the spec makes visible", () => {
    const own = [...a.poses.player].filter((p) => !a.poses.npc.has(p) && !PLAYER_ACTS.has(p));
    expect(own).toEqual([]);
  });

  it('a shopper winds up only on a live pickpocket hold, and a player never does', () => {
    holds('shopper warns', 'player warns');
  });

  it("a merchant's turn warning is the same for shoppers and players and points at his counter", () => {
    holds('merchant aim', 'merchant event');
  });

  it('speed lines follow only guards during play', () => holds('speed lines'));

  it('no TV event names the thief or tipper of a private outcome, and none has a sound', () => {
    holds('silent', 'sound');
  });

  it('anyone browsing shows the browse pose', () => {
    expect([...a.browsePoses].filter((p) => !p.startsWith('glance'))).toEqual(['browse']);
  });

  // KNOWN LEAK (BUILD_PLAN §8 [TF21]): `poseFor` (sim/movement.ts) has no case for a GRAB hold, so the
  // thief drops from `browse` to `idle` for exactly as long as they hold (SPEC §6.6 "browsing and
  // stealing look identical", §6.11). `it.fails` passes while it's broken: once it's fixed this test
  // goes red, and `.fails` comes off.
  it.fails('a GRAB hold looks like browsing', () => {
    expect([...a.grabPoses]).toEqual(['browse']);
  });
});

describe('disguise audit: speed bands (SPEC §6.10, §6.11)', () => {
  it('a walking stick moves inside the NPCs’ walking speeds; only a full tilt is faster than any NPC', () => {
    const { walkMin, walkMax, max } = npcSpeedRange(B);
    for (let mag = 0; mag <= 1.0001; mag += 0.01) {
      const v = playerSpeed(mag, B);
      if (mag < B.movement.jogFrom) {
        expect(v).toBeLessThanOrEqual(walkMax + 1e-9);
        expect(['idle', 'shuffle', 'walk']).toContain(gaitFor(v, B));
      } else expect(v).toBeGreaterThan(max);
    }
    expect(walkMin).toBeLessThan(walkMax);
  });
});
