import { el, text } from './dom';

export interface ChartPoint {
  /** Shown when you point at it, such as a date. */
  label: string;
  value: number;
}

const SIZE = { width: 340, height: 150, left: 34, right: 52, top: 12, bottom: 20 };
const NS = 'http://www.w3.org/2000/svg';

function shape<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string | number>, parent: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, String(v));
  parent.append(node);
  return node;
}

/** One number over time, with the exact values on hover, with the arrow keys, and in a table. */
export function lineChart(title: string, unit: string, points: readonly ChartPoint[]): HTMLElement {
  const figure = el('figure', 'chart');
  const show = (v: number) => `${v.toFixed(unit === 's' ? 1 : 0)}${unit === '%' ? '%' : unit && ` ${unit}`}`;
  figure.append(text('figcaption', title));
  if (points.length < 2) {
    figure.append(text('p', points.length ? `${show(points[0]!.value)} so far. The graph starts with the second one.` : 'Nothing to show yet.', 'hint'));
    return figure;
  }
  const { width, height, left, right, top, bottom } = SIZE;
  const most = unit === '%' ? 100 : niceTop(Math.max(...points.map((p) => p.value)));
  const x = (i: number) => left + (i / (points.length - 1)) * (width - left - right);
  const y = (v: number) => height - bottom - (v / most) * (height - top - bottom);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${title}. First ${show(points[0]!.value)}, latest ${show(points.at(-1)!.value)}. Use the arrow keys for each one.`);
  for (const share of [0, 0.5, 1]) {
    shape('line', { x1: left, x2: width - right, y1: y(most * share), y2: y(most * share), class: 'grid' }, svg);
    shape('text', { x: left - 6, y: y(most * share) + 4, 'text-anchor': 'end' }, svg).textContent = String(most * share);
  }
  shape('text', { x: left, y: height - 4 }, svg).textContent = 'First';
  shape('text', { x: width - right, y: height - 4, 'text-anchor': 'end' }, svg).textContent = 'Latest';
  const cross = shape('line', { y1: top, y2: height - bottom, class: 'cross', visibility: 'hidden' }, svg);
  shape('polyline', { points: points.map((p, i) => `${x(i)},${y(p.value)}`).join(' '), class: 'series' }, svg);
  const last = points.length - 1;
  shape('circle', { cx: x(last), cy: y(points[last]!.value), r: 4, class: 'dot' }, svg);
  shape('text', { x: x(last) + 8, y: y(points[last]!.value) + 4, class: 'value' }, svg).textContent = show(points[last]!.value);
  const mark = shape('circle', { r: 5, class: 'dot', visibility: 'hidden' }, svg);
  const tip = text('p', '', 'tip');
  tip.setAttribute('role', 'status');
  tip.hidden = true;

  let at = last;
  const point = (i: number | null) => {
    const on = i !== null;
    tip.hidden = !on;
    for (const node of [cross, mark]) node.setAttribute('visibility', on ? 'visible' : 'hidden');
    if (!on) return;
    at = Math.max(0, Math.min(last, i));
    const p = points[at]!;
    cross.setAttribute('x1', String(x(at)));
    cross.setAttribute('x2', String(x(at)));
    mark.setAttribute('cx', String(x(at)));
    mark.setAttribute('cy', String(y(p.value)));
    tip.replaceChildren(text('b', show(p.value)), document.createTextNode(` ${p.label}`));
    tip.style.left = `${Math.min(72, (x(at) / width) * 100)}%`;
  };
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width;
    point(Math.round(((px - left) / (width - left - right)) * last));
  });
  svg.addEventListener('pointerleave', () => point(null));
  svg.addEventListener('focus', () => point(at));
  svg.addEventListener('blur', () => point(null));
  svg.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    point(at + by);
    e.preventDefault();
    e.stopPropagation();
  });

  const table = el('table');
  for (const p of [...points].reverse()) {
    const row = el('tr');
    row.append(text('td', p.label), text('td', show(p.value), 'n'));
    table.append(row);
  }
  const details = el('details');
  details.append(text('summary', 'Show as a table'), table);
  const plot = el('div', 'plot');
  plot.append(svg, tip);
  figure.append(plot, details);
  return figure;
}

/** A round number at or a little above this one. */
export function niceTop(value: number): number {
  if (value <= 0) return 10;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 6, 8, 10].map((k) => k * step).find((v) => v >= value)!;
}
