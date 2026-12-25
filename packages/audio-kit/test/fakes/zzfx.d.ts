// Types for the npm zzfx package (dev dependency, parity test only).
declare module 'zzfx' {
  export const ZZFX: {
    sampleRate: number;
    volume: number;
    buildSamples(...params: number[]): Float32Array;
  };
}
