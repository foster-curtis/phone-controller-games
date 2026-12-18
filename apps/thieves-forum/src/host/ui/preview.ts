// `?ui=<screen>` TV UI preview (SPEC §12.7): one `TvView` screen with fixture data, no relay or match.
// Screens: title, lobby, rules, roundStart, play, handsUp, reveal, transition, podium. `&step=N` picks
// the reveal / podium step or the rules card; ← / → step through them (rules: Next / Skip) so the
// couch controls can be tried. Frozen at TF0 (BUILD_PLAN §3): the `mount(root, screen)` signature.
// TF18: `&players=8` and `&tie=1` pick the eight-player and tied fixtures for reveal and podium, and
// `&play=1` plays the sequence on its own as a timeline (a card or place per beat; Enter, Space or Esc
// skips to the end, the leader's Next / Skip), still in order and only cut short under reduced motion.
// With debug on, `window.__pcgPodium()` lists what the podium's character stage drew (e2e).
import { debugEnabled } from '@pcg/game-kit';
import {
  fixtureView,
  isUiScreen,
  UI_SCREENS,
  type FixtureOptions,
  type UiScreen,
} from './fixtures';
import { beatSteps, createTimeline, PODIUM_BEAT_MS, REVEAL_BEAT_MS } from './motion';
import { createTvUi } from './tvUi';

/** The step a screen opens on without `&step=`: a mid-reveal, a finished podium. */
const DEFAULT_STEP: Partial<Record<UiScreen, number>> = { reveal: 2, podium: 3 };

const MAX_STEP: Record<UiScreen, number> = {
  title: 0,
  lobby: 0,
  rules: 6,
  roundStart: 0,
  play: 0,
  handsUp: 0,
  reveal: 8,
  transition: 0,
  podium: 3,
};

export function mount(root: HTMLElement, screen: string): void {
  root.dataset.mode = 'ui';
  root.dataset.ui = screen;
  if (!isUiScreen(screen)) {
    const p = document.createElement('p');
    p.className = 'body';
    p.dataset.role = 'ui-unknown';
    p.textContent = `Unknown ?ui= screen "${screen}". Try: ${UI_SCREENS.join(', ')}.`;
    root.append(p);
    return;
  }
  const param = new URLSearchParams(location.search).get('step');
  const raw = param === null ? Number.NaN : Number(param);
  const start = Number.isFinite(raw) ? raw : (DEFAULT_STEP[screen] ?? 0);
  let step = Math.min(Math.max(Math.trunc(start), 0), MAX_STEP[screen]);

  const q = new URLSearchParams(location.search);
  const opts: FixtureOptions | undefined =
    q.get('players') === '8' || q.get('tie') === '1'
      ? { ...(q.get('players') === '8' ? { players: 8 as const } : {}), tie: q.get('tie') === '1' }
      : undefined;

  const ui = createTvUi(root);
  const draw = (): void => ui.render(fixtureView(screen, step, opts));
  const go = (to: number): void => {
    step = Math.min(Math.max(to, 0), MAX_STEP[screen]);
    draw();
  };
  // `&play=1`: the sequence on a timeline, from step 0, skippable.
  let timeline: ReturnType<typeof createTimeline> | null = null;
  if (q.get('play') === '1' && (screen === 'reveal' || screen === 'podium')) {
    const view = fixtureView(screen, 0, opts);
    const count =
      view.phase === 'reveal' ? view.reveal.entries.length : view.phase === 'podium' ? 3 : 0;
    step = 0;
    timeline = createTimeline(
      beatSteps(count, go, screen === 'reveal' ? REVEAL_BEAT_MS : PODIUM_BEAT_MS),
    );
    let last = performance.now();
    const timer = setInterval(() => {
      const t = performance.now();
      timeline?.tick(t - last);
      last = t;
      if (timeline?.done) clearInterval(timer);
    }, 100);
  }
  const skip = (): void => timeline?.skip();
  ui.onControl((c) => {
    if (screen === 'rules') go(c === 'next' ? step + 1 : c === 'skip' ? 0 : step);
    else if (c === 'playAgain' || c === 'next' || c === 'skip') skip();
  });
  document.addEventListener('keydown', (e) => {
    if (screen === 'rules') return;
    if (e.key === 'Escape') skip();
    else if (e.key === 'ArrowRight') go(step + 1);
    else if (e.key === 'ArrowLeft') go(step - 1);
  });
  draw();
  if (debugEnabled(import.meta.env.DEV)) {
    (window as unknown as { __pcgPodium?: () => unknown }).__pcgPodium = () => ui.podiumProbe();
  }
}
