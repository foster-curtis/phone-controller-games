// Keeper controller (SPEC §6.13, §12.6): a floating joystick on the left, a big amber DIVE on the
// right, nothing else (keepers watch the TV). During the head start DIVE is disabled and shows the
// countdown and the stick is inert, so it sends zero (#84). Input is state, not commands: the stick vector and the DIVE bit go out through
// controller-kit's `createInputSender` as `{t:'in', s:[x, y, buttons, seq]}`. One view serves both the
// `keeper` and `headStart` screens, so a held thumb survives the head start ending.
import { createHoldButton, createJoystick } from '@pcg/controller-kit';
import { STICK_SCALE, type PhoneScreen } from '../../shared/messages';
import { BTN_DIVE, createPhoneSender } from '../input';
import { banner, createCountdown, el, playerStyle, type ScreenCtx, type View } from '../ui';

type KeeperScreen = Extract<PhoneScreen, { kind: 'keeper' | 'headStart' }>;

export function createKeeperView(screen: KeeperScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const sender = createPhoneSender(ctx.send);
  const root = el('section', { class: 'screen keeper', 'data-screen': screen.kind });
  const zone = el('div', { class: 'stick-zone', 'data-role': 'stick-zone' });
  const dive = el(
    'button',
    { type: 'button', class: 'dive block button', 'data-action': 'dive', 'aria-label': 'Dive' },
    el('span', { class: 'dive-label' }, 'DIVE'),
  );
  const label = dive.firstElementChild as HTMLElement;
  root.append(zone, dive);

  let name = '';
  let canDive = false;
  let bannerEl: HTMLElement | null = null;
  // The head start (#84): the thumb may move, but the host gets a still stick. The raw vector is
  // kept so a thumb held through "GO!" takes effect when the stick wakes.
  let inert = false;
  let raw = { x: 0, y: 0 };
  const pushStick = () => sender.update(inert ? { x: 0, y: 0 } : raw);

  const setEnabled = (on: boolean) => {
    canDive = on;
    dive.disabled = !on;
    dive.classList.toggle('disabled', !on);
    // A thumb still down when DIVE goes dark must not leave the bit set.
    if (!on) {
      sender.setButton(BTN_DIVE, false);
      sender.touch('dive', false);
    }
  };

  const countdown = createCountdown((s) => {
    label.textContent = s > 0 ? String(s) : 'DIVE';
  });

  function apply(s: KeeperScreen): void {
    root.dataset.screen = s.kind;
    const wasInert = inert;
    inert = s.kind === 'headStart';
    if (inert !== wasInert) pushStick();
    if (s.kind === 'headStart') {
      setEnabled(false);
      // Keepers only: the monkey's head start is the monkey view's.
      countdown.set(s.endsInMs);
    } else {
      countdown.set(0);
      label.textContent = 'DIVE';
      setEnabled(s.canDive);
      if (s.name !== name) {
        name = s.name;
        const next = banner(s.name, s.color);
        if (bannerEl) bannerEl.replaceWith(next);
        else root.prepend(next);
        bannerEl = next;
      }
      playerStyle(root, s.color);
    }
  }

  const stick = createJoystick(zone, {
    max: STICK_SCALE,
    idleOpacity: 0.55,
    easeBackMs: 120,
    onChange: (x, y) => {
      raw = { x, y };
      pushStick();
    },
    onTouch: (down) => sender.touch('stick', down),
  });
  const hold = createHoldButton(dive, (down) => {
    if (down && !canDive) return;
    sender.setButton(BTN_DIVE, down);
    sender.touch('dive', down);
  });

  apply(screen);
  sender.start();

  return {
    el: root,
    update(s) {
      if (s.kind === 'keeper' || s.kind === 'headStart') apply(s);
    },
    destroy() {
      countdown.destroy();
      hold.destroy();
      stick.destroy();
      sender.neutral();
      sender.stop();
      root.remove();
    },
  };
}
