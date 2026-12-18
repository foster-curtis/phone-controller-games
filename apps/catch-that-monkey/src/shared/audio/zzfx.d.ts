// Minimal types for the parts of `zzfx` the engine uses (the package ships none).
declare module 'zzfx' {
  export const ZZFX: {
    sampleRate: number;
    audioContext: { close(): Promise<void> };
    buildSamples(...params: number[]): number[];
  };
}
