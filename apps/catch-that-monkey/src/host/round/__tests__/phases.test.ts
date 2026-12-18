// Round phases, timers as effects, map pick and the sim's authority (SPEC §6.2, §6.5, §6.15, §12.3).
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { FIXTURE_MAP, mapsFor } from '../../../content/maps';
import type { MapDef } from '../../../content/maps/types';
import { CTM_PROTOCOL, type PhoneMsg } from '../../../shared/messages';
import { RULES_CARDS } from '../config';
import { driver, fakeSim, ofType } from './helpers';

const ms = (s: number) => Math.round(s * 1000);

describe('How to play (SPEC §6.15)', () => {
  it('the first Start runs the rules, then the round', () => {
    const d = driver();
    d.lobby(3);
    d.msg('p1', { t: 'start' });
    expect(d.state.phase).toBe('howToPlay');
    expect(d.room.screenFor('p1')).toEqual({
      kind: 'rules',
      card: 0,
      cards: RULES_CARDS,
      leader: true,
    });
    expect(d.room.screenFor('p2')).toMatchObject({ kind: 'rules', leader: false });
    d.msg('p2', { t: 'rulesNext' }); // not the leader
    expect(d.state.rulesCard).toBe(0);
    for (let i = 1; i < RULES_CARDS; i++) d.msg('p1', { t: 'rulesNext' });
    expect(d.state.rulesCard).toBe(RULES_CARDS - 1);
    d.msg('p1', { t: 'rulesNext' });
    expect(d.state.phase).toBe('intro');
  });

  it('later Starts skip the rules', () => {
    const d = driver();
    d.lobby(3);
    d.playRound();
    d.msg('p1', { t: 'start' });
    expect(d.state.phase).toBe('intro');
  });

  it('opened from the lobby, the rules lead back to the lobby', () => {
    const d = driver();
    d.lobby(3);
    d.msg('p1', { t: 'howToPlay' });
    expect(d.room.tvView()).toEqual({ kind: 'howToPlay', card: 0, cards: RULES_CARDS });
    d.msg('p1', { t: 'rulesSkip' });
    expect(d.state.phase).toBe('lobby');
    d.msg('p1', { t: 'start' }); // the rules were not seen from Start: shown now
    expect(d.state.phase).toBe('howToPlay');
  });

  it('a skipped first-Start overview still needs a startable room', () => {
    const d = driver();
    d.lobby(3);
    d.msg('p1', { t: 'start' });
    d.peer('left', 'p3');
    d.msg('p1', { t: 'rulesSkip' });
    expect(d.state.phase).toBe('lobby');
  });
});

