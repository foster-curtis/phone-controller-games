// Phone screens (CTM5, SPEC §6.13): router by `Screen.kind`, DIVE and head start, the monkey toggle,
// leader-only buttons, Give feedback, and the monkey's green kept to monkey-side elements (§6.0).
import { feedbackUrl } from '@pcg/catalog';
import { afterEach, describe, expect, it, vi } from 'vitest';
import controllerCss from '../../styles/controller.css?raw';
import {
  BTN_DIVE,
  CTM_PROTOCOL,
  GAME_ID,
  isPhoneScreen,
  type InputTuple,
  type PhoneScreen,
} from '../../shared/messages';
import { SAMPLES, SAMPLE_IDS, sampleLobby } from '../samples';
import { mount, pointer, type Harness } from './helpers';

let h: Harness;
afterEach(() => {
  h?.app.destroy();
  vi.useRealTimers();
});

const KINDS: PhoneScreen['kind'][] = [
  'lobby',
  'rules',
  'role',
  'headStart',
  'keeper',
  'monkey',
  'frozen',
  'caught',
  'timeUp',
  'results',
  'waiting',
  'roomFull',
  'paused',
  'resume',
  'calledOff',
  'outdated',
];

const inputs = (x: Harness) => x.sent().flatMap((m) => (m.t === 'in' ? [m.s as InputTuple] : []));

describe('screen router', () => {
  it('has a sample for every kind, and each passes the wire guard', () => {
    const kinds = new Set(SAMPLE_IDS.map((id) => SAMPLES[id]!().kind));
    for (const k of KINDS) expect(kinds.has(k), k).toBe(true);
    for (const id of SAMPLE_IDS) expect(isPhoneScreen(SAMPLES[id]!()), id).toBe(true);
  });

  it.each(SAMPLE_IDS)('sample %s renders [data-screen=<kind>]', (id) => {
    h = mount();
    const s = SAMPLES[id]!();
    h.show(s);
    expect(h.screen(s.kind), s.kind).not.toBeNull();
    expect(h.app.screen()).toBe(s.kind);
  });

  it('shows join first, then Connected after joined, then the host screen', () => {
    h = mount();
    expect(h.screen('join')).not.toBeNull();
    h.client.emit({ t: 'joined', name: 'Sam' });
    expect(h.screen('connected')).not.toBeNull();
    h.show({ kind: 'waiting' });
    expect(h.screen('connected')).toBeNull();
    // A `joined` after a reconnect must not cover the host's screen.
    h.client.emit({ t: 'joined', name: 'Sam' });
    expect(h.screen('waiting')).not.toBeNull();
  });

  it('join sends the protocol version', () => {
    h = mount();
    const root = h.root;
    (root.querySelector('input[name=name]') as HTMLInputElement).value = 'Sam';
    root.querySelector('form')!.requestSubmit();
    expect(h.sent()).toContainEqual({ t: 'join', name: 'Sam', v: CTM_PROTOCOL });
  });

  it('shows the room-full, waiting and called-off texts', () => {
    h = mount();
    h.show({ kind: 'roomFull', max: 5 });
    expect(h.screen('roomFull')!.textContent).toContain('Room full: 5 players max');
    h.show({ kind: 'waiting' });
    expect(h.screen('waiting')!.textContent).toContain("You're in next round!");
    expect(h.screen('waiting')!.textContent).toContain('Watch the TV.');
    h.show({ kind: 'paused', endsInMs: 15000 });
    expect(h.screen('paused')!.textContent).toContain('Waiting for the monkey…');
  });

  it('outdated offers a reload', () => {
    h = mount();
    h.show({ kind: 'outdated' });
    h.screen('outdated')!.querySelector<HTMLElement>('[data-action=reload]')!.click();
    expect(h.reloads).toBe(1);
  });

  it('rules: everyone is told to watch the TV; only the leader gets Next / Skip', () => {
    h = mount();
    h.show({ kind: 'rules', card: 0, cards: 6, leader: false });
    expect(h.screen('rules')!.textContent).toContain('Watch the TV');
    expect(h.screen('rules')!.querySelector('#next')).toBeNull();
    h.show({ kind: 'rules', card: 0, cards: 6, leader: true });
    h.screen('rules')!.querySelector<HTMLElement>('#next')!.click();
    h.screen('rules')!.querySelector<HTMLElement>('#skip')!.click();
    expect(h.sent()).toEqual([{ t: 'rulesNext' }, { t: 'rulesSkip' }]);
  });
});

