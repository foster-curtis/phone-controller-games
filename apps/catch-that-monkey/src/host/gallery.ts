// Offline TV UI gallery (`/?gallery=1`; BUILD_PLAN CTM6, checkpoint C1): cycles every TV view with
// fixtures for 2, 3 and 4 keepers, no relay and no WebGL. Auto-advances every few seconds; the
// arrow keys step, space pauses, and `?gallery=1&view=<n>` pins one entry (e2e and screenshots).
import { h } from './ui/dom';
import { galleryEntries } from './ui/fixtures';
import { createTvUi } from './ui/tvUi';
import { startView3dGallery } from './view3d/gallery3d';

const STEP_MS = 4000;

export interface GalleryHandle {
  show(index: number): void;
  count: number;
  stop(): void;
}

export function startGallery(parent: HTMLElement, search = location.search): GalleryHandle {
  // `view3d=1` (CTM9): the real split-screen renderer instead of the fixtures.
  if (new URLSearchParams(search).get('view3d') === '1') {
    const v3 = startView3dGallery(parent, search);
    return { show: () => undefined, count: 1, stop: v3.stop };
  }
  const entries = galleryEntries();
  const params = new URLSearchParams(search);
  const ui = createTvUi(parent, location.origin);
  const bar = h('p', 'tv-gallery-label caption');
  bar.dataset.role = 'gallery-label';
  parent.append(bar);
  parent.dataset.gallery = 'true';

  let index = 0;
  let paused = false;
  const show = (i: number) => {
    index = ((i % entries.length) + entries.length) % entries.length;
    const e = entries[index]!;
    ui.show(e.view, e.ctx);
    bar.textContent = `${index + 1}/${entries.length}  ${e.label}`;
    // Stand-in for the 3D viewports (CTM9): a plain wash behind each rectangle in the gallery only.
    parent.dataset.view = e.view.kind;
  };

  // `view=` is an index, a view kind (`howToPlay`, `results`) or a label fragment (`time up`); the
  // first match wins (CTM13, so C5 can link `view=howto` and `view=results`).
  const pinned = params.get('view');
  const byName = (name: string): number => {
    const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hit = entries.findIndex((e) => norm(e.view.kind) === n || norm(e.label).includes(n));
    return Math.max(hit, 0);
  };
  show(pinned === null ? 0 : /^\d+$/.test(pinned) ? Number(pinned) : byName(pinned));
  const timer =
    pinned === null
      ? window.setInterval(() => {
          if (!paused) show(index + 1);
        }, STEP_MS)
      : 0;
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'ArrowRight') show(index + 1);
    else if (ev.key === 'ArrowLeft') show(index - 1);
    else if (ev.key === ' ') paused = !paused;
  };
  window.addEventListener('keydown', onKey);
  return {
    show,
    count: entries.length,
    stop() {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    },
  };
}