describe('phase edges and timers (SPEC §6.2)', () => {
  it('runs lobby → pick → intro → head start → GO! → chase → caught → results → lobby', () => {
    const d = driver({ monkeys: ['p2'] });
    d.lobby(3, ['p2']);
    const start = d.start();
    expect(d.state.phase).toBe('intro');
    const [round] = ofType(start, 'startRound');
    expect(round?.monkey).toBe('p2');
    expect(round?.setup).toMatchObject({
      roundId: 1,
      mapId: mapsFor(2)[0]!.id,
      roundTicks: ticks(BALANCE.roundS),
      keepers: [
        { name: 'p1', color: 'cobalt' },
        { name: 'p3', color: 'berry' },
      ],
    });
    expect(ofType(start, 'simRunning')).toEqual([{ type: 'simRunning', running: false }]);
    expect(ofType(start, 'startTimer')).toEqual([
      { type: 'startTimer', timer: 'intro', ms: ms(BALANCE.escapeIntroS) },
    ]);
    expect(d.room.tvView()).toEqual({ kind: 'intro', monkeyName: 'p2' });
    expect(d.room.screenFor('p2')).toMatchObject({ kind: 'role', role: 'monkey' });
    expect(d.room.screenFor('p1')).toMatchObject({ kind: 'role', role: 'keeper', color: 'cobalt' });

    const head = d.timer('intro');
    expect(d.state.phase).toBe('headStart');
    expect(ofType(head, 'simRunning')).toEqual([{ type: 'simRunning', running: true }]);
    expect(ofType(head, 'startTimer')[0]).toMatchObject({ ms: ms(BALANCE.headStartS) });
    d.tick(4000);
    expect(d.room.screenFor('p1')).toEqual({
      kind: 'headStart',
      role: 'keeper',
      endsInMs: ms(BALANCE.headStartS) - 4000,
    });
    expect(d.room.tvView()).toEqual({ kind: 'headStart', endsInMs: ms(BALANCE.headStartS) - 4000 });

    const go = d.timer('headStart');
    expect(d.state.phase).toBe('go');
    expect(ofType(go, 'startChase')).toHaveLength(1);
    expect(ofType(go, 'startTimer')[0]).toMatchObject({ ms: ms(BALANCE.goBeatS) });
    expect(d.room.tvView()).toMatchObject({ kind: 'go' });
    d.ev({ type: 'go', tick: 600 });

    d.timer('go');
    expect(d.state.phase).toBe('chase');
    expect(d.room.screenFor('p1')).toEqual({
      kind: 'keeper',
      color: 'cobalt',
      name: 'p1',
      canDive: true,
    });
    expect(d.room.screenFor('p2')).toEqual({ kind: 'monkey' });

    const caught = d.ev({ type: 'catch', tick: 600 + 1800, keeper: 1, at: { x: 1, z: 2 } });
    expect(d.state.phase).toBe('caught');
    expect(ofType(caught, 'startTimer')[0]).toMatchObject({
      timer: 'ending',
      ms: ms(BALANCE.catchCamS),
    });
    expect(d.room.tvView()).toEqual({ kind: 'caught', catcherName: 'p3', catcherColor: 'berry' });
    expect(d.room.screenFor('p1')).toEqual({
      kind: 'caught',
      catcher: { name: 'p3', color: 'berry' },
    });
    expect(d.room.screenFor('p2')).toEqual({ kind: 'monkey' }); // the same shot on its phone

    const results = d.timer('ending');
    expect(d.state.phase).toBe('results');
    expect(ofType(results, 'endRound')).toHaveLength(1);
    expect(ofType(results, 'startTimer')[0]).toMatchObject({
      timer: 'results',
      ms: ms(BALANCE.resultsS),
    });
    expect(d.state.round).not.toBeNull();

    d.timer('results'); // auto-continue
    expect(d.state.phase).toBe('lobby');
    expect(d.state.round).toBeNull();
    expect(d.state.lastRecord?.outcome).toBe('caught');
  });

  it('time up: the victory dance, then results', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.toChase();
    const out = d.ev({ type: 'timeUp', tick: 6000 });
    expect(d.state.phase).toBe('timeUp');
    expect(ofType(out, 'startTimer')[0]).toMatchObject({ ms: ms(BALANCE.victoryDanceS) });
    expect(d.room.tvView()).toEqual({ kind: 'timeUp' });
    expect(d.room.screenFor('p2')).toEqual({ kind: 'timeUp' });
    d.timer('ending');
    expect(d.state.phase).toBe('results');
  });

  it('results continue early on the leader only', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.toChase();
    d.ev({ type: 'timeUp', tick: 6000 });
    d.timer('ending');
    d.msg('p2', { t: 'continue' });
    expect(d.state.phase).toBe('results');
    const out = d.msg('p1', { t: 'continue' });
    expect(d.state.phase).toBe('lobby');
    expect(ofType(out, 'clearTimer')).toEqual([{ type: 'clearTimer', timer: 'results' }]);
    d.timer('results'); // the stale timer is a no-op
    expect(d.state.phase).toBe('lobby');
  });

  it('the host control continues too', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.toChase();
    d.ev({ type: 'timeUp', tick: 6000 });
    d.timer('ending');
    d.room.dispatch({ type: 'control', control: 'continue' });
    expect(d.state.phase).toBe('lobby');
  });

  it('players keep their Ready and toggles for the next round', () => {
    const d = driver();
    d.lobby(3, ['p3']);
    d.playRound();
    expect(d.state.players.every((p) => p.ready)).toBe(true);
    expect(d.state.players[2]!.monkeyToggle).toBe(true);
  });

  it('invalid events are no-ops in every phase', () => {
    const d = driver();
    d.lobby(3);
    const phaseAfter = (fn: () => void) => {
      const before = JSON.stringify(d.state);
      fn();
      return JSON.stringify(d.state) === before;
    };
    // lobby
    for (const t of ['intro', 'headStart', 'go', 'ending', 'results', 'pause'] as const) {
      expect(phaseAfter(() => d.timer(t))).toBe(true);
    }
    expect(phaseAfter(() => d.msg('p1', { t: 'continue' }))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'rulesNext' }))).toBe(true);
    expect(phaseAfter(() => d.ev({ type: 'catch', tick: 1, keeper: 0, at: { x: 0, z: 0 } }))).toBe(
      true,
    );
    expect(phaseAfter(() => d.ev({ type: 'timeUp', tick: 1 }))).toBe(true);
    d.start();
    // intro
    expect(phaseAfter(() => d.timer('headStart'))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'start' }))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'howToPlay' }))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'ready', ready: false }))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'color', color: 'rose' }))).toBe(true);
    d.timer('intro');
    // head start
    expect(phaseAfter(() => d.timer('intro'))).toBe(true);
    expect(phaseAfter(() => d.timer('results'))).toBe(true);
    d.timer('headStart');
    d.timer('go');
    // chase
    expect(phaseAfter(() => d.timer('ending'))).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'continue' }))).toBe(true);
    d.ev({ type: 'timeUp', tick: 6000 });
    // time up: a second ending is ignored
    expect(
      phaseAfter(() => d.ev({ type: 'catch', tick: 6001, keeper: 0, at: { x: 0, z: 0 } })),
    ).toBe(true);
    expect(phaseAfter(() => d.msg('p1', { t: 'continue' }))).toBe(true);
  });

  it('scales every timer by the debug timeScale', () => {
    const d = driver({ timeScale: 10 });
    d.lobby(3);
    const out = d.start();
    expect(ofType(out, 'startTimer')[0]).toMatchObject({ ms: ms(BALANCE.escapeIntroS) / 10 });
  });

  it('"GO!" starts the chase with the hats-up and sting cues, once', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.timer('intro');
    expect(ofType(d.timer('headStart'), 'sfx').map((e) => e.cue)).toEqual(['hatsUp', 'goSting']);
    expect(ofType(d.timer('go'), 'sfx')).toEqual([]);
  });

  it('music follows the phases', () => {
    const d = driver();
    d.lobby(3);
    const music: string[] = [];
    const take = (fx: ReturnType<typeof d.start>) =>
      music.push(...ofType(fx, 'music').map((m) => m.state));
    take(d.start());
    take(d.timer('intro'));
    take(d.timer('headStart'));
    take(d.timer('go'));
    take(d.ev({ type: 'timeUp', tick: 6000 }));
    take(d.timer('ending'));
    take(d.timer('results'));
    expect(music).toEqual(['chase', 'off', 'lobby']);
  });
});

