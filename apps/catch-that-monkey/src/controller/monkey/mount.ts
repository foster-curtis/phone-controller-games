// The monkey screen's live scene, mounted into the controller's monkey slot (SPEC §6.13, §12.5,
// §12.10; BUILD_PLAN CTM10). This file is the monkey's lazy chunk entry: `screens/monkey.ts`
// imports it dynamically when the role reveal says monkey, so three.js, the World, the sim for
// prediction and the viewer load during the escape intro and never reach a keeper phone. It takes
// the round setup from the phone's round store (net.ts, listening since boot), mounts
// `mountMonkeyScene` on it, and remounts when a new round's setup arrives. `?debug=1` shows the C1
// overlay, `?predict=0` turns prediction off, `?dpr=&shadows=&far=&fps=` are the quality knobs.
import { roundsFor, rttOf } from '../net';
import type { MonkeyHandle } from '../screens/monkey';
import { el, type ScreenCtx } from '../ui';
import { readQuality } from './quality';
import { mountMonkeyScene, type MonkeyClient, type MonkeyScene } from './scene';
import { createMonkeySfx } from './sfx';

let current: MonkeyScene | null = null;

/** The mounted scene, for the phone's debug hooks (e2e reads its stats). */
export function currentMonkeyScene(): MonkeyScene | null {
  return current;
}

export function mountScene(host: HTMLElement, ctx: ScreenCtx): MonkeyHandle {
  const q = new URLSearchParams(location.search);
  const quality = readQuality(location.search);
  const rounds = roundsFor(ctx.client);
  const client: MonkeyClient = {
    send: (d) => ctx.client.send(d),
    onMessage: (cb) => ctx.client.onMessage(cb),
    getStats: () => ({ rttMs: rttOf(ctx.client) }),
  };
  // Silent until CTM14 (§6.16: slide, catch and time up cues on the monkey's phone).
  createMonkeySfx();
  const waiting = el('p', { class: 'body muted', 'data-slot': 'monkey-scene' }, 'Loading the zoo…');
  host.append(waiting);
  let scene: MonkeyScene | null = null;
  let roundId = -1;

  function mount(): void {
    const setup = rounds.latest();
    if (!setup || setup.roundId === roundId) return;
    roundId = setup.roundId;
    scene?.destroy();
    waiting.remove();
    scene = mountMonkeyScene(host, {
      client,
      setup,
      predict: q.get('predict') !== '0',
      quality,
      debug: q.get('debug') === '1',
    });
    current = scene;
  }
  const off = rounds.on(mount);
  mount();

  return {
    update() {
      // The scene shows its own head-start clock and "GO!" from the snapshots.
    },
    destroy() {
      off();
      scene?.destroy();
      if (current === scene) current = null;
      scene = null;
      waiting.remove();
    },
  };
}
