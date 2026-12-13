// Host settings menu (SPEC §6.10.5): a settings button plus a keyboard- and gamepad-driven DOM
// panel of sections. AU0 stub (inert); AU7 implements it behind the same signature.
import type { SettingsMenu, SettingsMenuOptions } from './types';

export type * from './types';

export function mountSettingsMenu(_options: SettingsMenuOptions): SettingsMenu {
  let isOpen = false;
  return {
    open: () => {
      isOpen = false;
    },
    close: () => {
      isOpen = false;
    },
    get isOpen() {
      return isOpen;
    },
    setAvailable: () => {},
    refresh: () => {},
    destroy: () => {},
  };
}
