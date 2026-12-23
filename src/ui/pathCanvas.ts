import { corners, type Size } from '../drive/shapes';
import { handlesAt, type PlanEditor } from '../auto/editor';
import type { Timeline } from '../auto/plan';
import type { MapShape } from '../season/biobuzz.map';
import type { RobotPose, Vec2 } from '../season/types';
import { el } from './dom';

const INK = '#17191c';
const PATH = '#d1006f';
const SMALL = { point: 7, handle: 5.5, knob: 5 };
/** Pixels around things that still count as pressing them. */
const NEAR = 11;
/** The heading knob sits this far outside the robot's front, in inches. */
const KNOB = 5;

export interface Overlay {
  /** Where the plan has the robot at the chosen time. */
  planned: RobotPose | null;
  /** Where it really is at that time. */
  actual: RobotPose | null;
  trail: readonly Vec2[];
  ends: readonly { at: RobotPose; good: boolean }[];
}

type Grab = { what: 'point' | 'knob' | 'before' | 'after'; index: number };

/** The field from above, with the path on it. Click to add points and drag to change them. */
export class PathCanvas {
  readonly node = el('canvas', 'path');
  overlay: Overlay = { planned: null, actual: null, trail: [], ends: [] };
  dragging = false;
  private readonly draw2d = this.node.getContext('2d')!;
  private scale = 1;
  private size = 0;
  private grab: Grab | null = null;
  private pressed: { x: number; y: number } | null = null;
  private moved = false;

  constructor(private readonly editor: PlanEditor, private readonly map: readonly MapShape[], private readonly half: number, private readonly robot: () => Size, private readonly timeline: () => Timeline) {
    this.node.tabIndex = 0;
    this.node.setAttribute('role', 'application');
    this.node.ariaLabel = 'Path on the field. Click to add a point after the selected one. Arrow keys move the selected point and Delete removes it.';
    this.node.addEventListener('pointerdown', this.down);
    this.node.addEventListener('pointermove', this.move);
    this.node.addEventListener('pointerup', this.up);
    this.node.addEventListener('pointercancel', this.up);
    this.node.addEventListener('keydown', this.key);
    new ResizeObserver(() => { this.resize(); this.draw(); }).observe(this.node);
  }

  private resize(): void {
    const width = this.node.clientWidth;
    if (!width) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.size = width;
    this.node.width = this.node.height = Math.round(width * ratio);
    this.draw2d.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.scale = width / (2 * (this.half + 2));
  }

  private toPixels([x, y]: Vec2): Vec2 {
    return [this.size / 2 + x * this.scale, this.size / 2 - y * this.scale];
  }
  private toField(event: PointerEvent): Vec2 {
    const box = this.node.getBoundingClientRect();
    return [(event.clientX - box.left - this.size / 2) / this.scale, (this.size / 2 - (event.clientY - box.top)) / this.scale];
  }

  private knobOf(index: number): Vec2 {
    const p = this.editor.plan.points[index]!;
    const a = (p.headingDegrees * Math.PI) / 180;
    const out = this.robot().length / 2 + KNOB;
    return [p.x + out * Math.cos(a), p.y + out * Math.sin(a)];
  }

  private find([x, y]: Vec2): Grab | null {
    const { plan, selected } = this.editor;
    const near = ([px, py]: Vec2) => Math.hypot(px - x, py - y) * this.scale < NEAR;
    const { before, after } = handlesAt(plan, selected);
    if (near(this.knobOf(selected))) return { what: 'knob', index: selected };
    // The points themselves come first, so a handle on top of one cannot hide it.
    const point = [selected, ...plan.points.keys()].find((i) => near([plan.points[i]!.x, plan.points[i]!.y]));
    if (point !== undefined) return { what: 'point', index: point };
    if (after && near(after)) return { what: 'after', index: selected };
    if (before && near(before)) return { what: 'before', index: selected };
    return null;
  }

