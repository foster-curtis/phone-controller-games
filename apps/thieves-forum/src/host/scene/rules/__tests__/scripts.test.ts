// How to play scene scripts (SPEC §6.19): one per card, deterministic functions of loop time that
// loop without a pop, and a phone panel that highlights exactly the controls the card declares.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { balance } from '../../../../content/balance';
import { RULES_COPY } from '../../../../content/rules';
import { EFFECT_FRAMES } from '../../../render/effectFrames';
import { RULES_SCRIPTS } from '../scripts';
import {
  BOX_W,
  highlightsOf,
  stepAt,
  WATCH_BANNER,
  type ActorDef,
  type Anchor,
  type RulesScript,
} from '../types';

afterEach(() => vi.restoreAllMocks());

/** Everything a script says about moment `t`, as one string (for equality across runs). */
function snapshot(s: RulesScript, t: number): string {
  const label = (l: RulesScript['labels'][number]) => ({
    text: typeof l.text === 'function' ? l.text(t) : l.text,
    at: typeof l.at === 'function' ? l.at(t) : l.at,
  });
  return JSON.stringify({
    actors: s.actors.map((a) => [
      a.pos(t),
      a.alpha?.(t) ?? 1,
      stepAt(a.steps, t),
      a.stall?.depth(t),
    ]),
    props: s.props.map((p) => p.pos(t)),
    cones: s.cones.map((c) => [c.dir(t), c.alert(t)]),
    labels: s.labels.map(label),
    stalls: s.stalls.map((st) => st.counterAt?.(t) ?? st.counter),
    phone: s.phone?.state(t) ?? null,
  });
}

const times = (s: RulesScript) => {
  const out: number[] = [];
  for (let t = 0; t < s.loopMs; t += 97) out.push(t);
  out.push(s.loopMs - 1, s.stillMs);
  return out;
};

