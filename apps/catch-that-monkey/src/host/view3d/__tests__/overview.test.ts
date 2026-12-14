// @vitest-environment jsdom
// The TV's overview never shows the monkey or vines (SPEC §6.7; BUILD_PLAN CTM9 acceptance): it is
// constructed with `showMonkey: false` on every TV path, and over a 10 s bot-driven sim the 2D canvas
// context sees no monkey-icon draws and nothing in a vine color.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BALANCE } from '../../../content/balance';
import { createBots } from '../../../shared/sim/bots';
import { generateLayout } from '../../../shared/sim/layout';
import { IDLE, createSim } from '../../../shared/sim/sim';
import { TEST_ZOO } from '../../../shared/sim/zoo';
import { drawMonkeyFace, OverviewMap, type OverviewOptions } from '../../../shared/render/overview';
import { PLAYER_COLORS } from '../../../shared/render/kit';
import { theme } from '../../../shared/theme';
import type * as OverviewModule from '../../../shared/render/overview';

const built: OverviewOptions[] = [];
vi.mock('../../../shared/render/overview', async (orig) => {
  const real = await orig<typeof OverviewModule>();
  class Spy extends real.OverviewMap {
    constructor(...args: ConstructorParameters<typeof real.OverviewMap>) {
      super(...args);
      built.push(args[2]);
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

const MONKEY_COLORS: string[] = [
  theme.monkey.fur.hex,
  theme.monkey.face.hex,
  theme.monkey.mouth.hex,
];
const VINE_COLORS: string[] = [theme.zoo.vine.hex, theme.zoo.vineLight.hex];

describe('TV overview', () => {
  it('is built with showMonkey: false and draws no monkey icon or vine over a 10 s sim', async () => {
    const { createTvOverview } = await import('../overview');
    const layout = generateLayout(TEST_ZOO, 3);
    const sim = createSim(TEST_ZOO, layout, 4);
    sim.openDoor();
    const bots = createBots(sim, { script: 'play', humanMonkey: false, humanKeepers: [] });
    const overview = createTvOverview(TEST_ZOO, layout, 200);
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
    // No monkey-face draw (it uses ellipses) and nothing in a monkey or vine color.
    expect(calls.filter((c) => c.op === 'ellipse')).toHaveLength(0);
    for (const c of calls) {
      expect(MONKEY_COLORS).not.toContain(c.fill);
      expect(MONKEY_COLORS).not.toContain(c.stroke);
      expect(VINE_COLORS).not.toContain(c.fill);
      expect(VINE_COLORS).not.toContain(c.stroke);
    }
  });

  it('the spy would catch a monkey: the phone path draws an ellipse in fur color', () => {
    const layout = generateLayout(TEST_ZOO, 3);
    const phone = new OverviewMap(TEST_ZOO, layout, {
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
});
