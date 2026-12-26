// A fake Tone module for the song tests: records every node, trigger and automation call, and lets a test
// fire the bar loops and the Transport's one-off events by hand. Only the surface the songs use.
import type { SongContext, ToneModule } from '@pcg/audio-kit';

export class FakeParam {
  readonly calls: { op: string; args: number[] }[] = [];
  private log(op: string, args: number[]): this {
    this.calls.push({ op, args });
    return this;
  }
  rampTo(...args: number[]) {
    return this.log('rampTo', args);
  }
  setValueAtTime(...args: number[]) {
    return this.log('setValueAtTime', args);
  }
  linearRampToValueAtTime(...args: number[]) {
    return this.log('linearRamp', args);
  }
  setTargetAtTime(...args: number[]) {
    return this.log('setTarget', args);
  }
}

export class FakeNode {
  readonly triggers: { note: string; time: number }[] = [];
  readonly connections: unknown[] = [];
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly playbackRate = new FakeParam();
  readonly detune = new FakeParam();
  disposed = false;
  /** Started and not told to stop. */
  running = false;
  constructor(
    readonly kind: string,
    readonly args: readonly unknown[],
  ) {}
  connect(dst: unknown): this {
    this.connections.push(dst);
    return this;
  }
  start(): this {
    this.running = true;
    return this;
  }
  stop(): this {
    if (this.disposed) throw new Error(`${this.kind} stopped after dispose`);
    this.running = false;
    return this;
  }
  private hit(note: string, time: number): this {
    if (this.disposed) throw new Error(`${this.kind} used after dispose`);
    this.triggers.push({ note, time });
    return this;
  }
  triggerAttack(note: string, time: number): this {
    return this.hit(note, time);
  }
  triggerAttackRelease(note: string, _duration: number, time: number): this {
    return this.hit(note, time);
  }
  dispose(): this {
    this.disposed = true;
    return this;
  }
}

const KINDS = [
  'Gain',
  'Convolver',
  'Sampler',
  'Synth',
  'MembraneSynth',
  'LFO',
  'Noise',
  'BiquadFilter',
  'Panner',
  'Oscillator',
  'ToneBufferSource',
] as const;

export function createFakeTone() {
  const nodes: FakeNode[] = [];
  const loops: { cb: (time: number) => void; interval: unknown; node: FakeNode }[] = [];
  const events = new Map<number, { at: number; cb: (time: number) => void }>();
  let nextId = 1;
  /** Transport stops, and how many loops and events were on it by then. */
  const stops: { at: number; scheduled: number }[] = [];
  const make = (kind: string, args: readonly unknown[]): FakeNode => {
    const n = new FakeNode(kind, args);
    nodes.push(n);
    return n;
  };
  const cls = (kind: string) =>
    function (this: unknown, ...args: unknown[]) {
      return make(kind, args);
    };
  const buffer = (data: unknown) => Object.assign(make('Buffer', []), { data, duration: 1 });
  const tone = {
    ...Object.fromEntries(KINDS.map((k) => [k, cls(k)])),
    ToneAudioBuffer: { fromArray: buffer },
    Loop: function (cb: (time: number) => void, interval: unknown) {
      const node = make('Loop', [interval]);
      loops.push({ cb, interval, node });
      return node;
    },
    getContext: () => ({ sampleRate: 8000 }),
    getTransport: () => ({
      scheduleOnce(cb: (time: number) => void, at: number) {
        events.set(nextId, { at, cb });
        return nextId++;
      },
      clear: (id: number) => void events.delete(id),
      stop: (at: number) => void stops.push({ at, scheduled: loops.length + events.size }),
    }),
  };
  const output = new FakeNode('Output', []);
  return {
    ctx: {
      tone: tone as unknown as ToneModule,
      output: output as unknown as SongContext['output'],
    } satisfies SongContext,
    output,
    nodes,
    loops,
    stops,
    events,
    of: (kind: string) => nodes.filter((n) => n.kind === kind),
    /** Fires the bar loops ('1m') at `time`. */
    bar(time: number) {
      for (const l of loops) if (l.interval === '1m') l.cb(time);
    },
    /** Fires the loops that aren't on the bar (the crowd's) at `time`. */
    crowd(time: number) {
      for (const l of loops) if (l.interval !== '1m') l.cb(time);
    },
    /** Fires the next one-off Transport event and returns when it was due. */
    next(): number {
      const [id, e] = [...events].sort((a, b) => a[1].at - b[1].at)[0]!;
      events.delete(id);
      e.cb(e.at);
      return e.at;
    },
  };
}
