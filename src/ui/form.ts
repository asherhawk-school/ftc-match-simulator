import { el, text } from './dom';

/** A labeled drop-down list. */
export function select<T extends string>(label: string, options: readonly (readonly [T, string])[], value: T, change: (value: T) => void) {
  const node = el('label', 'field');
  const list = el('select');
  for (const [v, name] of options) list.add(new Option(name, v, v === value, v === value));
  list.addEventListener('change', () => change(list.value as T));
  node.append(text('span', label), list);
  const set = (v: T) => { list.value = v; };
  const setOptions = (next: readonly (readonly [T, string])[], v: T) => {
    list.replaceChildren(...next.map(([o, name]) => new Option(name, o, o === v, o === v)));
    list.value = v;
  };
  return { node, list, set, setOptions };
}

/** A labeled number with a unit. Numbers outside the limits are pulled back in. */
export function number(label: string, unit: string, value: number, limits: { min: number; max: number; step: number }, change: (value: number) => void) {
  const node = el('label', 'field');
  const input = el('input');
  input.type = 'number';
  Object.assign(input, { min: String(limits.min), max: String(limits.max), step: String(limits.step), value: String(value) });
  input.addEventListener('change', () => {
    const typed = input.valueAsNumber;
    const next = Number.isFinite(typed) ? Math.max(limits.min, Math.min(limits.max, typed)) : value;
    input.value = String(next);
    change(next);
  });
  const box = el('span', 'with-unit');
  box.append(input, text('small', unit));
  node.append(text('span', label), box);
  const set = (v: number) => { value = v; if (document.activeElement !== input) input.value = String(Math.round(v * 100) / 100); };
  return { node, input, set };
}
