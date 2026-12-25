// The one place Tone.js is reached at runtime (SPEC §6.10.6, PLATFORM decision #14): a dynamic
// import, so the host page splits it into a lazy chunk loaded after the lobby renders. Every other
// file uses `import type` from 'tone' (test/musicImports.test.ts enforces it).
import type { ToneModule } from '../types';

let loading: Promise<ToneModule> | null = null;

/**
 * Importing Tone makes an AudioContext of its own as a side effect. The kit owns the one context, so
 * that spare is closed here, once: later calls must not close a context a music host has bound.
 */
export const loadTone = (): Promise<ToneModule> =>
  (loading ??= import('tone').then(
    (tone) => {
      try {
        tone.getContext().dispose();
      } catch {
        // a spare that won't close is harmless: the host binds Tone to the kit's context anyway
      }
      return tone;
    },
    (e: unknown) => {
      loading = null; // e.g. offline: the next call may retry
      throw e;
    },
  ));
