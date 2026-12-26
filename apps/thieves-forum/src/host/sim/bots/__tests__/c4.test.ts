// Economy harness under the C4 rules (BUILD_PLAN TF17-fix-1; SPEC §6 "risk pays", §6.8, §11 #42, #45):
// D16 a method succeeding more than ~70% is flagged with a fix while risky and legal ones aren't; a bot
// pickpocket hold walks with a moving victim to completion. TF17-fix-2 (§11 #47): the Ask about window
// is booked as its own method, and the report judges the values. TF17-fix-3 (§11 #48): the report
// breaks down pickpocket and Catch!, and states the kept fees.
import { rngStream } from '@pcg/game-kit';
import { describe, expect, it } from 'vitest';
import { harness, holdIn, phoneOf, UPPER_Y } from '../../pickpocket/__tests__/fixtures';
import { CONTENT } from '../../../../content';
import type { Character, SimEvent, World } from '../../types';
import { createBotPolicy } from '../brain';
import { METHODS, methodOf, type HarnessRun, type Method, type MethodTally } from '../harness';
import {
  breaksPrinciple,
  buildReport,
  feeVerdict,
  KEPT_NOTE,
  methodRows,
  proposeFees,
  reportMarkdown,
} from '../report';

/** A one-player run with the given method tallies (the rest zero), for the report's flags. */
function runWith(tallies: Partial<Record<Method, Partial<MethodTally>>>): HarnessRun {
  const methods = Object.fromEntries(
    METHODS.map((m) => [
      m,
      { attempts: 0, success: 0, caught: 0, gained: 0, lost: 0, ...tallies[m] },
    ]),
  ) as Record<Method, MethodTally>;
  const zero = { started: 0, complete: 0, caught: 0 };
  return {
    config: {
      players: 1,
      seeds: [1],
      rounds: 1,
      bots: [
        {
          id: 'thief',
          skill: 0.5,
          weights: { grab: 1, pickpocket: 1, trade: 0, toss: 0, tip: 0, catch: 0 },
        },
      ],
      roundMs: 60_000,
      sampleMs: 15_000,
    },
    players: [
      {
        seed: 1,
        round: 1,
        player: 'bot1',
        bot: 'thief',
        skill: 0.5,
        haul: 0,
        money: {
          grab: 0,
          pickpocket: 0,
          trade: 0,
          toss: 0,
          tip: 0,
          catch: 0,
          caught: 0,
          robbed: 0,
          pickUp: 0,
          other: 0,
        },
        holds: { grab: { ...zero }, pickpocket: { ...zero } },
        tips: { sent: 0, landed: 0, fees: 0, cuts: 0 },
        grabs: { right: 0, wrong: 0 },
        timesCaught: 0,
        methods,
        detail: {
          takes: { npc: 0, npcCoins: 0, player: 0, playerCoins: 0 },
          pocketPots: { n: 0, coins: 0, proRata: 0 },
          catches: { right: 0, late: 0, innocent: 0, npc: 0, lateMs: 0 },
          spotted: {
            grab: { warned: 0, spent: 0, coin: 0, unwarned: 0, other: 0 },
            pickpocket: { warned: 0, spent: 0, coin: 0, unwarned: 0, other: 0 },
          },
        },
      },
    ],
    rounds: [
      {
        seed: 1,
        round: 1,
        guardsAtStart: 1,
        attempts: 0,
        catches: { merchant: 0, npc: 0, player: 0, guardTip: 0, guardSpot: 0, guardAlert: 0 },
        chases: {
          spot: { started: 0, escaped: 0, caught: 0 },
          alert: { started: 0, escaped: 0, caught: 0 },
        },
        windups: {
          glance: 0,
          glanceBack: 0,
          turn: 0,
          turnTrip: 0,
          shopperGlance: 0,
          shopperTurn: 0,
          bystander: 0,
        },
        trips: {
          restock: { trips: 0, withPlayer: 0 },
          commotion: { trips: 0, withPlayer: 0 },
        },
        series: [],
      },
    ],
  };
}

describe('D16: the report flags near-guaranteed earning methods (SPEC §6, §11 #45)', () => {
  it('D16: a method above ~70% success is flagged with a proposed fix', () => {
    const rows = methodRows(
      runWith({
        askWindow: { attempts: 20, success: 19, gained: 190 },
        'pocket:walking': { attempts: 20, success: 9, caught: 5, gained: 90 },
        legal: { attempts: 30, success: 30, gained: 60 },
        'counter:serving': { attempts: 4, success: 4, gained: 40 },
      }),
    );
    const row = (id: string) => rows.find((r) => r.id === id)!;
    expect(row('askWindow')).toMatchObject({ flagged: true, successRate: 0.95 });
    expect(row('askWindow').fix).toMatch(/Harder/);
    expect(row('pocket:walking').flagged).toBe(false); // risky: 45%
    expect(row('legal').flagged).toBe(false); // legal buying and reselling is exempt
    expect(row('counter:serving').flagged).toBe(false); // too few attempts to judge
    expect(breaksPrinciple({ kind: 'theft', attempts: 10, successRate: 0.71 })).toBe(true);
    expect(breaksPrinciple({ kind: 'theft', attempts: 10, successRate: 0.7 })).toBe(false);
  });

  it('D16: the Markdown lists the flagged method and its fix', () => {
    const md = reportMarkdown(
      buildReport(runWith({ askWindow: { attempts: 20, success: 19, gained: 190 } })),
      'test',
    );
    expect(md).toContain('## Earning methods');
    expect(md).toMatch(/- \*\*Ask about window grab\*\* succeeds 95% of 20 attempts/);
    expect(md).toContain('## What changed since the first report');
  });
});