  private readonly down = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const at = this.toField(event);
    this.pressed = { x: event.clientX, y: event.clientY };
    this.moved = false;
    this.grab = this.find(at);
    this.node.setPointerCapture(event.pointerId);
    if (this.grab?.what === 'point' && this.grab.index !== this.editor.selected) this.editor.select(this.grab.index);
  };

  private readonly move = (event: PointerEvent): void => {
    const at = this.toField(event);
    if (!this.pressed) {
      this.node.style.cursor = this.find(at) ? 'grab' : 'crosshair';
      return;
    }
    if (!this.moved && Math.hypot(event.clientX - this.pressed.x, event.clientY - this.pressed.y) < 3) return;
    this.moved = true;
    if (!this.grab) return;
    this.dragging = true;
    const { what, index } = this.grab;
    const p = this.editor.plan.points[index]!;
    if (what === 'point') this.editor.move(index, at[0], at[1], 'move');
    else if (what === 'knob') {
      const angle = (Math.atan2(at[1] - p.y, at[0] - p.x) * 180) / Math.PI;
      this.editor.turn(index, event.shiftKey ? angle : Math.round(angle / 5) * 5, 'turn');
    } else this.editor.bend(index, what, [at[0] - p.x, at[1] - p.y], what);
  };

  private readonly up = (event: PointerEvent): void => {
    if (!this.pressed) return;
    if (!this.moved && !this.grab && event.type === 'pointerup') {
      const [x, y] = this.toField(event);
      if (Math.max(Math.abs(x), Math.abs(y)) <= this.half) this.editor.add(x, y);
    }
    this.pressed = null;
    this.grab = null;
    this.dragging = false;
    this.editor.endDrag();
    this.draw();
  };

  private readonly key = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { selected } = this.editor;
    const p = this.editor.point;
    const step = event.shiftKey ? 0.1 : 1;
    const moves: Record<string, Vec2> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const by = moves[event.key];
    if (by) this.editor.move(selected, p.x + by[0], p.y + by[1], 'keys');
    else if (event.key === 'Delete' || event.key === 'Backspace') this.editor.remove(selected);
    else return;
    event.preventDefault();
    event.stopPropagation(); // The same keys drive the robot.
  };

  draw(): void {
    const c = this.draw2d;
    if (!this.size) this.resize();
    if (!this.size) return;
    c.clearRect(0, 0, this.size, this.size);
    for (const { points, fill, line, dashed } of this.map) {
      this.trace(points, points.length > 2);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (line) { c.strokeStyle = line; c.lineWidth = 1.25; c.setLineDash(dashed ? [4, 4] : []); c.stroke(); }
    }
    c.setLineDash([]);
    const { plan, selected } = this.editor;
    const size = this.robot();
    plan.points.forEach((p, i) => this.outline(p, size, i === selected ? '#17191c' : '#17191c55', i === selected ? 1.5 : 1));

    for (const step of this.timeline().steps) {
      if (step.kind !== 'drive') continue;
      this.trace(step.drive.x.map((x, i): Vec2 => [x, step.drive.y[i]!]), false);
      c.strokeStyle = PATH;
      c.lineWidth = 2.5;
      c.stroke();
    }
    const { planned, actual, trail, ends } = this.overlay;
    if (trail.length > 1) {
      this.trace(trail, false);
      c.strokeStyle = INK;
      c.lineWidth = 1.25;
      c.stroke();
    }
    for (const { at, good } of ends) {
      const [x, y] = this.toPixels([at.x, at.y]);
      c.beginPath();
      if (good) c.arc(x, y, 3, 0, 2 * Math.PI);
      else { c.moveTo(x - 4, y - 4); c.lineTo(x + 4, y + 4); c.moveTo(x + 4, y - 4); c.lineTo(x - 4, y + 4); }
      c.strokeStyle = good ? '#1b7a3d' : '#b3141d';
      c.lineWidth = good ? 1.5 : 2;
      c.stroke();
    }
    if (planned) this.outline(planned, size, PATH, 1.5, `${PATH}22`);
    if (actual) this.outline(actual, size, INK, 2, '#17191c22');

    const { before, after } = handlesAt(plan, selected);
    const p = plan.points[selected]!;
    for (const h of [before, after]) {
      if (!h) continue;
      this.trace([[p.x, p.y], h], false);
      c.strokeStyle = '#5b6168';
      c.lineWidth = 1;
      c.stroke();
      this.dot(h, SMALL.handle, '#ffffff', '#5b6168');
    }
    const knob = this.knobOf(selected);
    this.trace([[p.x, p.y], knob], false);
    c.strokeStyle = INK;
    c.lineWidth = 1.5;
    c.stroke();
    this.dot(knob, SMALL.knob, INK, INK);
    c.font = '600 11px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    plan.points.forEach((q, i) => {
      this.dot([q.x, q.y], SMALL.point + (i === selected ? 2 : 0), i === selected ? PATH : '#ffffff', PATH);
      const [x, y] = this.toPixels([q.x, q.y]);
      c.fillStyle = i === selected ? '#ffffff' : INK;
      c.fillText(i ? String(i) : 'S', x, y + 0.5);
    });
  }

  private trace(points: readonly Vec2[], closed: boolean): void {
    const c = this.draw2d;
    c.beginPath();
    points.forEach((p, i) => { const [x, y] = this.toPixels(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
    if (closed) c.closePath();
  }

  /** A robot from above, with a line at its front. */
  private outline(pose: RobotPose, size: Size, color: string, width: number, fill = ''): void {
    const c = this.draw2d;
    const shape = corners(pose, size);
    this.trace(shape, true);
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
    this.trace([shape[0]!, shape[3]!], false);
    c.lineWidth = width * 2.5;
    c.stroke();
  }

  private dot(at: Vec2, radius: number, fill: string, line: string): void {
    const c = this.draw2d;
    const [x, y] = this.toPixels(at);
    c.beginPath();
    c.arc(x, y, radius, 0, 2 * Math.PI);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = line;
    c.lineWidth = 1.5;
    c.stroke();
  }
}
