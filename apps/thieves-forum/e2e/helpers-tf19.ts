// TF19 e2e helpers (SPEC §6.20, §12.8): `__pcg.audio()` polls, and a watch on the page's real Web Audio
// graph, so a spec can tell a song that sounds from one that is only marked as playing, and count what a
// restarted song leaves behind.
import type { Page } from '@playwright/test';
import { expect, pcg } from './helpers';

export interface AudioState {
  unlocked: boolean;
  song: string | null;
  intensity: number;
  recent: { id: string; ducked: boolean }[];
}
export const audio = (tv: Page) => pcg<AudioState>(tv, 'audio');
export const songIs = (tv: Page, song: string | null) =>
  expect.poll(async () => (await audio(tv)).song, { timeout: 20_000, intervals: [100] }).toBe(song);

export interface AudioWatch {
  /** Loudest sample the songs made lately (~0.7 s), before the bus volume, ducking and one-shots; -1 before Tone is bound. */
  peak(): number;
  /** Everything connected, directly or not, into the songs' output. */
  nodes(): number;
  /** Oscillators and looped buffers started and never told to stop (not Tone's own feature tests at import). */
  endless(): number;
}
type WatchWindow = { __audioWatch: AudioWatch };

/**
 * Follows every native connect, start and stop. Call before the first gesture on the page: the engine then
 * wires sfx → master, music → duck, … (audio-kit `buildGraph`), and the first thing to join the music
 * bus afterwards is the music host's own output, which every song plays into.
 */
export async function watchAudio(page: Page): Promise<void> {
  await page.evaluate(() => {
    const into = new Map<AudioNode, Set<AudioNode>>();
    const endless = new Set<AudioScheduledSourceNode>();
    const proto = AudioNode.prototype;
    const connect = proto.connect as (...a: unknown[]) => unknown;
    const disconnect = proto.disconnect as (...a: unknown[]) => void;
    let calls = 0;
    let music: AudioNode | null = null;
    let output: AudioNode | null = null;
    let tap: AnalyserNode | null = null;

    const joined = (from: AudioNode, to: unknown): void => {
      if (++calls === 2) music = from;
      if (!(to instanceof AudioNode)) return;
      into.set(to, (into.get(to) ?? new Set()).add(from));
      if (to !== music || output) return;
      output = from;
      tap = new AnalyserNode(from.context, { fftSize: 32768 });
      connect.call(from, tap);
    };
    proto.connect = function (this: AudioNode, ...args: unknown[]) {
      joined(this, args[0]);
      return connect.apply(this, args);
    } as typeof proto.connect;
    proto.disconnect = function (this: AudioNode, ...args: unknown[]) {
      const to = args[0];
      if (to instanceof AudioNode) into.get(to)?.delete(this);
      else if (args.length === 0) for (const from of into.values()) from.delete(this);
      disconnect.apply(this, args);
    } as typeof proto.disconnect;

    for (const p of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const start = p.start as (...a: unknown[]) => void;
      p.start = function (this: AudioScheduledSourceNode, ...args: unknown[]) {
        if (output && (!(this instanceof AudioBufferSourceNode) || this.loop)) endless.add(this);
        start.apply(this, args);
      };
    }
    const stop = AudioScheduledSourceNode.prototype.stop as (...a: unknown[]) => void;
    AudioScheduledSourceNode.prototype.stop = function (...args: unknown[]) {
      endless.delete(this);
      stop.apply(this, args);
    };

    (window as unknown as WatchWindow).__audioWatch = {
      peak() {
        if (!tap) return -1;
        const buf = new Float32Array(tap.fftSize);
        tap.getFloatTimeDomainData(buf);
        return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      },
      nodes() {
        const seen = new Set<AudioNode>();
        const walk = (n: AudioNode): void => {
          for (const from of into.get(n) ?? [])
            if (!seen.has(from)) {
              seen.add(from);
              walk(from);
            }
        };
        if (output) walk(output);
        return seen.size;
      },
      endless: () => endless.size,
    };
  });
}

export const watched = (page: Page, what: keyof AudioWatch) =>
  page.evaluate((w) => (window as unknown as WatchWindow).__audioWatch[w](), what);
