// A fake AudioContext for engine tests: records buffer sources' start / stop times, gain values and
// ramps, and lets a test advance `currentTime` (firing 'ended' on sources that finished).

export interface ParamCall {
  readonly kind: 'set' | 'linear' | 'cancel';
  readonly value: number;
  readonly time: number;
}

export class FakeParam {
  value: number;
  readonly calls: ParamCall[] = [];
  constructor(value = 1) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): this {
    this.calls.push({ kind: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.calls.push({ kind: 'linear', value, time });
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.calls.push({ kind: 'cancel', value: NaN, time });
    return this;
  }
}

export class FakeNode {
  readonly connections: FakeNode[] = [];
  disconnected = false;
  constructor(readonly kind: string) {}
  connect<T extends FakeNode>(node: T): T {
    this.connections.push(node);
    return node;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor() {
    super('gain');
  }
}

export class FakeStereoPanner extends FakeNode {
  readonly pan = new FakeParam(0);
  constructor() {
    super('panner');
  }
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  constructor() {
    super('compressor');
  }
}

export class FakeBuffer {
  readonly data: Float32Array;
  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.data = new Float32Array(length);
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(_channel: number): Float32Array {
    return this.data;
  }
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  readonly playbackRate = new FakeParam(1);
  onended: (() => void) | null = null;
  startAt: number | null = null;
  stopAt: number | null = null;
  /** Set when stop() was called before the source's start time came (it never sounded). */
  cancelledBeforeStart = false;
  ended = false;
  constructor(private readonly ctx: FakeAudioContext) {
    super('source');
  }
  start(when = 0): void {
    this.startAt = when;
  }
  stop(when = 0): void {
    this.stopAt = when;
    if (this.startAt !== null && this.startAt > this.ctx.currentTime) {
      this.cancelledBeforeStart = true;
    }
  }
  /** When it would finish on its own. */
  get endsAt(): number {
    const len = this.buffer ? this.buffer.duration / this.playbackRate.value : 0;
    return (this.startAt ?? 0) + len;
  }
}

export interface FakeOptions {
  state?: AudioContextState;
  /** Make resume() reject (autoplay refused). */
  rejectResume?: boolean;
  sampleRate?: number;
}

export class FakeAudioContext {
  currentTime = 0;
  state: AudioContextState;
  readonly sampleRate: number;
  readonly destination = new FakeNode('destination');
  readonly sources: FakeSource[] = [];
  readonly gains: FakeGain[] = [];
  readonly buffers: FakeBuffer[] = [];
  readonly panners: FakeStereoPanner[] = [];
  compressor: FakeCompressor | null = null;
  resumeCalls = 0;
  suspendCalls = 0;
  closed = false;
  onstatechange: (() => void) | null = null;
  constructor(private readonly opts: FakeOptions = {}) {
    this.state = opts.state ?? 'suspended';
    this.sampleRate = opts.sampleRate ?? 48000;
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createStereoPanner(): FakeStereoPanner {
    const p = new FakeStereoPanner();
    this.panners.push(p);
    return p;
  }
  createDynamicsCompressor(): FakeCompressor {
    this.compressor = new FakeCompressor();
    return this.compressor;
  }
  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    if (length <= 0) throw new Error('NotSupportedError');
    const b = new FakeBuffer(channels, length, sampleRate);
    this.buffers.push(b);
    return b;
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource(this);
    this.sources.push(s);
    return s;
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    if (this.opts.rejectResume) return Promise.reject(new Error('not allowed'));
    this.state = 'running';
    this.onstatechange?.();
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    this.state = 'suspended';
    this.onstatechange?.();
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closed = true;
    this.state = 'closed';
    return Promise.resolve();
  }
  /** Moves the clock and fires 'ended' on every started, unstopped source that has finished. */
  advance(seconds: number): void {
    this.currentTime += seconds;
    for (const s of this.sources) {
      if (s.ended || s.startAt === null || s.stopAt !== null) continue;
      if (s.endsAt <= this.currentTime) {
        s.ended = true;
        s.onended?.();
      }
    }
  }
  /** Sources started and not stopped (sounding or pending). */
  live(): FakeSource[] {
    return this.sources.filter((s) => s.startAt !== null && s.stopAt === null && !s.ended);
  }
  asContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}

/** A Storage stand-in backed by a Map. */
export function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}
