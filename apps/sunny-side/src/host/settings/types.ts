// Host settings menu contract (SPEC §6.10.5, decision #35). Frozen at AU0: additive only.
// Extraction-ready (PLATFORM §4, decision #4): this folder imports nothing from the game, takes its
// sections as data, and styles itself only through `--pcg-settings-*` custom properties (set from
// brand.css by the game), so it can move to a shared package once a second game wants it.

export interface SliderItem {
  kind: 'slider';
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  get(): number;
  set(value: number): void;
  /** Shown beside the slider. Default: the value as a percentage of max. */
  format?(value: number): string;
}

export interface ToggleItem {
  kind: 'toggle';
  id: string;
  label: string;
  get(): boolean;
  set(on: boolean): void;
}

export type SettingsItem = SliderItem | ToggleItem;

/** One titled group (e.g. "Sound"); a game can add more later (display, controls…). */
export interface SettingsSection {
  id: string;
  title: string;
  items: readonly SettingsItem[];
}

export interface SettingsMenuOptions {
  /** Default `document.body`. */
  parent?: HTMLElement;
  sections: readonly SettingsSection[];
  /**
   * Keyboard: `openKey` (default `o`) toggles the menu while it is available; inside it, ↑/↓
   * move, ←/→ change a slider by one step or flip a toggle, Enter/Space flip a toggle, Esc or
   * `openKey` close. Gamepad: d-pad / left stick as the arrows, A as Enter, B as Esc.
   */
  openKey?: string;
  /** Called when the menu opens or closes (e.g. so the game ignores its own keys meanwhile). */
  onOpenChange?(open: boolean): void;
}

export interface SettingsMenu {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  /**
   * Whether the settings button shows and `openKey` works (the game's menu phases). Turning it off
   * closes an open menu.
   */
  setAvailable(available: boolean): void;
  /** Re-read every item's value (call when settings change elsewhere, e.g. the `M` mute key). */
  refresh(): void;
  destroy(): void;
}
