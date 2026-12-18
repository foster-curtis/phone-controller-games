// The monkey screen's live scene, mounted into the controller's monkey slot (SPEC §6.13, §12.5,
// §12.10; BUILD_PLAN CTM10). This file is the monkey's lazy chunk entry: `screens/monkey.ts`
// imports it dynamically when the role reveal says monkey, so three.js, the World, the sim for
// prediction and the viewer load during the escape intro and never reach a keeper phone. It takes
// the round setup from the phone's round store (net.ts, listening since boot), mounts
// `mountMonkeyScene` on it, and remounts when a new round's setup arrives. `?debug=1` shows the C1
// overlay, `?predict=0` turns prediction off, `?dpr=&shadows=&far=&fps=` are the quality knobs.
// Sound (SPEC §6.16; BUILD_PLAN CTM10-fix-1): one quiet monkey `Sfx` per page, made when this chunk
// loads (during the role reveal, so the reveal tap unlocks it); it cues catch and time up from the
// host's screens and the slide whoosh when the predicted monkey starts a slide.
import { roundsFor, rttOf } from '../net';
import type { MonkeyHandle } from '../screens/monkey';
import { el, type ScreenCtx } from '../ui';
import { readQuality } from './quality';
import { mountMonkeyScene, type MonkeyClient, type MonkeyScene } from './scene';
import { bindMonkeySfx, createMonkeySfx } from './sfx';
import type { Sfx } from '../../shared/sfx';

let current: MonkeyScene | null = null;
/** How often the slide cue checks the scene's predicted slide (ms); slides last much longer. */
const SLIDE_POLL_MS = 100;

let sfx: Sfx | null = null;
/** The page's monkey `Sfx`, made once: its unlock listeners catch the role reveal tap (§6.16). */
function monkeySfx(): Sfx {
  return (sfx ??= createMonkeySfx());
}
monkeySfx();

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
  const sound = monkeySfx();
  const offSfx = bindMonkeySfx(sound, client.onMessage);
  // Slide whoosh on each new slide the predicted monkey starts (the scene's stats carry its id).
  let lastSlide: string | null = null;
  const slidePoll = setInterval(() => {
    const slide = scene?.stats().slide ?? null;
    if (slide && slide !== lastSlide) sound.cue('slideWhoosh');
    lastSlide = slide;
  }, SLIDE_POLL_MS);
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
      offSfx();
      clearInterval(slidePoll);
      scene?.destroy();
      if (current === scene) current = null;
      scene = null;
      waiting.remove();
    },
  };
}
