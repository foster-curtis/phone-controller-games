// Query params shared by tv.html and phone.html. Quality defaults differ per page (README).

export type Page = 'tv' | 'phone';

export interface Params {
  page: Page;
  keepers: 2 | 3 | 4;
  seed: number;
  hud: boolean;
  bench: boolean;
  /** Trigger a catch a few seconds in. */
  catchDemo: boolean;
  /** Pixel-ratio cap. */
  dpr: number;
  shadows: boolean;
  far: number;
  aa: boolean;
  /** Round length in seconds (`?round=15` to see the time-up dance sooner). */
  roundS: number;
  /** tv.html: arrow keys + Enter drive the monkey. */
  monkeyKeys: boolean;
  /** Follow cameras turn with the character (follow) or stay north-up (fixed). */
  cam: 'follow' | 'fixed';
}

const DEFAULTS: Record<Page, { dpr: number; shadows: boolean; far: number; aa: boolean }> = {
  // Laptop/TV: up to four views; real shadows (one shadow pass per frame), MSAA on.
  tv: { dpr: 1.5, shadows: true, far: 70, aa: true },
  // Phone: 1.5× pixels with MSAA (cheap on tile GPUs), blob shadows, shorter draw distance + fog.
  phone: { dpr: 1.5, shadows: false, far: 45, aa: true },
};

function num(q: URLSearchParams, key: string, fallback: number, min: number, max: number): number {
  const raw = q.get(key);
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function flag(q: URLSearchParams, key: string, fallback: boolean): boolean {
  const raw = q.get(key);
  if (raw === null) return fallback;
  return raw === '' || raw === '1' || raw === 'true' || raw === 'on';
}

export function readParams(page: Page, search: string = location.search): Params {
  const q = new URLSearchParams(search);
  const d = DEFAULTS[page];
  const k = num(q, 'keepers', 4, 2, 4);
  return {
    page,
    keepers: (k === 2 || k === 3 ? k : 4) as 2 | 3 | 4,
    seed: Math.floor(num(q, 'seed', 1, 0, 2 ** 31)),
    hud: flag(q, 'hud', false),
    bench: flag(q, 'bench', false),
    catchDemo: flag(q, 'catch', false),
    dpr: num(q, 'dpr', d.dpr, 0.5, 4),
    shadows: flag(q, 'shadows', d.shadows),
    far: num(q, 'far', d.far, 15, 200),
    aa: flag(q, 'aa', d.aa),
    roundS: num(q, 'round', 90, 5, 600),
    monkeyKeys: q.get('monkey') === 'keys',
    cam: q.get('cam') === 'fixed' ? 'fixed' : 'follow',
  };
}

export function describeSettings(p: Params, dprUsed: number): string {
  return `dpr ${dprUsed.toFixed(2)} (cap ${p.dpr}) · aa ${p.aa ? 'on' : 'off'} · shadows ${p.shadows ? 'on' : 'off'} · far ${p.far} m · cam ${p.cam}`;
}