describe('C4 bots walk with their pickpocket victims (SPEC §6.8, §11 #42)', () => {
  it('a bot pickpocket hold follows a walking victim and completes', () => {
    const h = harness(2);
    const w = h.sim.world;
    const a = h.char(1); // the bot (p1)
    const v = h.char(2); // the victim (p2), walking along the upper lane
    Object.assign(v, { x: 14, y: UPPER_Y, facing: 0 });
    Object.assign(a, { x: 12.2, y: UPPER_Y, facing: 0 });
    const bot = createBotPolicy({
      id: 'pickpocket',
      skill: 0.5,
      weights: { grab: 0, pickpocket: 1, trade: 0, toss: 0, tip: 0, catch: 0 },
    });
    const rng = rngStream(7, 'bot:p1');
    const walk = holdIn(false, { x: 0.6, y: 0 });
    const events: SimEvent[] = [];
    let startX: number | null = null;
    let endX: number | null = null;
    let maxGap = 0;
    for (let i = 0; i < 600 && endX === null; i++) {
      const d = bot.decide(w, 'p1', rng);
      const live = w.holds.some((x) => x.actor === a.id && x.result === null);
      if (live) {
        startX ??= v.x;
        maxGap = Math.max(maxGap, Math.hypot(v.x - a.x, v.y - a.y));
      }
      const ev = h.tick(
        1,
        new Map([
          ['p1', d.input],
          ['p2', walk],
        ]),
        d.commands,
      );
      events.push(...ev);
      if (phoneOf(ev, 'p1').some((e) => e.e === 'holdEnd')) endX = v.x;
    }
    expect(startX).not.toBeNull();
    expect(phoneOf(events, 'p1').find((e) => e.e === 'holdEnd')).toMatchObject({
      result: 'complete',
    });
    expect(phoneOf(events, 'p1').some((e) => e.e === 'pickpocketed')).toBe(true);
    // The victim walked well past reach during the hold; the bot stayed within reach behind it.
    expect(endX! - startX!).toBeGreaterThan(2);
    expect(maxGap).toBeLessThanOrEqual(1.1);
  });
});

describe('TF17-fix-2: the Ask about window and the second-report comparison (SPEC §11 #47)', () => {
  const merchant = (task: object) =>
    ({
      merchants: [
        {
          stall: 2,
          spot: 'shelf',
          shouting: null,
          glance: null,
          x: 5,
          y: 5,
          facing: -Math.PI / 2,
          desk: { task },
        },
      ],
      characters: [],
    }) as unknown as World;
  const thief = { id: 7, x: 5, y: 7 } as Character;
  const item = { k: 'item', stall: 2, slot: 0, fromShelf: false } as const;

  it('books a counter grab during an Ask about fetch as the window, by the asker or anyone else', () => {
    const fetch = { k: 'fetch', phase: 'get', slot: 3, customer: 7, until: 100 };
    expect(methodOf(merchant(fetch), thief, item, CONTENT)).toBe('askWindow');
    expect(methodOf(merchant({ ...fetch, customer: 9 }), thief, item, CONTENT)).toBe('askWindow');
    // An NPC's bring-forward fetch (no `until`) stays a serving-another window.
    const npcFetch = { k: 'fetch', phase: 'get', slot: 3, customer: 9 };
    expect(methodOf(merchant(npcFetch), thief, item, CONTENT)).toBe('counter:serving');
  });

  it('says whether the applied §7 values still fit the rule, and advises keeping them (§11 #48)', () => {
    // The rule on the 5 d sheet it was checked against (the user set 3 d since, §11 #53).
    const b = { ...CONTENT.balance, tip: { ...CONTENT.balance.tip, fee: 5 } };
    expect(feeVerdict(proposeFees(17, 20, 10, b))).toMatch(/still fit/);
    expect(feeVerdict(proposeFees(13.7, 20, 10, b))).toMatch(/would now propose tip fee 4 d/);
    expect(feeVerdict(proposeFees(6.9, 9, 10, b))).toContain(KEPT_NOTE);
    expect(KEPT_NOTE).toMatch(/keep.*3 d.*6 d.*4–10 d/);
  });

  it('the Markdown compares the fees with the C5 report and breaks down pickpocket and Catch!', () => {
    const md = reportMarkdown(
      buildReport(runWith({ askWindow: { attempts: 20, success: 12, gained: 120 } })),
      'test',
    );
    expect(md).toMatch(/Tip-off fee \| 3 d \| 2 d/);
    expect(md).toContain('## Pickpocketing and Catch!, looked into');
    expect(md).toMatch(/Pots booked to it \(count, coins\) \| 119, 1084 d \| 152, 1035 d/);
    expect(md).toContain(KEPT_NOTE);
  });
});
