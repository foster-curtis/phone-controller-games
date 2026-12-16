// Wire guards (SPEC §12.4): every message shape the protocol (v2, CTMR0) defines passes, junk does
// not, and a v1 join is answered with the outdated screen.
import { describe, expect, it } from 'vitest';
import {
  BTN_DIVE,
  cleanName,
  CTM_PROTOCOL,
  isHostMsg,
  isPhoneMsg,
  joinOutdated,
  NAME_MAX,
  type HostMsg,
  type PhoneMsg,
  type PhoneScreen,
} from '../messages';

const PHONE: PhoneMsg[] = [
  { t: 'join', name: 'Ada', v: CTM_PROTOCOL },
  { t: 'join', name: 'Ada' },
  { t: 'in', s: [0, -100, BTN_DIVE, 0] },
  { t: 'in', s: [71, 71, 0, 4021] },
  { t: 'color', color: 'cobalt' },
  { t: 'look', look: 'woman' },
  { t: 'look', look: 'random' },
  { t: 'monkeyToggle', on: true },
  { t: 'ready', ready: false },
  { t: 'start' },
  { t: 'howToPlay' },
  { t: 'rulesNext' },
  { t: 'rulesSkip' },
  { t: 'continue' },
  { t: 'leave' },
];

const SCREENS: PhoneScreen[] = [
  {
    kind: 'lobby',
    lobby: {
      you: 'p1',
      leader: true,
      players: [
        {
          id: 'p1',
          name: 'Ada',
          color: 'sky',
          look: 'man',
          ready: true,
          monkeyToggle: false,
          beenMonkey: false,
          connected: true,
        },
      ],
      takenColors: ['sky'],
      lookRandom: true,
      canStart: false,
      minPlayers: 3,
    },
  },
  { kind: 'rules', card: 0, cards: 6, leader: true },
  { kind: 'role', role: 'monkey', color: 'rose', look: 'woman' },
  { kind: 'headStart', role: 'keeper', endsInMs: 7000 },
  { kind: 'keeper', color: 'berry', name: 'Sam', canDive: true },
  { kind: 'monkey' },
  { kind: 'frozen' },
  { kind: 'caught', catcher: { name: 'Sam', color: 'berry' } },
  { kind: 'timeUp' },
  {
    kind: 'results',
    outcome: 'timeUp',
    role: 'monkey',
    stats: { distanceM: 310, survivalMs: 90_000 },
    leader: false,
  },
  { kind: 'waiting' },
  { kind: 'roomFull', max: 5 },
  { kind: 'paused', endsInMs: 15_000 },
  { kind: 'resume', endsInMs: 3000 },
  { kind: 'calledOff' },
  { kind: 'outdated' },
];

const HOST: HostMsg[] = [
  { t: 'joined', name: 'Ada' },
  ...SCREENS.map((screen): HostMsg => ({ t: 'screen', screen })),
  {
    t: 'round',
    setup: {
      roundId: 1,
      mapId: 'fixture',
      keepers: [{ name: 'Sam', color: 'cobalt', look: 'man' }],
      seed: 7,
      roundTicks: 5400,
    },
  },
  { t: 'snap', s: [1, 120, 'chase'] },
];

describe('messages (§12.4)', () => {
  it('accepts every phone message', () => {
    for (const m of PHONE) expect(isPhoneMsg(m), JSON.stringify(m)).toBe(true);
  });

  it('accepts every host message', () => {
    for (const m of HOST) expect(isHostMsg(m), JSON.stringify(m)).toBe(true);
  });

  it('rejects junk', () => {
    const junk: unknown[] = [
      null,
      undefined,
      42,
      'join',
      [],
      {},
      { t: 'nope' },
      { t: 'join' },
      { t: 'join', name: 3 },
      { t: 'join', name: 'Ada', v: 'one' },
      { t: 'in', s: [0, 0, 0] },
      { t: 'in', s: [0, 0, 0, 'x'] },
      { t: 'in', s: [0, Number.NaN, 0, 0] },
      { t: 'color', color: 'jade' },
      { t: 'look', look: 'robot' },
      { t: 'monkeyToggle', on: 'yes' },
      { t: 'ready' },
      { t: 'joined', name: 'Ada' },
    ];
    for (const j of junk) expect(isPhoneMsg(j), JSON.stringify(j)).toBe(false);
    const hostJunk: unknown[] = [
      null,
      { t: 'join', name: 'Ada' },
      { t: 'joined' },
      { t: 'screen', screen: { kind: 'dance' } },
      { t: 'screen' },
      { t: 'round', setup: { mapId: 1 } },
      { t: 'snap', s: 'abc' },
      { t: 'start' },
    ];
    for (const j of hostJunk) expect(isHostMsg(j), JSON.stringify(j)).toBe(false);
  });

  it('is protocol 2, and a v1 join (or one without v) is outdated', () => {
    expect(CTM_PROTOCOL).toBe(2);
    const v1 = { t: 'join', name: 'Ada', v: 1 };
    expect(isPhoneMsg(v1)).toBe(true);
    expect(joinOutdated(v1)).toBe(true);
    expect(joinOutdated({ v: undefined })).toBe(true);
    expect(joinOutdated({ v: CTM_PROTOCOL })).toBe(false);
  });

  it('the climb button bit is gone: the stick button is DIVE only', async () => {
    expect(await import('../messages')).not.toHaveProperty(['BTN', 'CLIMB'].join('_'));
  });

  it('cleanName trims and caps', () => {
    expect(cleanName('  Gaius   Julius ')).toBe('Gaius Julius');
    expect(cleanName('x'.repeat(40))).toHaveLength(NAME_MAX);
    expect(cleanName('   ')).toBe('');
  });
});
