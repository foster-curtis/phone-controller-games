// Keeper controller (SPEC §6.13, §12.6): a floating joystick on the left, a big amber DIVE on the
// right, nothing else (keepers watch the TV). During the head start DIVE is disabled and shows the
// countdown. Input is state, not commands: the stick vector and the DIVE bit go out through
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
    onChange: (x, y) => sender.update({ x, y }),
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
