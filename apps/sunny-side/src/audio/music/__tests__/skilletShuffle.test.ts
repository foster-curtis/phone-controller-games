// "Skillet Shuffle" (SPEC §6.10.6) against a fake Tone that records every node and Part it makes:
// layers by intensity, mute, filter, stings, full disposal, pentatonic notes.
import type { SongContext, ToneModule } from '@pcg/audio-kit';
import { describe, expect, it } from 'vitest';
import { songs, skilletShuffle } from '../index';
import { skilletNotes } from '../skilletShuffle';

interface Call {
  op: string;
  args: unknown[];
}

class FakeParam {
  readonly calls: Call[] = [];
  value = 0;
  rampTo(...args: unknown[]) {
    this.calls.push({ op: 'rampTo', args });
    return this;
  }
  setValueAtTime(...args: unknown[]) {
    this.calls.push({ op: 'setValueAtTime', args });
    return this;
  }
}

function createFakeTone() {
  const nodes: FakeNode[] = [];
  const timers: { fn: () => void; s: number }[] = [];
  let clock = 0;

  class FakeNode {
    readonly kind: string;
    readonly args: unknown[];
    readonly triggers: unknown[][] = [];
    readonly connections: unknown[] = [];
    readonly gain = new FakeParam();
    readonly frequency = new FakeParam();
    disposed = false;
    constructor(kind: string, args: unknown[]) {
      this.kind = kind;
      this.args = args;
      nodes.push(this);
    }
    connect(dst: unknown) {
      this.connections.push(dst);
      return this;
    }
    triggerAttackRelease(...args: unknown[]) {
      if (this.disposed) throw new Error(`${this.kind} used after dispose`);
      this.triggers.push(args);
      return this;
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }

  class FakePart extends FakeNode {
    loop: boolean | number = false;
    loopEnd: unknown = undefined;
    started: unknown = undefined;
    readonly callback: (time: number, ev: unknown) => void;
    readonly events: { time: string }[];
    constructor(callback: (time: number, ev: unknown) => void, events: { time: string }[]) {
      super('Part', [callback, events]);
      this.callback = callback;
      this.events = events;
    }
    start(time: unknown) {
      this.started = time;
      return this;
    }
    /** Fire every event once at `time` (as if the loop reached each one then). */
    fireAll(time: number) {
      for (const ev of this.events) this.callback(time, ev);
    }
  }

  const cls = (kind: string) =>
    class extends FakeNode {
      constructor(...args: unknown[]) {
        super(kind, args);
      }
    };

  const tone = {
    Filter: cls('Filter'),
    Gain: cls('Gain'),
    MonoSynth: cls('MonoSynth'),
    FMSynth: cls('FMSynth'),
    NoiseSynth: cls('NoiseSynth'),
    Part: FakePart,
    now: () => clock,
    getContext: () => ({
      setTimeout: (fn: () => void, s: number) => timers.push({ fn, s }),
    }),
  };
  const output = new FakeNode('Output', []);
  nodes.length = 0;
  const ctx: SongContext = {
    tone: tone as unknown as ToneModule,
    output: output as unknown as SongContext['output'],
  };
  return {
    ctx,
    output,
    nodes,
    timers,
    setNow: (t: number) => (clock = t),
    of: (kind: string) => nodes.filter((n) => n.kind === kind),
    parts: () => nodes.filter((n): n is FakePart => n instanceof FakePart),
  };
}

type Fake = ReturnType<typeof createFakeTone>;

/** Which synth kinds sounded when every Part fires at `time`. */
function soundingAt(fake: Fake, time: number) {
  const before = fake.nodes.map((n) => n.triggers.length);
  for (const part of fake.parts()) part.fireAll(time);
  const [bass] = fake.of('MonoSynth');
  const [lead] = fake.of('FMSynth');
  const [hatMain, hatBusy, clap] = fake.of('NoiseSynth');
  const fired = (n: (typeof fake.nodes)[number] | undefined) =>
    n ? n.triggers.length - (before[fake.nodes.indexOf(n)] ?? 0) : 0;
  return {
    bass: fired(bass),
    marimba: fired(lead),
    hat: fired(hatMain),
    hatBusy: fired(hatBusy),
    clap: fired(clap),
  };
}

describe('skilletShuffle', () => {
  it('is the game’s song list and matches the spec’s shape', () => {
    expect(songs).toEqual([skilletShuffle]);
    expect(skilletShuffle.bpm).toBeGreaterThanOrEqual(110);
    expect(skilletShuffle.bpm).toBeLessThanOrEqual(120);
    expect(skilletShuffle.swing).toBeGreaterThan(0);
    expect(skilletShuffle.intensities).toBe(3);
    expect(skilletShuffle.lobbyDb).toBe(-12);
    expect(Object.keys(skilletShuffle.stings ?? {}).sort()).toEqual(['match', 'round']);
  });

  it('builds looping parts on the Transport, all connected toward the output', () => {
    const fake = createFakeTone();
    const song = skilletShuffle.create(fake.ctx);
    expect(song.layerNames).toEqual(['bass', 'hat', 'marimba', 'clap']);
    expect(fake.of('MonoSynth')).toHaveLength(1);
    expect(fake.of('FMSynth')).toHaveLength(1);
    expect(fake.of('NoiseSynth')).toHaveLength(3);
    const parts = fake.parts();
    expect(parts).toHaveLength(4);
    for (const p of parts) {
      expect(p.loop).toBe(true);
      expect(p.started).toBe(0);
    }
    expect(parts.map((p) => p.loopEnd).sort()).toEqual(['1m', '1m', '8m', '8m']);
    // Exactly one node feeds the song output: the song-wide filter.
    const toOutput = fake.nodes.filter((n) => n.connections.includes(fake.output));
    expect(toOutput.map((n) => n.kind)).toEqual(['Filter']);
    song.dispose();
  });

  it('adds layers per intensity, at the time the host passes', () => {
    const fake = createFakeTone();
    const song = skilletShuffle.create(fake.ctx);

    song.setIntensity(0, 0);
    expect(soundingAt(fake, 1)).toMatchObject({ marimba: 0, hatBusy: 0, clap: 0 });
    const simmer = soundingAt(fake, 1);
    expect(simmer.bass).toBeGreaterThan(0);
    expect(simmer.hat).toBeGreaterThan(0);

    song.setIntensity(1, 10);
    // Before the bar line it is still simmer; from it, the marimba plays.
    expect(soundingAt(fake, 9.9).marimba).toBe(0);
    const frying = soundingAt(fake, 10);
    expect(frying.marimba).toBeGreaterThan(0);
    expect(frying.clap).toBe(0);
    expect(frying.hatBusy).toBe(0);

    song.setIntensity(2, 20);
    const boiling = soundingAt(fake, 20);
    expect(boiling.clap).toBe(2);
    expect(boiling.hatBusy).toBeGreaterThan(0);
    expect(boiling.marimba).toBeGreaterThan(0);

    // Back down to simmer.
    song.setIntensity(0, 30);
    expect(soundingAt(fake, 31)).toMatchObject({ marimba: 0, hatBusy: 0, clap: 0 });

    // The song filter: mostly closed at 0, fully open at 2, each ramp starting at the bar line.
    const filter = fake.nodes.find((n) => n.connections.includes(fake.output));
    const ramps = filter?.frequency.calls.map((c) => [c.args[0], c.args[2]]);
    expect(ramps).toEqual([
      [700, 0],
      [2200, 10],
      [16000, 20],
      [700, 30],
    ]);
    song.dispose();
  });

  it('mutes and unmutes a layer through its own gain', () => {
    const fake = createFakeTone();
    const song = skilletShuffle.create(fake.ctx);
    const gains = fake.of('Gain');
    expect(gains).toHaveLength(4);
    song.setLayerMuted('marimba', true);
    song.setLayerMuted('nope', true); // unknown names are ignored
    const muted = gains.filter((g) => g.gain.calls.length > 0);
    expect(muted).toHaveLength(1);
    expect(muted[0]?.gain.calls[0]?.args[0]).toBe(0);
    // That gain is the one the lead feeds.
    const [lead] = fake.of('FMSynth');
    expect(lead?.connections).toContain(muted[0]);
    song.setLayerMuted('marimba', false);
    expect(muted[0]?.gain.calls[1]?.args[0]).toBe(1);
    song.dispose();
  });

  it('dispose() disposes every node and part it made', () => {
    const fake = createFakeTone();
    const song = skilletShuffle.create(fake.ctx);
    for (let l = 0; l <= 2; l++) song.setIntensity(l, l * 4);
    song.dispose();
    expect(fake.nodes.length).toBeGreaterThan(0);
    expect(fake.nodes.filter((n) => !n.disposed).map((n) => n.kind)).toEqual([]);
  });

  it.each([
    ['round', 2],
    ['match', 4],
  ] as const)('the %s sting returns its length and disposes its nodes after it', (id, length) => {
    const fake = createFakeTone();
    fake.setNow(5);
    const fn = skilletShuffle.stings?.[id];
    expect(fn?.(fake.ctx, 5.1)).toBe(length);
    const synths = fake.of('FMSynth');
    const notes = synths.flatMap((s) => s.triggers.map((t) => t[0]));
    expect(notes.length).toBeGreaterThan(5);
    // Every hit starts at or after the sting time and before its end.
    for (const t of synths.flatMap((s) => s.triggers.map((x) => x[2] as number))) {
      expect(t).toBeGreaterThanOrEqual(5.1);
      expect(t).toBeLessThan(5.1 + length);
    }
    expect(fake.of('NoiseSynth')[0]?.triggers).toHaveLength(1); // the swell
    if (id === 'match') expect(synths.length).toBeGreaterThan(1); // the chord voices
    expect(fake.timers).toHaveLength(1);
    expect(fake.timers[0]?.s).toBeCloseTo(0.1 + length, 6);
    expect(fake.nodes.some((n) => n.disposed)).toBe(false);
    fake.timers[0]?.fn();
    expect(fake.nodes.filter((n) => !n.disposed)).toEqual([]);
  });

  it('uses only C major pentatonic pitch classes (C D E G A)', () => {
    expect(skilletNotes.length).toBeGreaterThan(40);
    for (const note of skilletNotes) expect(note, note).toMatch(/^[CDEGA][0-9]$/);
    // And every pattern event the parts were built from.
    const fake = createFakeTone();
    const song = skilletShuffle.create(fake.ctx);
    const partNotes = fake
      .parts()
      .flatMap((p) => p.events)
      .flatMap((e) => ('note' in e ? [(e as { note: string }).note] : []));
    expect(partNotes.length).toBeGreaterThan(30);
    for (const note of partNotes) expect(note).toMatch(/^[CDEGA][0-9]$/);
    song.dispose();
  });
});
