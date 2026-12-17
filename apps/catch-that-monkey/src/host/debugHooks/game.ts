// Debug hook group "game" (SPEC §12.11; BUILD_PLAN CTM10): the wired room for e2e and dev. `code`,
// `phase`, `room` (players, round, record), `sim` (a copy of the sim state, or null), `forceCatch`,
// `setTimeScale`, `map`, plus `players` and `scene` (the title scene's counters, as the smoke spec
// reads them), `place` (debug placement for a real dive), `stats` (inputs, acks, snapshots) and `tv`
// (the round renderer's counters and whether a full-screen shot is up).
import type { Game } from '../game';
import type { DebugGroup } from './index';

/** What main.ts adds to the debug context for this group. */
export interface GameDebug {
  game: Game;
  code(): string | null;
  /** The title scene's counters, or null while it's off. */
  scene(): { frames: number; calls: number; triangles: number } | null;
  /** The round renderer's counters, or null outside a round. */
  tv(): { frames: number; views: number; covered: boolean; shot: boolean } | null;
}

declare module './index' {
  interface DebugContext {
    game?: GameDebug;
  }
}

export const group: DebugGroup = {
  name: 'game',
  hooks: (ctx) => {
    const g = ctx.game;
    if (!g) return {};
    const { game } = g;
    return {
      code: g.code,
      scene: g.scene,
      tv: g.tv,
      phase: () => game.room.state.phase,
      players: () =>
        game.room.state.players.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          ready: p.ready,
          connected: p.connected,
          bot: !!p.bot,
        })),
      room: () => structuredClone(game.room.state),
      sim: () => {
        const s = game.round()?.sim.state;
        return s ? structuredClone(s) : null;
      },
      map: () => game.round()?.setup.mapId ?? null,
      forceCatch: () => game.forceCatch(),
      setTimeScale: (k: number) => game.setTimeScale(k),
      place: (body: number, x: number, z: number, facing?: number) =>
        game.place(body, x, z, facing),
      stats: () => game.stats(),
    };
  },
};
