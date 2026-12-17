// @vitest-environment jsdom
// The TV's overview never shows the monkey (SPEC §6.7; BUILD_PLAN CTM9 acceptance): it is
// constructed with `showMonkey: false` on every TV path, and over a 10 s bot-driven sim on the v2
// fixture map the 2D canvas context sees no monkey-icon draws and nothing in a monkey color.
// CTMR4 (overview v2): the map draws its biome tints, ramps, ledges and slides with arrows.
// CTMR4-fix-1: solid blocks in the biome accent and dark edges.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BALANCE } from '../../../content/balance';
import { createBots } from '../../../shared/sim/bots';
import { IDLE, createSim } from '../../../shared/sim/sim';
import { FIXTURE_ZOO } from '../../../shared/sim/zoo';
import { drawMonkeyFace, OverviewMap, type OverviewOptions } from '../../../shared/render/overview';
import { PLAYER_COLORS } from '../../../shared/render/kit';
import { theme } from '../../../shared/theme';
import { OVERVIEW_STYLE } from '../../../shared/render/boundary';
import type * as OverviewModule from '../../../shared/render/overview';

const built: OverviewOptions[] = [];
vi.mock('../../../shared/render/overview', async (orig) => {
  const real = await orig<typeof OverviewModule>();
  class Spy extends real.OverviewMap {
    constructor(...args: ConstructorParameters<typeof real.OverviewMap>) {
      super(...args);
      built.push(args[1]);
    }
  }
  return { ...real, OverviewMap: Spy };
});

interface Call {
  op: string;
  args: unknown[];
  fill: unknown;
  stroke: unknown;
}
let calls: Call[] = [];

/** A recording 2D context: every method logs its name, arguments and the current colors. */
function recorder(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '' };
  return new Proxy(state, {
    get(t, key: string) {
      if (key in t) return t[key];
      return (...args: unknown[]) => {
        calls.push({ op: key, args, fill: t.fillStyle, stroke: t.strokeStyle });
      };
    },
    set(t, key: string, v) {
      t[key] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  built.length = 0;
  calls = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => recorder() as never);
});
afterEach(() => vi.restoreAllMocks());

const ACCENT = {
  jungle: theme.zoo.jungleAccent.hex,
  arctic: theme.zoo.arcticAccent.hex,
  desert: theme.zoo.desertAccent.hex,
  savannah: theme.zoo.savannahAccent.hex,
};

const MONKEY_COLORS: string[] = [
  theme.monkey.fur.hex,
  theme.monkey.face.hex,
  theme.monkey.mouth.hex,
];

describe('TV overview', () => {
  it('is built with showMonkey: false and draws no monkey icon over a 10 s sim', async () => {
    const { createTvOverview } = await import('../overview');
    const sim = createSim(FIXTURE_ZOO, 4);
    sim.startChase();
    const bots = createBots(sim, { script: 'play', humanMonkey: false, humanKeepers: [] });
    const overview = createTvOverview(FIXTURE_ZOO, 200);
    expect(built).toHaveLength(1);
    expect(built[0]!.showMonkey).toBe(false);

    for (let t = 0; t < 10 * BALANCE.tickHz; t++) {
      const inputs = { monkey: IDLE, keepers: sim.state.keepers.map(() => IDLE) };
      bots.fill(inputs);
      sim.step(inputs);
      if (t % 3 === 0)
        overview.draw(sim.state.keepers.map((k, i) => ({ pos: k.pos, color: PLAYER_COLORS[i]! })));
    }
    // Keeper dots really were drawn (the spy sees the draw path).
    expect(calls.filter((c) => c.op === 'arc').length).toBeGreaterThan(100);
    // No monkey-face draw (it uses ellipses) and nothing in a monkey color.
    expect(calls.filter((c) => c.op === 'ellipse')).toHaveLength(0);
    for (const c of calls) {
      expect(MONKEY_COLORS).not.toContain(c.fill);
      expect(MONKEY_COLORS).not.toContain(c.stroke);
    }
  });

  it('the spy would catch a monkey: the phone path draws an ellipse in fur color', () => {
    const phone = new OverviewMap(FIXTURE_ZOO, {
      showMonkey: true,
      height: 100,
      translucent: false,
    });
    calls = [];
    phone.draw([], { x: 10, z: 10 });
    expect(calls.some((c) => c.op === 'ellipse')).toBe(true);
    calls = [];
    drawMonkeyFace(recorder(), 5, 5, 4);
    expect(calls.some((c) => MONKEY_COLORS.includes(c.fill as string))).toBe(true);
  });

  it('is constructed in exactly one place under view3d, always with showMonkey: false', () => {
    const dir = resolve(__dirname, '..');
    const sources = readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => readFileSync(resolve(dir, f), 'utf8'));
    const joined = sources.join('\n');
    expect(joined.match(/new OverviewMap\(/g)).toHaveLength(1);
    expect(joined).not.toMatch(/showMonkey:\s*true/);
    expect(joined).toMatch(/showMonkey:\s*false/);
  });

  it('v2: biome tints, ramps, ledges, and an arrow on every slide (TV and phone)', async () => {
    const { createTvOverview } = await import('../overview');
    for (const make of [
      () => createTvOverview(FIXTURE_ZOO, 200),
      () => new OverviewMap(FIXTURE_ZOO, { showMonkey: true, height: 200, translucent: false }),
    ]) {
      calls = [];
      built.length = 0;
      make();
      const fills = calls.filter((c) => c.op === 'fill').map((c) => c.fill);
      for (const tint of Object.values(OVERVIEW_STYLE.biomeTint)) expect(fills).toContain(tint);
      expect(fills).toContain(OVERVIEW_STYLE.ramp);
      // CTMR4-fix-1: solid blocks in their biome's accent, with a dark edge.
      for (const b of FIXTURE_ZOO.def.blocks.filter((x) => x.kind === 'solid'))
        expect(fills).toContain(ACCENT[b.biome]);
      expect(calls.some((c) => c.op === 'stroke' && c.stroke === theme.color.brandInk.hex)).toBe(
        true,
      );
      const arrows = fills.filter((f) => f === OVERVIEW_STYLE.slideArrow).length;
      expect(arrows).toBeGreaterThanOrEqual(FIXTURE_ZOO.slides.length);
      const strokes = calls.filter((c) => c.op === 'stroke').map((c) => c.stroke);
      expect(strokes).toContain(OVERVIEW_STYLE.ledge);
      expect(strokes).toContain(OVERVIEW_STYLE.slide);
    }
    const map2d = new OverviewMap(FIXTURE_ZOO, {
      showMonkey: false,
      height: 100,
      translucent: true,
    });
    expect(map2d.slideArrows).toBeGreaterThanOrEqual(FIXTURE_ZOO.slides.length);
  });
});
