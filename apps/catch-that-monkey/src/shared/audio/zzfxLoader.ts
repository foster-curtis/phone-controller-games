// Lazy ZzFX loader (SPEC §12.9; BUILD_PLAN CTM14): `import('zzfx')` creates its own AudioContext as
// a side effect, so the engine imports it only after unlock, keeps just its pure sample generator
// and closes that stray context.
import type { ZzfxBuilder } from './engine';

export async function loadZzfx(): Promise<ZzfxBuilder> {
  const { ZZFX } = await import('zzfx');
  void ZZFX.audioContext.close().catch(() => {});
  return {
    build: (p) => ZZFX.buildSamples(...(p as number[])),
    sampleRate: ZZFX.sampleRate,
  };
}
