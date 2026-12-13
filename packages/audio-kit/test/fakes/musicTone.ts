// A fake Tone.js module for the music host tests: a manual audio clock, a Transport that counts
// what was scheduled and what is still live, Gains that record their automation, and context
// timeouts on the same clock. Only the surface the host uses.
import type { ToneModule } from '../../src/types';

type Cb = (time: number) => void;

interface TransportEvent {
  /** Transport seconds. */
  time: number;
  cb: Cb;
  repeat: number | null;
}

export class FakeParam {
  value: number;
  readonly calls: { op: string; value?: number; time?: number; ramp?: number }[] = [];
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): this {
    this.calls.push({ op: 'set', value, time });
    this.value = value;
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.calls.push({ op: 'cancel', time });
    return this;
  }
  rampTo(value: number, ramp: number): this {
    this.calls.push({ op: 'ramp', value, ramp });
    this.value = value;
    return this;
  }
}

export function createFakeTone() {
  let clock = 0;
  let nextId = 1;
  const events = new Map<number, TransportEvent>();
  const timers = new Map<number, { at: number; fn: () => void }>();
  const gains: FakeGain[] = [];
  const connections: { src: unknown; dst: unknown }[] = [];
  const contexts: unknown[] = [];
  const counts = { scheduled: 0, cleared: 0 };

  class FakeGain {
    readonly gain: FakeParam;
    disposed = false;
    constructor(value = 1) {
      this.gain = new FakeParam(value);
      gains.push(this);
    }
    connect(dst: unknown): this {
      connections.push({ src: this, dst });
      return this;
    }
    dispose(): this {
      this.disposed = true;
      return this;
    }
  }

  const transport = {
    state: 'stopped' as 'started' | 'stopped',
    startedAt: 0,
    bpm: { value: 120 },
    swing: 0,
    swingSubdivision: '8n',
    start(time?: number) {
      transport.state = 'started';
      transport.startedAt = time ?? clock;
      return transport;
    },
    stop() {
      transport.state = 'stopped';
      return transport;
    },
    scheduleOnce(cb: Cb, time: number) {
      const id = nextId++;
      counts.scheduled++;
      events.set(id, { time, cb, repeat: null });
      return id;
    },
    scheduleRepeat(cb: Cb, interval: number, startTime = 0) {
      const id = nextId++;
      counts.scheduled++;
      events.set(id, { time: startTime, cb, repeat: interval });
      return id;
    },
    clear(id: number) {
      if (events.delete(id)) counts.cleared++;
      return transport;
    },
    cancel(after = 0) {
      for (const [id, e] of events) {
        if (e.time >= after) {
          events.delete(id);
          counts.cleared++;
        }
      }
      return transport;
    },
  };

  const context = {
    setTimeout(fn: () => void, seconds: number) {
      const id = nextId++;
      timers.set(id, { at: clock + seconds, fn });
      return id;
    },
    clearTimeout(id: number) {
      timers.delete(id);
      return context;
    },
  };

  class FakeContext {
    constructor(readonly raw: unknown) {
      contexts.push(this);
    }
  }

  const module = {
    Context: FakeContext,
    Gain: FakeGain,
    setContext(ctx: unknown) {
      contexts.push({ set: ctx });
    },
    getContext: () => context,
    getTransport: () => transport,
    now: () => clock,
    connect(src: unknown, dst: unknown) {
      connections.push({ src, dst });
    },
  };

  /** Moves the clock to `to`, firing due Transport events (while started) and timeouts in order. */
  function advance(to: number): void {
    for (;;) {
      let due: { at: number; run: () => void } | null = null;
      if (transport.state === 'started') {
        for (const [id, e] of events) {
          const at = transport.startedAt + e.time;
          if (at <= to && (!due || at < due.at)) {
            due = {
              at,
              run: () => {
                if (e.repeat === null) events.delete(id);
                else e.time += e.repeat;
                e.cb(at);
              },
            };
          }
        }
      }
      for (const [id, t] of timers) {
        if (t.at <= to && (!due || t.at < due.at)) {
          due = {
            at: t.at,
            run: () => {
              timers.delete(id);
              t.fn();
            },
          };
        }
      }
      if (!due) break;
      clock = Math.max(clock, due.at);
      due.run();
    }
    clock = to;
  }

  return {
    tone: module as unknown as ToneModule,
    transport,
    counts,
    gains,
    connections,
    contexts,
    advance,
    /** Transport events still scheduled. */
    liveEvents: () => events.size,
    pendingTimers: () => timers.size,
    now: () => clock,
  };
}

export type FakeTone = ReturnType<typeof createFakeTone>;
