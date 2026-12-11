// Host debug and test hooks (SPEC §12.11): `window.__pcg`, on in dev or with `?debug=1`, plus the
// debug-only URL params. The hooks come in groups, one file per group in this folder, found with
// `import.meta.glob`, so parallel milestones add groups without touching a shared file (append-only,
// BUILD_PLAN §2). A group that needs host state adds optional fields to `DebugContext` by module
// augmentation in its own file (`declare module './index' { interface DebugContext { … } }`).

/** Debug-only URL params (§12.11). Outside debug they are all ignored: never in a normal room (§6.1). */
export interface DebugParams {
  /** Dev build or `?debug=1`. */
  debug: boolean;
  /** `?timeScale=`: sim and timer speed factor (0.1–20, default 1). */
  timeScale: number;
  /** `?seed=`: the round seed (monkey pick, layout), integer, or null for a random one. */
  seed: number | null;
  /** `?map=`: a registry map id instead of the player count's pick, or null. */
  map: string | null;
  /** `?bots=`: bot players to add to the room (0–4); bots exist only in debug (BUILD_PLAN §8). */
  bots: number;
}

export const NO_DEBUG: DebugParams = { debug: false, timeScale: 1, seed: null, map: null, bots: 0 };

/** Parses the debug params from a query string; every param is ignored unless `enabled`. */
export function readDebugParams(search: string, enabled: boolean): DebugParams {
  if (!enabled) return NO_DEBUG;
  const q = new URLSearchParams(search);
  const num = (k: string): number | null => {
    const raw = q.get(k);
    if (raw === null || raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const ts = num('timeScale');
  const seed = num('seed');
  const bots = num('bots');
  const map = q.get('map');
  return {
    debug: true,
    timeScale: ts === null || ts <= 0 ? 1 : Math.min(20, Math.max(0.1, ts)),
    seed: seed === null ? null : Math.trunc(seed),
    map: map === null || map === '' ? null : map,
    bots: bots === null ? 0 : Math.min(4, Math.max(0, Math.trunc(bots))),
  };
}

/** What the host wiring hands every group. Groups augment it (see the header). */
export interface DebugContext {
  params: DebugParams;
}

/** One group of hooks: a name and the functions it puts on `window.__pcg`. */
export interface DebugGroup {
  name: string;
  hooks(ctx: DebugContext): Record<string, unknown>;
}

/** Every group module in this folder (each exports `group`). */
export function loadDebugGroups(): DebugGroup[] {
  const mods = import.meta.glob<{ group?: DebugGroup }>(['./*.ts', '!./index.ts'], {
    eager: true,
  });
  return collectDebugGroups(mods);
}

/** The groups out of a glob result, sorted by file path so the order is stable. */
export function collectDebugGroups(mods: Record<string, { group?: DebugGroup }>): DebugGroup[] {
  return Object.keys(mods)
    .sort()
    .map((path) => mods[path]?.group)
    .filter((g): g is DebugGroup => g !== undefined);
}

/** Merges the groups' hooks into one `window.__pcg` object; a hook name used twice throws. */
export function buildDebugApi(
  ctx: DebugContext,
  groups: readonly DebugGroup[] = loadDebugGroups(),
): Record<string, unknown> {
  const api: Record<string, unknown> = {};
  const owner: Record<string, string> = {};
  for (const g of groups) {
    for (const [name, fn] of Object.entries(g.hooks(ctx))) {
      if (name in api) throw new Error(`debug hook "${name}" in ${g.name} and ${owner[name]}`);
      api[name] = fn;
      owner[name] = g.name;
    }
  }
  return api;
}
