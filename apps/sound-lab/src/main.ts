// Sound lab (PLATFORM decision #14, Sunny Side SPEC §6.10.8): local only, never deployed. Tunes a
// game's sound bank by ear and saves it back to apps/<game>/src/audio/sounds.ts through the dev
// server's Save endpoint.
import { SAVE_ENDPOINT } from '@pcg/audio-kit';
import type { SaveResponse, Song, SoundBankFile } from '@pcg/audio-kit';
import './styles.css';
import { games, loadBank, loadSongs } from './discovery';
import { sameBank } from './lab/bankOps';
import type { Ctx } from './lab/ctx';
import { add, button, clear, h, select } from './lab/dom';
import { createLabAudio } from './lab/labAudio';
import type { LabAudio } from './lab/labAudio';
import { createMusicTab } from './lab/musicTab';
import { createPreviewsTab } from './lab/previewsTab';
import { BANK_CHANGED_EVENT, READ_ENDPOINT } from './lab/protocol';
import { createSoundsTab } from './lab/soundsTab';

const app = document.querySelector<HTMLElement>('#app')!;
let audio: LabAudio | null = null;
let current: { game: string; reloadFromDisk(quiet?: boolean): Promise<void> } | null = null;

async function start(game: string): Promise<void> {
  clear(app);
  const [loaded, songs] = await Promise.all([loadBank(game), loadSongs(game)]);
  let bank: SoundBankFile = loaded;
  let saved: SoundBankFile = structuredClone(loaded);
  audio ??= createLabAudio(bank);
  audio.setBank(bank);
  const lab = audio;

  const listeners: Array<(structural: boolean) => void> = [];
  const status = h('span', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const dirty = h('span', { class: 'dirty' });
  const err = h('span', { class: 'bad', role: 'alert' });
  lab.onError((m) => (err.textContent = m));
  if (lab.error) err.textContent = lab.error;
  const showDirty = (): void =>
    void (dirty.textContent = sameBank(bank, saved) ? '' : 'unsaved changes');

  const ctx: Ctx = {
    audio: lab,
    game,
    songs: songs as readonly Song[],
    bank: () => bank,
    edit(next, structural = false) {
      bank = next;
      lab.setBank(next);
      showDirty();
      for (const l of listeners) l(structural);
    },
    onChange: (fn) => void listeners.push(fn),
  };

  const sounds = createSoundsTab(ctx);
  const previews = createPreviewsTab(ctx);
  const music = createMusicTab(ctx);
  const panes: Array<[string, HTMLElement]> = [
    ['Sounds', sounds.el],
    ['Previews', previews.el],
    ['Music', music.el],
  ];
  const tabs = h('div', { role: 'tablist', class: 'tabs' });
  const show = (name: string): void => {
    for (const [n, pane] of panes) pane.hidden = n !== name;
    for (const t of Array.from(tabs.children) as HTMLButtonElement[]) {
      t.setAttribute('aria-selected', String(t.textContent === name));
    }
  };
  for (const [n, pane] of panes) {
    pane.setAttribute('role', 'tabpanel');
    add(tabs, [h('button', { type: 'button', role: 'tab', onclick: () => show(n) }, n)]);
  }
  show('Sounds');

  async function save(): Promise<void> {
    status.textContent = 'Saving…';
    try {
      const res = await fetch(SAVE_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ game, bank }),
      });
      const r = (await res.json()) as SaveResponse;
      if (!r.ok) status.textContent = `Error: ${r.error}`;
      else {
        saved = structuredClone(bank);
        showDirty();
        status.textContent = r.changed ? `Saved ${r.path}` : 'Unchanged (file already matches)';
      }
    } catch (e) {
      status.textContent = `Error: ${(e as Error).message} (is this the dev server?)`;
    }
  }

  async function reloadFromDisk(quiet = false): Promise<void> {
    try {
      const res = await fetch(`${READ_ENDPOINT}?game=${encodeURIComponent(game)}`);
      const r = (await res.json()) as { ok: boolean; bank?: SoundBankFile; error?: string };
      if (!r.ok || !r.bank) throw new Error(r.error ?? 'read failed');
      if (sameBank(r.bank, bank)) {
        saved = structuredClone(r.bank);
        showDirty();
        return; // our own Save coming back through hot reload
      }
      saved = structuredClone(r.bank);
      ctx.edit(structuredClone(r.bank), true);
      sounds.refresh();
      previews.refresh();
      showDirty();
      status.textContent = quiet
        ? 'Bank changed on disk: reloaded'
        : 'Reverted to the file on disk';
    } catch (e) {
      status.textContent = `Error: ${(e as Error).message}`;
    }
  }

  const picker = select(games(), game, (g) => void start(g), 'Game');
  const master = lab.engine
    ? h('input', {
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        value: lab.engine.getVolume('master'),
        'aria-label': 'Master volume',
        oninput: () => lab.engine?.setVolume('master', (master as HTMLInputElement).valueAsNumber),
      })
    : null;

  add(app, [
    h(
      'header',
      {},
      h('h1', {}, 'Sound lab'),
      h('label', { class: 'field' }, h('span', {}, 'Game'), picker),
      button('Save', () => void save(), { class: 'primary', title: 'Ctrl/Cmd+S' }),
      button('Revert', () => void reloadFromDisk(), { title: 'Reload the file from disk' }),
      master ? h('label', { class: 'field' }, h('span', {}, 'Master'), master) : null,
      dirty,
      status,
      err,
    ),
    tabs,
    ...panes.map(([, p]) => p),
  ]);
  current = { game, reloadFromDisk };
}

// Unlock the engine on the first gesture.
for (const type of ['pointerdown', 'keydown'] as const) {
  document.addEventListener(type, () => audio?.unlock(), { capture: true });
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    const btn = Array.from(document.querySelectorAll('header button')).find(
      (b) => b.textContent === 'Save',
    );
    (btn as HTMLButtonElement | undefined)?.click();
  }
});
import.meta.hot?.on(BANK_CHANGED_EVENT, (data: { game: string }) => {
  if (current?.game === data.game) void current.reloadFromDisk(true);
});

const first = games()[0];
if (first) void start(first);
else add(app, [h('p', {}, 'No game has src/audio/sounds.ts yet.')]);