describe('only the host sim ends a round (SPEC §2, §12.3)', () => {
  it('no phone message can cause a catch or time up', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.toChase();
    const msgs: PhoneMsg[] = [
      { t: 'join', name: 'x', v: CTM_PROTOCOL },
      { t: 'in', s: [100, 0, 1, 1] },
      { t: 'in', s: [0, 0, 3, 99] },
      { t: 'color', color: 'rose' },
      { t: 'look', look: 'woman' },
      { t: 'look', look: 'random' },
      { t: 'monkeyToggle', on: true },
      { t: 'ready', ready: false },
      { t: 'start' },
      { t: 'howToPlay' },
      { t: 'rulesNext' },
      { t: 'rulesSkip' },
      { t: 'continue' },
      // `leave` is no ending either: the monkey's calls the round off (lifecycle.test.ts).
    ];
    for (const from of ['p1', 'p2', 'p3', 'stranger']) {
      for (const msg of msgs) {
        d.msg(from, msg);
        expect(d.state.phase).toBe('chase');
      }
    }
    expect(d.state.lastRecord).toBeNull();
  });

  it('host controls cannot end a chase either', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.toChase();
    for (const control of ['start', 'howToPlay', 'rulesNext', 'rulesSkip', 'continue'] as const) {
      d.room.dispatch({ type: 'control', control });
    }
    expect(d.state.phase).toBe('chase');
    // A stall or a hidden TV pauses (§6.14), never ends the round.
    d.room.dispatch({ type: 'monkeyStall' });
    d.room.dispatch({ type: 'hidden', hidden: true });
    expect(d.state.phase).toBe('paused');
    expect(d.state.lastRecord).toBeNull();
  });
});