describe('role reveal', () => {
  it('names the role and shows the monkey loading bar slot', () => {
    h = mount();
    h.show({ kind: 'role', role: 'monkey', color: 'cobalt', look: 'man' });
    expect(h.screen('role')!.textContent).toContain("YOU'RE THE MONKEY!");
    expect(h.screen('role')!.querySelector('[data-slot=monkey-load]')).not.toBeNull();
    h.show({ kind: 'role', role: 'keeper', color: 'cobalt', look: 'woman' });
    expect(h.screen('role')!.textContent).toContain("YOU'RE A ZOOKEEPER");
    expect(h.screen('role')!.querySelector('[data-slot=monkey-load]')).toBeNull();
    expect(h.screen('role')!.querySelector('.keeper-look')!.getAttribute('data-look')).toBe(
      'woman',
    );
  });
});

describe('lobby', () => {
  it('the monkey toggle sends monkeyToggle', () => {
    h = mount();
    h.show({ kind: 'lobby', lobby: sampleLobby(3) });
    h.screen('lobby')!.querySelector<HTMLElement>('[data-action=monkeyToggle]')!.click();
    expect(h.sent()).toEqual([{ t: 'monkeyToggle', on: true }]);
  });

  it('toggling off sends on:false when it is on', () => {
    h = mount();
    const lobby = sampleLobby(3);
    lobby.players[0]!.monkeyToggle = true;
    h.show({ kind: 'lobby', lobby });
    h.screen('lobby')!.querySelector<HTMLElement>('[data-action=monkeyToggle]')!.click();
    expect(h.sent()).toEqual([{ t: 'monkeyToggle', on: false }]);
  });

  it('sends ready, color and look intents; taken colors are disabled', () => {
    h = mount();
    h.show({ kind: 'lobby', lobby: sampleLobby(3) });
    const lobby = h.screen('lobby')!;
    lobby.querySelector<HTMLElement>('[data-action=ready]')!.click();
    lobby.querySelector<HTMLElement>('[data-color-option=sky]')!.click();
    lobby.querySelector<HTMLElement>('[data-look-option=woman]')!.click();
    lobby.querySelector<HTMLElement>('[data-look-option=random]')!.click();
    expect(h.sent()).toEqual([
      { t: 'ready', ready: true },
      { t: 'color', color: 'sky' },
      { t: 'look', look: 'woman' },
      { t: 'look', look: 'random' },
    ]);
    // Robin (crimson) and Alex (berry) hold theirs.
    expect(lobby.querySelector<HTMLButtonElement>('[data-color-option=crimson]')!.disabled).toBe(
      true,
    );
    expect(lobby.querySelector<HTMLButtonElement>('[data-color-option=cobalt]')!.disabled).toBe(
      false,
    );
  });

  it('How to play and Start are for the leader only', () => {
    h = mount();
    h.show({ kind: 'lobby', lobby: sampleLobby(4, false) });
    expect(h.screen('lobby')!.querySelector('[data-action=start]')).toBeNull();
    expect(h.screen('lobby')!.querySelector('[data-action=howToPlay]')).toBeNull();
    h.show({ kind: 'lobby', lobby: sampleLobby(4, true) });
    h.screen('lobby')!.querySelector<HTMLElement>('[data-action=howToPlay]')!.click();
    h.screen('lobby')!.querySelector<HTMLElement>('[data-action=start]')!.click();
    expect(h.sent()).toEqual([{ t: 'howToPlay' }, { t: 'start' }]);
  });

  it('Start is disabled below the minimum and says how many are needed', () => {
    h = mount();
    h.show({ kind: 'lobby', lobby: sampleLobby(2, true) });
    const start = h.screen('lobby')!.querySelector<HTMLButtonElement>('[data-action=start]')!;
    expect(start.disabled).toBe(true);
    expect(start.textContent).toBe('Need 3 players');
  });
});

