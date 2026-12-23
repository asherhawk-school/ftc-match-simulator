export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function text<K extends keyof HTMLElementTagNameMap>(tag: K, content: string, className = ''): HTMLElementTagNameMap[K] {
  const node = el(tag, className);
  node.textContent = content;
  return node;
}

export function button(label: string, onClick?: () => void): HTMLButtonElement {
  const b = text('button', label);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** A row of buttons where one is on. */
export function choice<T extends string>(label: string, options: readonly (readonly [T, string])[], pick: (value: T) => void) {
  const node = el('div', 'group');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', label);
  const buttons = new Map<T, HTMLButtonElement>();
  for (const [value, name] of options) {
    const b = button(name, () => pick(value));
    buttons.set(value, b);
    node.append(b);
  }
  const set = (value: T) => { for (const [key, b] of buttons) b.ariaPressed = String(key === value); };
  return { node, set };
}
