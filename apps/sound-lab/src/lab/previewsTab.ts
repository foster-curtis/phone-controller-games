// Previews tab (Sunny Side SPEC §6.10.8): scaled play (bump speed, slam charge), the countdown
// with music dipped under it and its click rate, and the scripted 10 s mix.
import type { Song } from '@pcg/audio-kit';
import { setEntry } from './bankOps';
import type { Ctx } from './ctx';
import { add, button, clear, field, h, numberInput, select } from './dom';
import {
  COUNTDOWN,
  SPEED_SLIDER_MAX,
  bumpAmount,
  clickRate,
  mixScript,
  withClickRate,
} from './previews';

const MIX_MS = 10_000;

export function createPreviewsTab(ctx: Ctx): { el: HTMLElement; refresh(): void } {
  const el = h('div', { class: 'previews-tab' });
  let song: Song | undefined = ctx.songs[0];
  let withMusic = true;
  let musicTimer = 0;

  const music = (intensity: number): void => {
    if (song && withMusic) ctx.audio.playSong(song, { intensity, level: 'full' });
  };
  const has = (...cues: string[]): boolean => cues.every((c) => c in ctx.bank().sounds);

  function render(): void {
    clear(el);
    song = ctx.songs.find((s) => s.id === song?.id) ?? ctx.songs[0];
    const bank = ctx.bank();

    // --- scaled play ---
    const speed = h('input', {
      type: 'range',
      min: 0,
      max: SPEED_SLIDER_MAX,
      step: 10,
      value: 600,
      'aria-label': 'Bump speed',
    });
    const speedOut = h('output', { 'aria-live': 'polite' });
    const showSpeed = (): void => {
      const a = bumpAmount(speed.valueAsNumber);
      speedOut.textContent = `${speed.value} px/s → ${a === null ? 'silent (below minimum)' : `amount ${a.toFixed(2)}`}`;
    };
    speed.addEventListener('input', showSpeed);
    showSpeed();
    const playBump = (n: number): void => {
      const a = bumpAmount(speed.valueAsNumber);
      if (a !== null) ctx.audio.repeat('egg_bump', n, 120, { amount: a });
    };
    const charge = h('input', {
      type: 'range',
      min: 0,
      max: 1,
      step: 0.01,
      value: 0.7,
      'aria-label': 'Slam charge',
    });
    const chargeOut = h('output', { 'aria-live': 'polite' });
    const showCharge = (): void => void (chargeOut.textContent = `charge ${charge.value}`);
    charge.addEventListener('input', showCharge);
    showCharge();

    // --- countdown ---
    const songSel = ctx.songs.length
      ? field(
          'music',
          select(
            ctx.songs.map((s) => s.id),
            song?.id ?? '',
            (v) => (song = ctx.songs.find((s) => s.id === v)),
            'Preview song',
          ),
        )
      : h('p', { class: 'muted' }, 'No songs for this game yet: the music parts are skipped.');
    const steps = (
      bank.sounds[COUNTDOWN.cue] as { sequence?: { at: number; sound: string }[] } | undefined
    )?.sequence;
    const rate = numberInput(
      steps ? clickRate(steps) : 4,
      (v) => {
        const cur = ctx.bank().sounds[COUNTDOWN.cue] as
          { sequence?: { at: number; sound: string }[] } | undefined;
        if (v === undefined || !cur?.sequence) return;
        ctx.edit(
          setEntry(ctx.bank(), COUNTDOWN.cue, { sequence: withClickRate(cur.sequence, v) }),
          true,
        );
      },
      { min: 0, max: 20, step: 0.5, 'aria-label': 'Clicks per second' },
    );

    // --- mix ---
    const seed = numberInput(1, () => {}, { min: 1, step: 1, 'aria-label': 'Scrum seed' });
    const list = h('ol', { class: 'script' });
    const playMix = (): void => {
      const events = mixScript(seed.valueAsNumber || 1, MIX_MS);
      ctx.audio.stopAll();
      music(2);
      for (const e of events) ctx.audio.play(e.cue, { amount: e.amount, delayMs: e.at });
      clearTimeout(musicTimer);
      musicTimer = window.setTimeout(() => ctx.audio.stopSong(600), MIX_MS + 800);
      clear(list);
      add(
        list,
        events.map((e) => h('li', {}, `${(e.at / 1000).toFixed(2)} s  ${e.note}`)),
      );
    };

    add(el, [
      h(
        'section',
        {},
        h('h2', {}, 'Scaled play'),
        h(
          'p',
          { class: 'muted' },
          'egg_bump: speed maps to amount like the game (silent below the minimum). slam_release: charge is the amount.',
        ),
        h(
          'div',
          { class: 'row' },
          field('speed', speed),
          speedOut,
          button('Play bump', () => playBump(1), { disabled: !has('egg_bump') }),
          button('Play ×5', () => playBump(5), { disabled: !has('egg_bump') }),
        ),
        h(
          'div',
          { class: 'row' },
          field('charge', charge),
          chargeOut,
          button(
            'Play slam',
            () => ctx.audio.play('slam_release', { amount: charge.valueAsNumber }),
            { disabled: !has('slam_release') },
          ),
          button(
            'Play ×5',
            () => ctx.audio.repeat('slam_release', 5, 120, { amount: charge.valueAsNumber }),
            { disabled: !has('slam_release') },
          ),
        ),
      ),
      h(
        'section',
        {},
        h('h2', {}, 'Countdown'),
        songSel,
        h(
          'label',
          { class: 'check' },
          h('input', {
            type: 'checkbox',
            checked: withMusic,
            onchange: (e: Event) => (withMusic = (e.target as HTMLInputElement).checked),
          }),
          ' music at intensity 0 under it, dipped',
        ),
        field('stove clicks per second', rate),
        h(
          'div',
          { class: 'row' },
          button(
            'Play countdown',
            () => {
              music(0);
              ctx.audio.duck(9, 3400);
              ctx.audio.play(COUNTDOWN.cue);
            },
            { class: 'primary', disabled: !has(COUNTDOWN.cue, COUNTDOWN.click, COUNTDOWN.boom) },
          ),
          button('Stop', () => {
            ctx.audio.stopAll();
            ctx.audio.stopSong(200);
          }),
        ),
      ),
      h(
        'section',
        {},
        h('h2', {}, 'Mix: a 10 s scrum'),
        h(
          'p',
          { class: 'muted' },
          'Bumps at random speeds, a slam, a hot ring-out with its KO chime 500 ms later, a ghost pulse; music at layer 2.',
        ),
        field('seed', seed),
        h(
          'div',
          { class: 'row' },
          button('Play scrum', playMix, { class: 'primary' }),
          button('Stop', () => {
            clearTimeout(musicTimer);
            ctx.audio.stopAll();
            ctx.audio.stopSong(200);
          }),
        ),
        list,
      ),
    ]);
  }
  render();
  return { el, refresh: render };
}