describe('keeper controller', () => {
  it('DIVE sets the DIVE bit while held and clears it on release', () => {
    h = mount();
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true });
    const dive = h.screen('keeper')!.querySelector<HTMLButtonElement>('[data-action=dive]')!;
    expect(dive.disabled).toBe(false);
    pointer(dive, 'pointerdown', 1);
    expect(inputs(h).at(-1)![2] & BTN_DIVE).toBe(BTN_DIVE);
    pointer(dive, 'pointerup', 1);
    expect(inputs(h).at(-1)![2] & BTN_DIVE).toBe(0);
  });

  it('DIVE is disabled during the head start and shows the countdown', () => {
    vi.useFakeTimers();
    h = mount();
    h.show({ kind: 'headStart', role: 'keeper', endsInMs: 7000 });
    const view = h.screen('headStart')!;
    const dive = view.querySelector<HTMLButtonElement>('[data-action=dive]')!;
    expect(dive.disabled).toBe(true);
    expect(dive.textContent).toBe('7');
    pointer(dive, 'pointerdown', 1);
    expect(inputs(h).every((t) => (t[2] & BTN_DIVE) === 0)).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(dive.textContent).toBe('4');
    // The head start ends: the same view stays, DIVE lights up.
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true });
    expect(h.screen('keeper')!.querySelector('[data-action=dive]')).toBe(dive);
    expect(dive.disabled).toBe(false);
    expect(dive.textContent).toBe('DIVE');
  });

  it('the stick sends zero during the head start and wakes at GO', () => {
    vi.useFakeTimers();
    h = mount();
    h.show({ kind: 'headStart', role: 'keeper', endsInMs: 7000 });
    const zone = h.screen('headStart')!.querySelector('[data-role=stick-zone]')!;
    pointer(zone, 'pointerdown', 2, 100, 100);
    pointer(zone, 'pointermove', 2, 100, 164);
    vi.advanceTimersByTime(300);
    expect(inputs(h).length).toBeGreaterThan(0);
    expect(inputs(h).every((t) => t[0] === 0 && t[1] === 0)).toBe(true);
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true });
    vi.advanceTimersByTime(300);
    expect(inputs(h).at(-1)![1]).toBe(100); // the held thumb counts from GO
  });

  it('canDive false disables DIVE and drops a held bit', () => {
    h = mount();
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true });
    const dive = h.screen('keeper')!.querySelector<HTMLButtonElement>('[data-action=dive]')!;
    pointer(dive, 'pointerdown', 1);
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: false });
    expect(dive.disabled).toBe(true);
    expect(inputs(h).at(-1)![2] & BTN_DIVE).toBe(0);
  });

  it('the floating joystick sends the stick vector, y down, through the input sender', () => {
    vi.useFakeTimers();
    h = mount();
    h.show({ kind: 'keeper', color: 'crimson', name: 'Sam', canDive: true });
    const zone = h.screen('keeper')!.querySelector('[data-role=stick-zone]')!;
    pointer(zone, 'pointerdown', 2, 100, 100);
    pointer(zone, 'pointermove', 2, 100, 164);
    vi.advanceTimersByTime(100); // analog changes are paced (30 Hz)
    const t = inputs(h).at(-1)!;
    expect(t[0]).toBe(0);
    expect(t[1]).toBe(100);
    expect(t[3]).toBe(0);
    pointer(zone, 'pointerup', 2);
    vi.advanceTimersByTime(100);
    expect(inputs(h).at(-1)).toEqual([0, 0, 0, 0]);
  });

  it('shows the player-color banner with the name', () => {
    h = mount();
    h.show({ kind: 'keeper', color: 'berry', name: 'Robin', canDive: true });
    const b = h.screen('keeper')!.querySelector<HTMLElement>('[data-role=banner]')!;
    expect(b.textContent).toBe('Robin');
    expect(b.dataset.color).toBe('berry');
  });

  it('stops sending when the screen changes', () => {
    vi.useFakeTimers();
    h = mount();
    h.show({ kind: 'keeper', color: 'berry', name: 'Robin', canDive: true });
    h.show({ kind: 'frozen' });
    const n = h.sent().length;
    vi.advanceTimersByTime(2000);
    expect(h.sent().length).toBe(n);
  });
});

