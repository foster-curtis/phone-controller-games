// The one place Tone.js is reached at runtime (SPEC §6.10.6, PLATFORM decision #14): a dynamic
// import, so the host page splits it into a lazy chunk loaded after the lobby renders. Every other
// file uses `import type` from 'tone' (test/musicImports.test.ts enforces it).
import type { ToneModule } from '../types';

export const loadTone = (): Promise<ToneModule> => import('tone');
