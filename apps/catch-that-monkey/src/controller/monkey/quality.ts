// The monkey phone's quality knobs (SPEC §3, §12.8; BUILD_PLAN CTM2 risks): pixel-ratio cap,
// shadows, draw distance and a frame cap, from `?dpr=&shadows=&far=&fps=` over the BALANCE
// defaults (tested at C1, SPEC §12.1); CTM16 adds tiers and auto step-down.
import { BALANCE } from '../../content/balance';

export interface Quality {
  /** Device pixel ratio cap (1–3). */
  dpr: number;
  /** Real shadows (off: blob shadows). */
  shadows: boolean;
  /** Camera far plane and fog end, meters (20–200). */
  far: number;
  /** Frame cap, fps (0: the display's own rate). */
  fps: number;
}

export const DEFAULT_QUALITY: Quality = {
  dpr: BALANCE.phonePixelRatio,
  shadows: BALANCE.phoneShadows,
  far: BALANCE.phoneDrawDistanceM,
  fps: BALANCE.phoneFpsCap,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function num(q: URLSearchParams, key: string): number | null {
  const raw = q.get(key);
  if (raw === null || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

/** Reads the knobs from a query string; anything missing or unreadable keeps its default. */
export function readQuality(search: string, base: Quality = DEFAULT_QUALITY): Quality {
  const q = new URLSearchParams(search);
  const dpr = num(q, 'dpr');
  const far = num(q, 'far');
  const fps = num(q, 'fps');
  const shadows = q.get('shadows');
  return {
    dpr: dpr === null ? base.dpr : clamp(dpr, 1, 3),
    shadows:
      shadows === '1' || shadows === 'true'
        ? true
        : shadows === '0' || shadows === 'false'
          ? false
          : base.shadows,
    far: far === null ? base.far : clamp(far, 20, 200),
    fps: fps === null ? base.fps : fps <= 0 ? 0 : clamp(Math.round(fps), 10, 120),
  };
}

export function describeQuality(q: Quality, dprInUse: number): string {
  return `dpr ${dprInUse.toFixed(2)} (cap ${q.dpr}) · shadows ${q.shadows ? 'on' : 'blob'} · far ${q.far} m · fps ${q.fps || 'display'}`;
}