describe('caught, results', () => {
  it('Caught! names the catcher in their color', () => {
    h = mount();
    h.show({ kind: 'caught', catcher: { name: 'Robin', color: 'berry' } });
    const v = h.screen('caught')!;
    expect(v.textContent).toContain('Caught!');
    expect(v.querySelector<HTMLElement>('[data-role=catcher]')!.dataset.color).toBe('berry');
  });

  it("Time's up!", () => {
    h = mount();
    h.show({ kind: 'timeUp' });
    expect(h.screen('timeUp')!.textContent).toContain("Time's up!");
  });

  it('Give feedback opens the catalog form in a new tab', () => {
    h = mount();
    h.show(SAMPLES.resultsKeeper!());
    const a = h.screen('results')!.querySelector<HTMLAnchorElement>('[data-action=feedback]')!;
    expect(a.getAttribute('href')).toBe(feedbackUrl(GAME_ID));
    expect(a.target).toBe('_blank');
    expect(a.rel).toContain('noopener');
  });

  it('Continue is for the leader only and sends continue', () => {
    h = mount();
    h.show(SAMPLES.resultsKeeper!());
    expect(h.screen('results')!.querySelector('[data-action=continue]')).toBeNull();
    h.show(SAMPLES.resultsLeader!());
    h.screen('results')!.querySelector<HTMLElement>('[data-action=continue]')!.click();
    expect(h.sent()).toEqual([{ t: 'continue' }]);
  });

  it('shows the role-appropriate compact stats', () => {
    h = mount();
    h.show(SAMPLES.resultsMonkey!());
    let text = h.screen('results')!.textContent!;
    expect(text).toContain('THE MONKEY ESCAPES!');
    for (const t of ['Survived', '90.0 s', 'Distance run', '412 m']) expect(text).toContain(t);
    expect(text).not.toContain('Dives');
    expect(text).not.toMatch(/gate|vine/i);
    h.show(SAMPLES.resultsKeeper!());
    text = h.screen('results')!.textContent!;
    expect(text).toContain('KEEPERS WIN!');
    for (const t of ['Dives', 'Misses', 'You made the catch!', 'Closest for longest'])
      expect(text).toContain(t);
    expect(text).not.toMatch(/gate|vine/i);
  });
});

describe('monkey green (SPEC §6.0)', () => {
  const MONKEY_SIDE = '[data-side=monkey]';
  const leafy = (e: Element) =>
    /leaf/.test(e.getAttribute('class') ?? '') || /leaf/.test(e.getAttribute('style') ?? '');

  it.each(SAMPLE_IDS)('sample %s: leaf-styled elements are all monkey-side', (id) => {
    h = mount();
    h.show(SAMPLES[id]!());
    for (const e of h.root.querySelectorAll('*'))
      if (leafy(e)) expect(e.closest(MONKEY_SIDE), `${id}: ${e.className}`).not.toBeNull();
  });

  it('keeper screens carry no monkey-side element', () => {
    h = mount();
    for (const id of [
      'lobby',
      'keeper',
      'headStartKeeper',
      'roleKeeper',
      'resultsKeeper',
      'waiting',
    ]) {
      h.show(SAMPLES[id]!());
      if (id === 'lobby') continue; // the lobby's toggle is the monkey-side element, by design
      expect(h.root.querySelector(MONKEY_SIDE), id).toBeNull();
    }
  });

  it('the lobby toggle is the leaf block with the monkey face', () => {
    h = mount();
    h.show({ kind: 'lobby', lobby: sampleLobby(3) });
    const t = h.screen('lobby')!.querySelector('[data-action=monkeyToggle]')!;
    expect(t.classList.contains('block-leaf')).toBe(true);
    expect(t.querySelector('img.monkey-face')).not.toBeNull();
  });

  it('controller.css uses leaf tokens only in monkey-side selectors', () => {
    const rules = controllerCss.matchAll(/([^{}]+)\{([^{}]*)\}/g);
    for (const [, selector = '', body = ''] of rules) {
      if (!/--leaf/.test(body)) continue;
      expect(selector, selector).toMatch(/monkey|load-|data-side='monkey'|stats/);
    }
  });
});
