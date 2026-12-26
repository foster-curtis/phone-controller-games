// The winner's celebration on the podium stage (SPEC §6.15): it starts once, bursts every 650 ms however
// often the TV asks for it, and stops when the podium leaves. Phaser and the renderer are stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFETTI, confettiBurst, stepFlake } from '../../render/confetti';
import { createPodiumStage, FIREWORK_SOUND, type PodiumStage } from '../podium';

const stub = vi.hoisted(() => ({
  spawned: [] as string[],
  confettiAt: [] as { x: number; y: number }[],
  canvas: { dataset: {}, style: {}, isConnected: true },
  scene: null as null | { create(): void; update(time: number, delta: number): void },
}));

vi.mock('phaser', () => ({
  AUTO: 0,
  Scale: { NONE: 0 },
  Scene: class {},
  Game: class {
    canvas = stub.canvas;
    constructor(config: { scene: [NonNullable<typeof stub.scene>] }) {
      stub.scene = config.scene[0];
      Object.assign(stub.scene, { game: this });
      stub.scene.create();
    }
    destroy() {}
  },
}));
vi.mock('../../render/atlas', () => ({
  pickAtlasScale: () => 1,
  addPiece() {},
  placePiece() {},
  setPieceAlpha() {},
  destroyPiece() {},
}));
vi.mock('../../render/world', () => ({
  RenderWorld: class {
    fx = {
      spawn: (name: string, at: { x: number; y: number }) => {
        stub.spawned.push(name);
        if (name === 'confetti') stub.confettiAt.push(at);
      },
    };
    // Enough of the rig kit for the winners to stand.
    rig = () => ({
      clip: 'idle',
      setPosition() {},
      play() {},
      setAlpha() {},
      update() {},
      attach: () => null,
      destroy() {},
    });
    rigs = new Set();
    lib = { piece: () => ({}) };
    layers = {};
    update() {}
  },
}));

const FRAME_MS = 50;
/** The TV renders at 10 Hz. */
const RENDER_MS = 100;

let now = 0;
let bursts: number[] = [];
const confetti = () => stub.spawned.filter((s) => s === 'confetti').length;

/** Frames for `ms`, the TV asking for the celebration on every render while `asking`. */
async function run(stage: PodiumStage, ms: number, asking = true): Promise<void> {
  for (const end = now + ms; now < end; now += FRAME_MS) {
    if (asking && now % RENDER_MS === 0) stage.celebrate(true);
    await Promise.resolve();
    stub.scene!.update(now, FRAME_MS);
  }
}

beforeEach(() => {
  now = 0;
  bursts = [];
  stub.spawned = [];
  stub.confettiAt = [];
  stub.canvas.isConnected = true;
  FIREWORK_SOUND.burst = () => bursts.push(now);
});
afterEach(() => {
  FIREWORK_SOUND.burst = null;
});

/** Where the DOM podium stands the winners, frame px (measured from the `?ui=podium` fixtures). */
const WINNER_FOOT_Y = 445;
/** The lowest a winner's name or total strip reaches, below the banner's text (measured likewise). */
const TEXT_BOTTOM_Y = 235;

const winner = (key: string, x: number) => ({
  key,
  place: 1,
  outfit: null,
  foot: { x, y: WINNER_FOOT_Y },
  scale: 1.5,
  crown: true,
});

const make = (reducedMotion = false, winners = [winner('Marcus', 815)]) => {
  const stage = createPodiumStage({} as HTMLElement, { reducedMotion });
  stage.set(winners);
  return stage;
};

describe('podium celebration (SPEC §6.15)', () => {
  it('starts once and bursts every 650 ms while asked on every render', async () => {
    await run(make(), 2000);
    expect(bursts).toEqual([0, 650, 1300, 1950]);
    expect(confetti()).toBe(1);
  });

  it('stops when the podium leaves the TV, and starts again on the next one', async () => {
    const stage = make();
    await run(stage, 700);
    stub.canvas.isConnected = false;
    await run(stage, 3000, false);
    expect(bursts).toEqual([0, 650]);
    stub.canvas.isConnected = true;
    await run(stage, 100);
    expect(bursts).toEqual([0, 650, 3700]);
    expect(confetti()).toBe(2);
  });

  it('keeps every confetti piece below the banner and the winners’ names (TF18-fix-2)', async () => {
    await run(make(false, [winner('Marcus', 735), winner('Livia', 895)]), 100);
    const [at] = stub.confettiAt;
    expect(at!.x).toBe(815);
    /** Half a piece, with room to spare. */
    const half = 30;
    let i = 0;
    const rand = () => ((i += 1) * 0.618034) % 1;
    let highest = Infinity;
    for (const flake of confettiBurst(at!, 500, rand)) {
      while (flake.age < CONFETTI.ms) {
        stepFlake(flake, 1000 / 60);
        highest = Math.min(highest, flake.y - half);
      }
    }
    expect(highest).toBeGreaterThan(TEXT_BOTTOM_Y);
  });

  it('stays still when motion is reduced', async () => {
    await run(make(true), 2000);
    expect(bursts).toEqual([]);
    expect(confetti()).toBe(0);
  });
});