describe('map pick (SPEC §6.5)', () => {
  const fakeMap = (id: string): MapDef => ({ ...FIXTURE_MAP, id });
  const maps = (n: number) => [fakeMap(`zoo${n}`)];

  it('follows the active keeper count, round by round', () => {
    const picked: string[] = [];
    const d = driver({ maps: (n) => (picked.push(`zoo${n}`), maps(n)), sim: fakeSim() });
    d.lobby(3);
    d.playRound();
    expect(d.state.lastRecord?.mapId).toBe('zoo2');
    d.join('p4');
    d.msg('p4', { t: 'ready', ready: true });
    d.playRound();
    expect(d.state.lastRecord?.mapId).toBe('zoo3');
    d.join('p5');
    d.msg('p5', { t: 'ready', ready: true });
    d.playRound();
    expect(d.state.lastRecord?.mapId).toBe('zoo4');
    d.peer('left', 'p5');
    d.peer('left', 'p4');
    d.playRound();
    expect(d.state.lastRecord?.mapId).toBe('zoo2');
    expect(picked).toContain('zoo4');
  });

  it('sends the map id only: no per-round layout (#79)', () => {
    const d = driver();
    d.lobby(3);
    const [round] = ofType(d.start(), 'startRound');
    expect(round?.setup.mapId).toBe(d.state.round!.mapId);
    expect(round?.setup).not.toHaveProperty('layout');
    expect(d.state.round).not.toHaveProperty('layout');
  });

  it('the registry serves 2–4 keepers by default; ?map= picks by id', () => {
    const d = driver({ mapId: FIXTURE_MAP.id });
    d.lobby(5);
    d.start();
    expect(d.state.round?.mapId).toBe(FIXTURE_MAP.id);
  });
});

describe('input sources (§9 prep)', () => {
  it('human, bot, and idle for a disconnected keeper', () => {
    const d = driver({ bots: 1, monkeys: ['p1'] });
    d.lobby(2, ['p1']);
    d.start();
    expect(d.state.round?.monkey).toBe('p1');
    expect(d.state.round?.sources).toEqual({ monkey: 'human', keepers: ['bot', 'human'] });
    d.peer('left', 'p2');
    expect(d.state.round?.sources).toEqual({ monkey: 'human', keepers: ['bot', 'idle'] });
    d.peer('rejoined', 'p2');
    expect(d.state.round?.sources?.keepers).toEqual(['bot', 'human']);
  });
});

describe('late joins (minimal; CTM11 finishes them)', () => {
  it('a joiner during a round waits, then joins the lobby', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.join('p4');
    expect(d.room.screenFor('p4')).toEqual({ kind: 'waiting' });
    expect(d.state.round?.keepers).toHaveLength(2);
    d.timer('intro');
    d.timer('headStart');
    d.timer('go');
    d.ev({ type: 'timeUp', tick: 6000 });
    d.timer('ending');
    d.timer('results');
    expect(d.state.players[3]!.waiting).toBe(false);
    expect(d.room.screenFor('p4').kind).toBe('lobby');
  });
});
