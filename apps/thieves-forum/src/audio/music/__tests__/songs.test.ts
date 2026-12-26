// The forum's songs (SPEC §6.11, §6.20, §12.8) against a fake Tone: layers, pitches, the round song's long
// silences and its deafness to the game, the podium's two intensities, the crowd, and full disposal.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CROWD_LAYERS } from '../crowd';
import { noteHz, renderBuzz, renderKey, renderPluck, renderRoom, renderZill, seeded } from '../dsp';
import { createForumLobby, LOBBY_BARS, lobbyNotes } from '../forumLobby';
import { forumPodium, PODIUM_BARS, podiumNotes } from '../forumPodium';
import {
  createForumRound,
  phraseSeconds,
  PHRASES,
  pickPhrase,
  REST_S,
  roundNotes,
} from '../forumRound';
import { forumLobby, forumRound, songs } from '../index';
import { createFakeTone } from './fakeTone';

const BAR_S = (bpm: number) => 240 / bpm;

describe('song list', () => {
  it('exports all three, so the sound lab lists them', () => {
    expect(songs).toEqual([forumLobby, forumRound, forumPodium]);
    expect(songs.map((s) => s.id)).toEqual(['forum-lobby', 'forum-round', 'forum-podium']);
    for (const s of songs) expect(s.lobbyDb).toBe(-12);
  });

  it('imports only types from tone and the kit', () => {
    const dir = join(import.meta.dirname, '..');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts')))
      expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(
        /^import (?!type\b)[^;]*from '(tone|@pcg\/audio-kit)/m,
      );
  });

  it.each(songs.map((s) => [s.id, s] as const))(
    '%s mutes one layer at a time and disposes everything it made',
    (_id, song) => {
      const fake = createFakeTone();
      const inst = song.create(fake.ctx);
      inst.setIntensity(song.intensities - 1, 0);
      for (let i = 0; i < 40; i++) {
        fake.bar(i * BAR_S(song.bpm));
        fake.crowd(i * 0.5);
      }
      for (const name of inst.layerNames) {
        const before = fake.of('Gain').map((g) => g.gain.calls.length);
        inst.setLayerMuted(name, true);
        const muted = fake.of('Gain').filter((g, i) => g.gain.calls.length > before[i]!);
        expect(muted, name).toHaveLength(1);
        expect(muted[0]!.gain.calls.at(-1)).toMatchObject({ op: 'rampTo', args: [0, 0.02] });
      }
      inst.setLayerMuted('nope', true);
      inst.dispose();
      const kept = fake.nodes.filter((n) => !n.disposed && n.kind !== 'Buffer');
      expect(kept.map((n) => n.kind)).toEqual([]);
      expect(fake.events.size).toBe(0);
      // Unlike Tone's oscillators, noise and loops, a disposed buffer source is never stopped for us.
      expect(fake.of('ToneBufferSource').filter((n) => n.running)).toEqual([]);
    },
  );

  it.each(songs.map((s) => [s.id, s] as const))(
    "%s clears the last song's clock before it schedules anything (TF19-fix-1)",
    (_id, song) => {
      const fake = createFakeTone();
      song.create(fake.ctx);
      expect(fake.stops).toEqual([{ at: 0, scheduled: 0 }]);
    },
  );

  it('the crowd is in the lobby and round songs, fainter in the lobby, and not in the podium song', () => {
    const layers = (song: (typeof songs)[number]) => song.create(createFakeTone().ctx).layerNames;
    expect(layers(forumLobby)).toEqual(expect.arrayContaining([...CROWD_LAYERS]));
    expect(layers(forumRound)).toEqual(expect.arrayContaining([...CROWD_LAYERS]));
    expect(layers(forumPodium).filter((n) => /rumble|murmur|chatter/.test(n))).toEqual([]);
    const crowdGain = (song: (typeof songs)[number]) => {
      const fake = createFakeTone();
      song.create(fake.ctx);
      // The crowd's master is the last gain a song connects straight to its output.
      const toOutput = fake.of('Gain').filter((g) => g.connections.includes(fake.output));
      return toOutput.at(-1)!.args[0] as number;
    };
    expect(crowdGain(forumLobby)).toBeLessThan(crowdGain(forumRound) / 1.5);
  });
});

