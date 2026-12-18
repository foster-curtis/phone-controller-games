// Lobby phone screen (SPEC §6.13, §6.3, §6.14): player-color banner, color picker, keeper look (man,
// woman or random), the large leaf "Let me be the monkey!" toggle with the monkey face, Ready, and
// for the leader How to play and Start. Full screen is the kit's inline button. All state comes from
// the host's `lobby` screen; taps only send intents (host-authoritative, PLATFORM §2). CTM11: the
// "been the monkey this cycle" note on the toggle (§6.3) and Leave game (full removal, §6.14).
import { createFullscreenButton } from '@pcg/controller-kit';
import { KEEPER_LOOKS, type PhoneScreen } from '../../shared/messages';
import { PLAYER_COLOR_IDS } from '../../shared/theme';
import {
  banner,
  button,
  el,
  keeperLook,
  monkeyFace,
  playerStyle,
  type ScreenCtx,
  type View,
} from '../ui';

type LobbyScreen = Extract<PhoneScreen, { kind: 'lobby' }>;

export function createLobbyView(screen: LobbyScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const root = el('section', { class: 'screen lobby', 'data-screen': 'lobby' });
  const fullscreen = createFullscreenButton({ variant: 'inline', landscape: true });

  function render(s: LobbyScreen): void {
    const { lobby } = s;
    const me = lobby.players.find((p) => p.id === lobby.you);
    if (!me) {
      root.replaceChildren(el('p', { class: 'body' }, 'Joining…'));
      return;
    }

    const colors = el('div', { class: 'swatches', role: 'group', 'aria-label': 'Player color' });
    for (const id of PLAYER_COLOR_IDS) {
      const taken = lobby.takenColors.includes(id);
      const sw = el('button', {
        type: 'button',
        class: 'swatch',
        'data-color-option': id,
        'aria-label': id,
        'aria-pressed': String(me.color === id),
      });
      playerStyle(sw, id);
      sw.disabled = taken && me.color !== id;
      sw.addEventListener('click', () => ctx.send({ t: 'color', color: id }));
      colors.append(sw);
    }

    const looks = el('div', { class: 'looks', role: 'group', 'aria-label': 'Keeper look' });
    for (const look of KEEPER_LOOKS) {
      const b = el('button', {
        type: 'button',
        class: 'look-option',
        'data-look-option': look,
        'aria-pressed': String(!lobby.lookRandom && me.look === look),
      });
      b.append(keeperLook(look, me.color));
      b.addEventListener('click', () => ctx.send({ t: 'look', look }));
      looks.append(b);
    }
    const random = el(
      'button',
      {
        type: 'button',
        class: 'look-option look-random label',
        'data-look-option': 'random',
        'aria-pressed': String(lobby.lookRandom),
      },
      'Random',
    );
    random.addEventListener('click', () => ctx.send({ t: 'look', look: 'random' }));
    looks.append(random);

    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'monkey-toggle block-leaf button',
        'data-action': 'monkeyToggle',
        'data-side': 'monkey',
        'aria-pressed': String(me.monkeyToggle),
      },
      monkeyFace('toggle-face'),
      el('span', { class: 'toggle-label' }, 'Let me be the monkey!'),
      el('span', { class: 'toggle-state caption' }, me.monkeyToggle ? 'On' : 'Off'),
    );
    if (me.beenMonkey) {
      // §6.3: the rotation is visible; others get their turn first this cycle.
      toggle.append(
        el('span', { class: 'caption', 'data-role': 'been-monkey' }, 'Been the monkey'),
      );
    }
    toggle.addEventListener('click', () => ctx.send({ t: 'monkeyToggle', on: !me.monkeyToggle }));

    const ready = button(me.ready ? 'Ready!' : 'Ready', 'primary', () =>
      ctx.send({ t: 'ready', ready: !me.ready }),
    );
    ready.dataset.action = 'ready';
    ready.setAttribute('aria-pressed', String(me.ready));

    const actions = el('div', { class: 'lobby-actions' }, ready);
    if (lobby.leader) {
      const how = button('How to play', 'quiet', () => ctx.send({ t: 'howToPlay' }), {
        'data-action': 'howToPlay',
      });
      const start = button(
        lobby.canStart ? 'Start' : `Need ${lobby.minPlayers} players`,
        'primary',
        () => ctx.send({ t: 'start' }),
        { 'data-action': 'start' },
      );
      start.disabled = !lobby.canStart;
      actions.append(how, start);
    }
    actions.append(
      fullscreen.element,
      button('Leave game', 'quiet', () => ctx.send({ t: 'leave' }), { 'data-action': 'leave' }),
    );

    root.replaceChildren(
      banner(me.name, me.color),
      el(
        'div',
        { class: 'lobby-grid' },
        el(
          'div',
          { class: 'lobby-col' },
          el('p', { class: 'label muted' }, 'Your color'),
          colors,
          el('p', { class: 'label muted' }, 'Your keeper'),
          looks,
        ),
        el('div', { class: 'lobby-col' }, toggle, actions),
      ),
    );
  }

  render(screen);
  return {
    el: root,
    update(s) {
      if (s.kind === 'lobby') render(s);
    },
    destroy() {
      fullscreen.destroy();
      root.remove();
    },
  };
}
