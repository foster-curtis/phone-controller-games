// Music tab (Sunny Side SPEC §6.10.8): pick a song, play / stop, intensity, lobby / full level,
// solo / mute per layer, stings. A game with no songs just says so.
import type { MusicLevel, Song } from '@pcg/audio-kit';
import type { Ctx } from './ctx';
import { add, button, clear, field, h, select } from './dom';

const toggle = (set: Set<string>, n: string, on: boolean): void =>
  void (on ? set.add(n) : set.delete(n));

export function createMusicTab(ctx: Ctx): { el: HTMLElement; refresh(): void } {
  const el = h('div', { class: 'music-tab' });
  let song: Song | undefined;
  let level: MusicLevel = 'full';
  let intensity = 0;
  const muted = new Set<string>();
  const solo = new Set<string>();
  let poll = 0;

  const apply = (): void => {
    const host = ctx.audio.music;
    if (!host) return;
    for (const n of host.layerNames) {
      try {
        host.setLayerMuted(n, muted.has(n) || (solo.size > 0 && !solo.has(n)));
      } catch {
        /* a stub host throws; the header already says so */
      }
    }
  };

  function render(): void {
    clear(el);
    window.clearInterval(poll);
    if (!ctx.songs.length) {
      add(el, [
        h('p', {}, `${ctx.game} has no songs yet (src/audio/music/index.ts exports none).`),
      ]);
      return;
    }
    song = ctx.songs.find((s) => s.id === song?.id) ?? ctx.songs[0]!;
    const cur = song;
    const slider = h('input', {
      type: 'range',
      min: 0,
      max: cur.intensities - 1,
      step: 1,
      value: Math.min(intensity, cur.intensities - 1),
      'aria-label': 'Intensity',
      oninput: () => {
        intensity = slider.valueAsNumber;
        out.textContent = `intensity ${intensity} of ${cur.intensities - 1}`;
        try {
          ctx.audio.music?.setIntensity(intensity);
        } catch {
          /* see header */
        }
      },
    });
    const out = h(
      'output',
      { 'aria-live': 'polite' },
      `intensity ${slider.value} of ${cur.intensities - 1}`,
    );
    const layers = h('div', { class: 'layers' });
    let shown = '';
    const drawLayers = (): void => {
      const names = ctx.audio.music?.layerNames ?? [];
      if (names.join('|') === shown) return;
      shown = names.join('|');
      clear(layers);
      add(
        layers,
        names.length
          ? names.map((n) =>
              h(
                'div',
                { class: 'layer' },
                h('span', {}, n),
                h(
                  'label',
                  { class: 'check' },
                  h('input', {
                    type: 'checkbox',
                    checked: solo.has(n),
                    onchange: (e: Event) => {
                      toggle(solo, n, (e.target as HTMLInputElement).checked);
                      apply();
                    },
                  }),
                  ' solo',
                ),
                h(
                  'label',
                  { class: 'check' },
                  h('input', {
                    type: 'checkbox',
                    checked: muted.has(n),
                    onchange: (e: Event) => {
                      toggle(muted, n, (e.target as HTMLInputElement).checked);
                      apply();
                    },
                  }),
                  ' mute',
                ),
              ),
            )
          : [h('p', { class: 'muted' }, 'Layers appear once the song plays.')],
      );
    };
    drawLayers();
    poll = window.setInterval(() => (el.isConnected ? drawLayers() : undefined), 400);
    add(el, [
      field(
        'song',
        select(
          ctx.songs.map((s) => s.id),
          cur.id,
          (v) => {
            song = ctx.songs.find((s) => s.id === v);
            solo.clear();
            muted.clear();
            render();
          },
          'Song',
        ),
      ),
      h(
        'p',
        { class: 'muted' },
        `${cur.bpm} bpm, ${cur.intensities} intensity levels, lobby ${cur.lobbyDb} dB`,
      ),
      h(
        'div',
        { class: 'row' },
        button(
          'Play',
          () => {
            ctx.audio.playSong(cur, { intensity, level });
            window.setTimeout(apply, 600);
          },
          { class: 'primary' },
        ),
        button('Stop', () => ctx.audio.stopSong(300)),
      ),
      h('div', { class: 'row' }, field('intensity', slider), out),
      h(
        'fieldset',
        {},
        h('legend', {}, 'Level'),
        ...(['lobby', 'full'] as const).map((l) =>
          h(
            'label',
            { class: 'check' },
            h('input', {
              type: 'radio',
              name: 'level',
              checked: level === l,
              onchange: () => {
                level = l;
                try {
                  ctx.audio.music?.setLevel(l);
                } catch {
                  /* see header */
                }
              },
            }),
            ` ${l}`,
          ),
        ),
      ),
      h('h3', {}, 'Layers'),
      layers,
      h('h3', {}, 'Stings'),
      h(
        'div',
        { class: 'row' },
        ...Object.keys(cur.stings ?? {}).map((id) =>
          button(id, () => {
            try {
              ctx.audio.music?.sting(id);
            } catch {
              /* see header */
            }
          }),
        ),
      ),
    ]);
  }
  render();
  return { el, refresh: render };
}