describe('forumLobby', () => {
  it('is in D minor pentatonic', () => {
    expect(lobbyNotes.length).toBeGreaterThan(80);
    for (const n of lobbyNotes) expect(n).toMatch(/^[DFGAC]\d$/);
  });

  it('is 16 bars, with the flute answering every other pass', () => {
    expect(LOBBY_BARS).toBe(16);
    const fake = createFakeTone();
    createForumLobby(seeded(1)).create(fake.ctx);
    const flute = fake.of('Synth')[0]!;
    const heard: number[] = [];
    for (let pass = 0; pass < 4; pass++) {
      const before = flute.triggers.length;
      for (let b = 0; b < 16; b++) fake.bar((pass * 16 + b) * BAR_S(92));
      heard.push(flute.triggers.length - before);
    }
    expect(heard[0]).toBe(0);
    expect(heard[1]).toBeGreaterThan(5);
    expect(heard.slice(2)).toEqual(heard.slice(0, 2));
    // One voice: each note starts after the one before.
    const times = flute.triggers.map((t) => t.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

describe('forumRound', () => {
  it('phrases are 3–7 notes in D minor pentatonic with an occasional E', () => {
    for (const p of PHRASES) {
      expect(p.notes.length).toBeGreaterThanOrEqual(3);
      expect(p.notes.length).toBeLessThanOrEqual(7);
    }
    for (const n of roundNotes) expect(n).toMatch(/^[DFGACE]\d$/);
    const es = roundNotes.filter((n) => n.startsWith('E'));
    expect(es.length).toBeGreaterThan(0);
    expect(es.length).toBeLessThan(roundNotes.length / 10);
  });

  it('never draws the same phrase twice running', () => {
    const rng = seeded(7);
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const next = pickPhrase(rng, last);
      expect(next).not.toBe(last);
      expect(PHRASES[next]).toBeDefined();
      seen.add(next);
      last = next;
    }
    expect(seen.size).toBe(PHRASES.length);
  });

  it('leaves 10–25 s of nothing but market after each phrase, and has no drums', () => {
    const fake = createFakeTone();
    createForumRound(seeded(3)).create(fake.ctx);
    expect(fake.of('MembraneSynth')).toEqual([]);
    const samplers = fake.of('Sampler');
    const played = () => samplers.reduce((n, s) => n + s.triggers.length, 0);
    let at = fake.next();
    for (let i = 0; i < 200; i++) {
      const notes = played();
      const due = fake.next();
      // The rest starts when the phrase has rung out, so bound it by the shortest and longest phrase.
      const lengths = PHRASES.map(phraseSeconds);
      expect(due - at).toBeGreaterThanOrEqual(Math.min(...lengths) + REST_S[0]);
      expect(due - at).toBeLessThanOrEqual(Math.max(...lengths) + REST_S[1]);
      expect(played()).toBeGreaterThanOrEqual(notes + 3);
      at = due;
    }
  });

  it('cannot react to the game: one intensity, no stings, and setIntensity does nothing', () => {
    expect(forumRound.intensities).toBe(1);
    expect(forumRound.stings).toBeUndefined();
    const fake = createFakeTone();
    const inst = createForumRound(seeded(3)).create(fake.ctx);
    const calls = () =>
      fake.nodes.reduce(
        (n, x) => n + x.triggers.length + x.gain.calls.length + x.frequency.calls.length,
        0,
      );
    const before = [calls(), fake.nodes.length, fake.events.size];
    inst.setIntensity(3, 5);
    expect([calls(), fake.nodes.length, fake.events.size]).toEqual(before);
  });
});

describe('forumPodium', () => {
  const run = () => {
    const fake = createFakeTone();
    const inst = forumPodium.create(fake.ctx);
    const [lyre] = fake.of('Sampler');
    const drums = () => fake.of('MembraneSynth').reduce((n, d) => n + d.triggers.length, 0);
    return { fake, inst, lyre: lyre!, drums };
  };
  const bar = BAR_S(108);

  it('is in D major pentatonic', () => {
    for (const n of podiumNotes) expect(n).toMatch(/^([DEAB]|F#)\d$/);
  });

  it('intensity 0 is a drum that fills in, with no tune', () => {
    const { fake, inst, lyre, drums } = run();
    inst.setIntensity(0, 0);
    const perBar: number[] = [];
    for (let b = 0; b < 6; b++) {
      const before = drums();
      fake.bar(b * bar);
      perBar.push(drums() - before);
    }
    expect(perBar).toEqual([...perBar].sort((a, b) => a - b));
    expect(perBar[4]).toBeGreaterThan(perBar[0]!);
    expect(lyre.triggers).toEqual([]);
  });

  it.each(['before', 'after'] as const)(
    'intensity 1 starts the tune from its first bar, once, with the loop firing %s it',
    (order) => {
      const { fake, inst, lyre } = run();
      inst.setIntensity(0, 0);
      for (let b = 0; b < 3; b++) fake.bar(b * bar);
      const t = 3 * bar;
      if (order === 'before') fake.bar(t);
      inst.setIntensity(1, t);
      if (order === 'after') fake.bar(t);
      const first = lyre.triggers.map((x) => x.note);
      expect(first).toEqual(['D5', 'A4', 'B4', 'A4', 'F#4', 'A4']);
      for (let b = 1; b < PODIUM_BARS; b++) fake.bar(t + b * bar);
      const pass = lyre.triggers.length;
      for (let b = 0; b < PODIUM_BARS; b++) fake.bar(t + (PODIUM_BARS + b) * bar);
      // The second pass is the first again.
      expect(lyre.triggers.slice(pass).map((x) => x.note)).toEqual(
        lyre.triggers.slice(0, pass).map((x) => x.note),
      );
    },
  );
});

describe('crowd', () => {
  it('its voices keep talking for two minutes, each on its own, at speech rhythm', () => {
    const fake = createFakeTone();
    createForumRound(seeded(9)).create(fake.ctx);
    for (let t = 0; t < 120; t += 0.5) fake.crowd(t);
    const voices = fake
      .of('ToneBufferSource')
      .map((v) => v.playbackRate.calls.map((c) => c.args[1]!));
    expect(voices).toHaveLength(12);
    for (const times of voices) {
      const gaps = times.slice(1).map((t, i) => t - times[i]!);
      expect(Math.min(...gaps)).toBeGreaterThan(0.1);
      expect(Math.max(...gaps)).toBeLessThan(6);
      expect(times.at(-1)).toBeGreaterThan(110);
    }
    // No shared pulse: the voices start their syllables at different moments.
    expect(new Set(voices.map((v) => v[0]!.toFixed(3))).size).toBeGreaterThan(9);
  });
});

describe('rendered instruments', () => {
  const RATE = 44100;
  /** Strength of one frequency in the first second (Goertzel). */
  const power = (x: Float32Array, hz: number): number => {
    const c = 2 * Math.cos((2 * Math.PI * hz) / RATE);
    let a = 0;
    let b = 0;
    for (let n = 0; n < RATE; n++) {
      const y = x[n]! + c * a - b;
      b = a;
      a = y;
    }
    return a * a + b * b - c * a * b;
  };

  it.each(['C3', 'D4', 'F#5'])('a plucked %s is in tune', (note) => {
    const hz = noteHz(note);
    const x = renderPluck(hz, RATE);
    const cents = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
    const best = cents.reduce((p, q) =>
      power(x, hz * 2 ** (q / 1200)) > power(x, hz * 2 ** (p / 1200)) ? q : p,
    );
    expect(Math.abs(best)).toBeLessThanOrEqual(10);
  });

  it('every sample is finite, under full scale, and starts and ends at silence', () => {
    const all = [renderPluck(220, RATE), renderKey(220, RATE), renderZill(1760, RATE)];
    for (const x of [...all, ...renderRoom(RATE, 1)]) {
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(x[0]!)).toBeLessThan(0.01);
      expect(Math.abs(x.at(-1)!)).toBeLessThan(0.001);
    }
  });

  it('the voice buzz loops without a step at the join', () => {
    const x = renderBuzz(RATE);
    const step = (i: number) => Math.abs(x[(i + 1) % x.length]! - x[i]!);
    let most = 0;
    for (let i = 0; i < x.length - 1; i++) most = Math.max(most, step(i));
    expect(step(x.length - 1)).toBeLessThanOrEqual(most);
  });

  it('refuses a misspelled note', () => {
    expect(() => noteHz('H4')).toThrow();
  });
});
