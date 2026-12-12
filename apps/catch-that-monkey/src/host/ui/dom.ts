// Tiny DOM helpers for the TV UI (SPEC §6.12, §6.14). Plain DOM, no framework: the TV re-renders at
// view rate, and the HUD updates elements in place.

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Sets text only when it changed, so a per-frame HUD update leaves the DOM alone. */
export function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** Applies a CSS rectangle (px, relative to the TV root) to an absolutely positioned box. */
export function place(el: HTMLElement, rect: { x: number; y: number; w: number; h: number }): void {
  el.style.left = `${rect.x}px`;
  el.style.top = `${rect.y}px`;
  el.style.width = `${rect.w}px`;
  el.style.height = `${rect.h}px`;
}
