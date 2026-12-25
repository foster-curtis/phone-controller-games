// Sounds tab (Sunny Side SPEC §6.10.8): the cue list and the editor for one entry: play buttons,
// every ZzFX parameter, layers and steps, tuning, notes, live lint readout and waveform.
import type { BankEntry, CueTuning, SoundBankFile } from '@pcg/audio-kit';
import { entryKind } from '@pcg/audio-kit';
import {
  DEFAULT_TUNING,
  addSound,
  removeSound,
  setEntry,
  setNote,
  setTuning,
  usedBy,
  withStep,
} from './bankOps';
import type { Ctx } from './ctx';
import { add, button, clear, field, h, numberInput, select } from './dom';
import { NEW_SOUND, PARAMS, paramAt, withParam } from './zzfxParams';

const ids = (b: SoundBankFile, kinds: string[]): string[] =>
  Object.entries(b.sounds)
    .filter(([, e]) => kinds.includes(entryKind(e)))
    .map(([k]) => k);

export function createSoundsTab(ctx: Ctx): { el: HTMLElement; refresh(): void } {
  let selected = Object.keys(ctx.bank().tuning)[0] ?? Object.keys(ctx.bank().sounds)[0] ?? '';
  let filter = '';
  const list = h('nav', { class: 'list', 'aria-label': 'Sounds' });
  const editor = h('section', { class: 'editor', 'aria-label': 'Sound editor' });
  const el = h('div', { class: 'sounds-tab' }, list, editor);
  let readout: (() => void) | null = null;

  const choose = (id: string): void => {
    selected = id;
    renderList();
    renderEditor();
  };

  function renderList(): void {
    clear(list);
    const b = ctx.bank();
    const f = h('input', {
      type: 'search',
      placeholder: 'Filter',
      'aria-label': 'Filter sounds',
      value: filter,
      oninput: () => {
        filter = f.value.toLowerCase();
        renderList();
        f.focus();
      },
    });
    add(list, [f]);
    const group = (title: string, items: string[]): void => {
      const shown = items.filter((i) => i.includes(filter));
      if (!shown.length) return;
      add(list, [
        h('h3', {}, title),
        ...shown.map((id) =>
          h(
            'button',
            {
              type: 'button',
              class: id === selected ? 'item current' : 'item',
              onclick: () => choose(id),
            },
            id,
            h('small', {}, entryKind(b.sounds[id]!)),
          ),
        ),
      ]);
    };
    const all = Object.keys(b.sounds);
    group(
      'Cues',
      all.filter((i) => i in b.tuning),
    );
    group(
      'Parts',
      all.filter((i) => !(i in b.tuning)),
    );
    // New sound
    const newId = h('input', {
      type: 'text',
      placeholder: 'new_sound_id',
      'aria-label': 'New sound id',
    });
    const msg = h('small', { class: 'bad', role: 'alert' });
    add(list, [
      h(
        'form',
        {
          class: 'newsound',
          onsubmit: (e: Event) => {
            e.preventDefault();
            try {
              ctx.edit(addSound(ctx.bank(), newId.value.trim(), [...NEW_SOUND]), true);
              choose(newId.value.trim());
            } catch (err) {
              msg.textContent = (err as Error).message;
            }
          },
        },
        h('h3', {}, 'New sound'),
        newId,
        h('button', { type: 'submit' }, 'Add'),
        msg,
      ),
    ]);
  }

  // ---- parameter editor (21 ZzFX params) ----
  function zzfxEditor(id: string): HTMLElement {
    const rows = PARAMS.map((p, i) => {
      const cur = () => {
        const e = ctx.bank().sounds[id];
        return Array.isArray(e) ? (e as number[]) : [];
      };
      const range = h('input', {
        type: 'range',
        min: p.min,
        max: p.max,
        step: p.step,
        value: paramAt(cur(), i),
        'aria-label': `${id} ${p.name}`,
      });
      const num = numberInput(paramAt(cur(), i), () => {}, {
        'aria-label': `${id} ${p.name} value`,
      });
      const row = h(
        'div',
        { class: i >= cur().length ? 'param isdefault' : 'param' },
        h('span', { class: 'pname' }, p.name),
        range,
        num,
        h('span', { class: 'defmark', title: `ZzFX default ${p.def}` }, `default ${p.def}`),
      );
      const apply = (v: number): void => {
        ctx.edit(setEntry(ctx.bank(), id, withParam(cur(), i, v)));
        row.classList.toggle('isdefault', i >= cur().length);
      };
      range.addEventListener('input', () => {
        num.value = range.value;
        apply(range.valueAsNumber);
      });
      num.addEventListener('input', () => {
        if (Number.isFinite(num.valueAsNumber)) {
          range.value = num.value;
          apply(num.valueAsNumber);
        }
      });
      return row;
    });
    return h('div', { class: 'params' }, ...rows);
  }

  // ---- layers / steps ----
  function stepsEditor(id: string, kind: 'layers' | 'sequence'): HTMLElement {
    const get = () => {
      const e = ctx.bank().sounds[id] as unknown as Record<string, { at: number; sound: string }[]>;
      return (e[kind] ?? []).slice();
    };
    const put = (steps: { at: number; sound: string }[], structural: boolean): void => {
      const e: BankEntry = kind === 'layers' ? { layers: steps } : { sequence: steps };
      ctx.edit(setEntry(ctx.bank(), id, e), structural);
    };
    const options = ids(ctx.bank(), kind === 'layers' ? ['zzfx'] : ['zzfx', 'layered']).filter(
      (x) => x !== id,
    );
    const wrap = h('div', { class: 'steps' });
    get().forEach((s, i) => {
      const part = ctx.bank().sounds[s.sound];
      wrap.appendChild(
        h(
          'div',
          { class: 'step' },
          field(
            kind === 'layers' ? 'at (ms)' : 'at (ms)',
            numberInput(s.at, (v) => put(withStep(get(), i, { at: v ?? 0 }), false), {
              min: 0,
              step: 10,
              'aria-label': `${kind === 'layers' ? 'layer' : 'step'} ${i + 1} at`,
            }),
          ),
          field(
            'sound',
            select(
              options,
              s.sound,
              (v) => put(withStep(get(), i, { sound: v }), true),
              `step ${i + 1} sound`,
            ),
          ),
          button('Play part', () => ctx.audio.play(s.sound)),
          button('Open', () => choose(s.sound)),
          button('Remove', () =>
            put(
              get().filter((_, j) => j !== i),
              true,
            ),
          ),
          kind === 'layers' && Array.isArray(part)
            ? h(
                'details',
                {},
                h('summary', {}, `${s.sound} parameters (shared with every user of ${s.sound})`),
                zzfxEditor(s.sound),
              )
            : null,
        ),
      );
    });
    add(wrap, [
      button(kind === 'layers' ? 'Add layer' : 'Add step', () => {
        const last = get().at(-1);
        put(
          [
            ...get(),
            { at: (last?.at ?? 0) + (kind === 'layers' ? 0 : 100), sound: options[0] ?? '' },
          ],
          true,
        );
      }),
    ]);
    return wrap;
  }

  // ---- tuning ----
  function tuningEditor(id: string): HTMLElement {
    const t = ctx.bank().tuning[id];
    if (!t) {
      return h(
        'div',
        { class: 'tuning' },
        h('p', {}, 'A part: no cue tuning.'),
        button('Make it a cue (add tuning)', () => {
          ctx.edit(setTuning(ctx.bank(), id, { ...DEFAULT_TUNING }), true);
          renderList();
          renderEditor();
        }),
      );
    }
    const put = (patch: Partial<Record<keyof CueTuning, unknown>>): void => {
      const next = { ...ctx.bank().tuning[id]!, ...patch } as Record<string, unknown>;
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      ctx.edit(setTuning(ctx.bank(), id, next as unknown as CueTuning));
    };
    const num = (label: string, key: keyof CueTuning, step: number, optional = false) =>
      field(
        label,
        numberInput(
          t[key] as number | undefined,
          (v) => put({ [key]: optional || v !== undefined ? v : 0 }),
          { step, 'aria-label': `${id} ${label}` },
        ),
      );
    const range = (label: string, which: 'volume' | 'pitch') => {
      const cur = () => ctx.bank().tuning[id]?.scale?.[which];
      const set = (i: 0 | 1, v: number | undefined) => {
        const r = [...(cur() ?? [Number.NaN, Number.NaN])] as number[];
        r[i] = v ?? Number.NaN;
        const scale = { ...ctx.bank().tuning[id]?.scale } as Record<string, unknown>;
        if (r.some(Number.isNaN)) delete scale[which];
        else scale[which] = r;
        put({ scale: Object.keys(scale).length ? scale : undefined });
      };
      return h(
        'fieldset',
        { class: 'range' },
        h('legend', {}, label),
        field(
          'at amount 0',
          numberInput(cur()?.[0], (v) => set(0, v), { step: 0.05, 'aria-label': `${label} at 0` }),
        ),
        field(
          'at amount 1',
          numberInput(cur()?.[1], (v) => set(1, v), { step: 0.05, 'aria-label': `${label} at 1` }),
        ),
      );
    };
    return h(
      'div',
      { class: 'tuning' },
      h(
        'div',
        { class: 'fields' },
        num('volume', 'volume', 0.05),
        num('max', 'max', 1),
        num('windowMs', 'windowMs', 10),
        num('variation', 'variation', 0.1, true),
        num('priority', 'priority', 1, true),
        num('nominalMs', 'nominalMs', 100, true),
        field(
          'bus',
          select(
            ['sfx', 'music'],
            t.bus ?? 'sfx',
            (v) => put({ bus: v === 'sfx' ? undefined : v }),
            `${id} bus`,
          ),
        ),
      ),
      range('scale.volume (replaces volume)', 'volume'),
      range('scale.pitch (rate multiplier)', 'pitch'),
      button('Remove tuning', () => {
        ctx.edit(setTuning(ctx.bank(), id, null), true);
        renderList();
        renderEditor();
      }),
    );
  }

  function renderEditor(): void {
    clear(editor);
    readout = null;
    const b = ctx.bank();
    const entry = b.sounds[selected];
    if (!entry) {
      add(editor, [h('p', {}, 'Pick a sound.')]);
      return;
    }
    const id = selected;
    const kind = entryKind(entry);
    const canvas = h('canvas', {
      width: 360,
      height: 64,
      'aria-label': `${id} waveform`,
      role: 'img',
    });
    const stats = h('div', { class: 'stats', 'aria-live': 'polite' });
    readout = () => {
      const bank = ctx.bank();
      const r = ctx.audio.lint(bank).get(id);
      clear(stats);
      if (!r) {
        add(stats, [h('span', { class: 'muted' }, 'Lint unavailable')]);
      } else {
        add(stats, [
          h('span', {}, `peak ${Number.isNaN(r.peak) ? 'NaN' : r.peak.toFixed(2)}`),
          h('span', {}, `length ${(r.lengthS * 1000).toFixed(0)} ms`),
          ...r.problems.map((p) => h('span', { class: 'bad' }, `problem: ${p}`)),
          ...r.warnings.map((p) => h('span', { class: 'warn' }, `warning: ${p}`)),
          !r.problems.length && !r.warnings.length ? h('span', { class: 'ok' }, 'clean') : null,
        ]);
      }
      const g = canvas.getContext('2d');
      const w = ctx.audio.wave(bank, id);
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#7aa2ff';
      if (w && w.length) {
        const per = w.length / canvas.width;
        for (let x = 0; x < canvas.width; x++) {
          let lo = 0;
          let hi = 0;
          for (
            let i = Math.floor(x * per);
            i < Math.min(w.length, Math.floor((x + 1) * per) + 1);
            i++
          ) {
            lo = Math.min(lo, w[i]!);
            hi = Math.max(hi, w[i]!);
          }
          const mid = canvas.height / 2;
          g.fillRect(x, mid - hi * mid, 1, Math.max(1, (hi - lo) * mid));
        }
      }
    };
    const users = usedBy(b, id);
    add(editor, [
      h('h2', {}, id, h('small', {}, ` ${kind}`)),
      users.length ? h('p', { class: 'muted' }, `Used by ${users.join(', ')}`) : null,
      h(
        'div',
        { class: 'buttons' },
        button('Play', () => ctx.audio.play(id), { class: 'primary' }),
        button('Play ×5', () => ctx.audio.repeat(id, 5)),
        button('Burst ×20', () => ctx.audio.burst(id, 20)),
        button('Stop all', () => ctx.audio.stopAll()),
      ),
      stats,
      canvas,
      kind === 'zzfx' ? zzfxEditor(id) : null,
      kind === 'layered' ? stepsEditor(id, 'layers') : null,
      kind === 'sequence' ? stepsEditor(id, 'sequence') : null,
      kind === 'file' ? h('p', {}, `File: ${(entry as { file: string }).file}`) : null,
      h('h3', {}, 'Tuning'),
      tuningEditor(id),
      h('h3', {}, 'Notes'),
      (() => {
        const ta = h('textarea', {
          rows: 3,
          'aria-label': `${id} notes`,
          value: b.notes?.[id] ?? '',
          oninput: () => ctx.edit(setNote(ctx.bank(), id, ta.value)),
        });
        return ta;
      })(),
      users.length
        ? null
        : button(
            'Delete sound',
            () => {
              if (!confirm(`Delete ${id}?`)) return;
              ctx.edit(removeSound(ctx.bank(), id), true);
              selected = Object.keys(ctx.bank().sounds)[0] ?? '';
              renderList();
              renderEditor();
            },
            { class: 'danger' },
          ),
    ]);
    readout();
  }

  let timer = 0;
  ctx.onChange((structural) => {
    if (!ctx.bank().sounds[selected]) selected = Object.keys(ctx.bank().sounds)[0] ?? '';
    if (structural) {
      renderList();
      renderEditor();
      return;
    }
    clearTimeout(timer);
    timer = window.setTimeout(() => readout?.(), 80);
  });

  const refresh = (): void => {
    renderList();
    renderEditor();
  };
  refresh();
  return { el, refresh };
}
