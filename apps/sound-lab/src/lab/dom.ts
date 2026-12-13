// Tiny DOM helpers (the lab is plain DOM, no framework).
export type Child = Node | string | number | null | undefined | false;

type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2), v as EventListener);
    } else if (k === 'class') node.className = String(v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') {
      (node as unknown as Record<string, unknown>)[k] = v;
    } else node.setAttribute(k, v === true ? '' : String(v));
  }
  add(node, kids);
  return node;
}

export function add(node: Node, kids: readonly Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    node.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export const clear = (node: Node): void => {
  while (node.firstChild) node.removeChild(node.firstChild);
};

export const button = (label: string, onClick: () => void, props: Props = {}): HTMLButtonElement =>
  h('button', { type: 'button', ...props, onclick: onClick }, label);

export function select(
  options: readonly string[],
  value: string,
  onChange: (v: string) => void,
  label: string,
): HTMLSelectElement {
  const opts = options.includes(value) ? options : [value, ...options];
  const s = h(
    'select',
    { 'aria-label': label, onchange: () => onChange(s.value) },
    ...opts.map((o) => h('option', { value: o, selected: o === value }, o)),
  );
  return s;
}

/** A number input that reports numbers (and undefined when emptied, if `optional`). */
export function numberInput(
  value: number | undefined,
  onChange: (v: number | undefined) => void,
  attrs: Props = {},
): HTMLInputElement {
  const i = h('input', {
    type: 'number',
    step: 'any',
    ...attrs,
    value: value === undefined ? '' : String(value),
    oninput: () => {
      if (i.value === '') onChange(undefined);
      else if (Number.isFinite(i.valueAsNumber)) onChange(i.valueAsNumber);
    },
  });
  return i;
}

/** A labelled field: label text above/beside its control. */
export const field = (label: string, control: Node, cls = ''): HTMLLabelElement =>
  h('label', { class: `field ${cls}` }, h('span', {}, label), control);