describe('scene scripts', () => {
  it('has one script per card, in card order', () => {
    expect(RULES_SCRIPTS.map((s) => s.id)).toEqual(RULES_COPY.map((c) => c.id));
    expect(RULES_SCRIPTS).toHaveLength(7);
  });

  it('is deterministic: no clock and no randomness, the same picture at the same time', () => {
    const rnd = vi.spyOn(Math, 'random');
    const now = vi.spyOn(Date, 'now');
    for (const s of RULES_SCRIPTS) {
      const a = times(s).map((t) => snapshot(s, t));
      const b = times(s).map((t) => snapshot(s, t));
      expect(b, s.id).toEqual(a);
    }
    expect(rnd).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
  });

  it.each(RULES_SCRIPTS.map((s) => [s.id, s] as const))('%s loops without a pop', (_id, s) => {
    expect(s.loopMs).toBeGreaterThanOrEqual(6000);
    expect(s.loopMs).toBeLessThanOrEqual(11000);
    expect(s.stillMs).toBeGreaterThan(0);
    expect(s.stillMs).toBeLessThan(s.loopMs);
    for (const a of s.actors) {
      expect(a.steps[0]!.t, `${a.id} first step`).toBe(0);
      expect(a.steps.map((x) => x.t)).toEqual([...a.steps.map((x) => x.t)].sort((x, y) => x - y));
      if (a.stall) {
        // A merchant in his stall ends the loop as he starts it.
        const first = a.steps[0]!;
        const last = a.steps[a.steps.length - 1]!;
        expect([last.view, last.mirror ?? false, last.clip], a.id).toEqual([
          first.view,
          first.mirror ?? false,
          first.clip,
        ]);
        expect(a.stall.depth(s.loopMs - 1), a.id).toBeCloseTo(a.stall.depth(0), 5);
      } else {
        // Everyone else is invisible or off screen at both ends of the loop.
        for (const t of [0, s.loopMs - 1]) {
          const hidden = (a.alpha?.(t) ?? 1) < 0.05;
          const x = a.pos(t).x;
          expect(hidden || x < -20 || x > BOX_W + 20, `${a.id} at ${t}`).toBe(true);
        }
      }
    }
    for (const st of s.stalls) {
      const at = st.counterAt;
      // A stolen item is restocked at the wrap, while the shoppers have faded out.
      if (at) expect(at(0)).toEqual(st.counter);
    }
    for (const p of s.props) expect(p.pos(0) ?? p.pos(s.loopMs - 1), p.id).toBeNull();
  });

  it.each(RULES_SCRIPTS.map((s) => [s.id, s] as const))(
    '%s: every cue ends inside the loop',
    (_id, s) => {
      for (const c of s.fx) {
        const life = c.opts?.ms ?? EFFECT_FRAMES[c.kind].ms;
        expect(c.t + life, `${c.kind} at ${c.t}`).toBeLessThanOrEqual(s.loopMs);
      }
      for (const c of s.coins) expect(c.t + c.ms + (c.restMs ?? 0)).toBeLessThanOrEqual(s.loopMs);
      for (const l of s.labels) expect(l.to).toBeLessThanOrEqual(s.loopMs);
      const known = new Set(s.actors.map((a) => a.id));
      const anchors: Anchor[] = [
        ...s.fx.map((c) => c.at),
        ...s.coins.flatMap((c) => [c.from, c.to]),
      ];
      for (const a of anchors) if ('actor' in a) expect(known.has(a.actor), a.actor).toBe(true);
      for (const c of s.cones) expect(known.has(c.actor)).toBe(true);
      for (const a of s.actors as readonly ActorDef[])
        if (a.stall) expect(s.stalls.some((x) => x.id === a.stall!.id)).toBe(true);
    },
  );

  it('every card that performs an action declares which controls it highlights, and the panel does', () => {
    for (const [i, copy] of RULES_COPY.entries()) {
      const s = RULES_SCRIPTS[i]!;
      if (copy.controls.length === 0) {
        expect(s.phone, copy.id).toBeNull();
        continue;
      }
      expect(s.phone, copy.id).not.toBeNull();
      expect([...highlightsOf(s.phone!, s.loopMs)].sort(), copy.id).toEqual(
        [...copy.controls].sort(),
      );
      for (let t = 0; t < s.loopMs; t += 50) {
        const st = s.phone!.state(t);
        expect(st.hold).toBeGreaterThanOrEqual(0);
        expect(st.hold).toBeLessThanOrEqual(1);
      }
    }
  });

  it('action cards show their control in the still frame', () => {
    const swipe = RULES_SCRIPTS[2]!;
    expect(swipe.phone!.state(swipe.stillMs).press).toBe('grab');
    expect(swipe.phone!.state(swipe.stillMs).hold).toBeGreaterThan(0.3);
    const pick = RULES_SCRIPTS[3]!;
    expect(pick.phone!.state(pick.stillMs).main).toBe('PICKPOCKET');
    const toss = RULES_SCRIPTS[4]!;
    expect(toss.phone!.state(toss.stillMs).press).toBe('toss');
    const catchCard = RULES_SCRIPTS[6]!;
    expect(catchCard.phone!.state(catchCard.stillMs).press).toBe('catch');
  });

  it('E2: the grab card greys GRAB while he sees you, lets go on the wind-up, then takes it', () => {
    const state = (t: number) => RULES_SCRIPTS[2]!.phone!.state(t);
    expect(state(2000)).toMatchObject({ press: null, watched: true });
    expect(state(3800)).toMatchObject({ press: 'grab', watched: false }); // the wind-up
    expect(state(4500)).toMatchObject({ press: null, watched: false });
    expect(state(5000).watched).toBe(true); // the look
    expect(state(7700).press).toBe('grab');
    expect(state(7790).hold).toBeCloseTo(1, 1);
    for (let t = 0; t < 10800; t += 50)
      if (state(t).watched) expect(state(t).press, `at ${t}`).toBeNull();
  });

  it('E2: the pickpocket card waits, greyed, until the shopper turns away', () => {
    const state = (t: number) => RULES_SCRIPTS[3]!.phone!.state(t);
    expect(state(1600).watched).toBe(false); // the notice delay
    expect(state(2500)).toMatchObject({ main: 'PICKPOCKET', press: null, watched: true });
    expect(state(4000)).toMatchObject({ press: 'main', watched: false });
  });

  // Every merchant turn that would show him someone at his counter winds up first (§6.6, §11 #51).
  it.each([
    ['denarii', 1, 8800],
    ['swipe', 2, 9200],
    ['distract', 4, 9000],
  ] as const)('F1: %s warns before the merchant turns back, with no look', (_id, i, turn) => {
    const s = RULES_SCRIPTS[i]!;
    const steps = s.actors.find((a) => a.id === 'merchant')!.steps;
    const at = steps.findIndex((x) => x.t === turn);
    const warning = steps[at - 1]!;
    expect(warning.t).toBe(turn - balance.merchants.windupMs);
    expect(warning.clip).toMatch(/^glanceShoulder/);
    expect(warning.view).toBe(steps[at - 2]!.view); // body still
    expect(s.fx.some((c) => c.kind === 'glanceSwoosh' && c.t === warning.t)).toBe(true);
  });

  it('F3: the shopper winds up, the thief lets go, and only then do they look', () => {
    const s = RULES_SCRIPTS[3]!;
    const shopper = s.actors.find((a) => a.id === 'shopper')!;
    const warn = shopper.steps.find((x) => x.clip!.startsWith('glanceShoulder'))!;
    const look = shopper.steps.find((x) => x.clip === 'glanceStare')!;
    expect(look.t - warn.t).toBe(balance.npcGlance.windupMs);
    const letGo = s.labels.find((l) => l.text === 'LET GO!')!;
    expect(letGo.from).toBeGreaterThan(warn.t);
    expect(s.phone!.state(warn.t + 100).press).toBe('main');
    for (let t = look.t; t < look.t + balance.npcGlance.lookMs; t += 50)
      expect(s.phone!.state(t).press, `at ${t}`).toBeNull();
    expect(s.phone!.state(s.coins[0]!.t - 50).press).toBe('main');
  });

  it('E3: the drawn phone says what the real phone says', () => {
    const screen = (name: string) => readFileSync(`src/controller/screens/${name}.ts`, 'utf8');
    const literal = (copy: string) => `'${copy.replace('\u2019', '\\u2019')}'`;
    expect(screen('stall')).toContain(literal(WATCH_BANNER.stall));
    expect(screen('play')).toContain(literal(WATCH_BANNER.play));
  });
});
