import type { Vec2 } from '../season/types';
import { handles, type Action, type AutoPlan, type PathPoint } from './plan';

const tenth = (v: number) => Math.round(v * 10) / 10;
const MOST_UNDO = 100;

/** Changes to a plan, with undo. Knows nothing about the screen. */
export class PlanEditor {
  selected = 0;
  private past: string[] = [];
  private future: string[] = [];
  /** Changes in the same drag undo together. */
  private group: string | null = null;

  constructor(public plan: AutoPlan, private readonly changed: () => void, private readonly half: number) {}

  open(plan: AutoPlan): void {
    this.plan = plan;
    this.past = [];
    this.future = [];
    this.group = null;
    this.selected = Math.min(this.selected, plan.points.length - 1);
    this.changed();
  }

  get point(): PathPoint {
    return this.plan.points[this.selected]!;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  select(index: number): void {
    this.selected = Math.max(0, Math.min(this.plan.points.length - 1, index));
    this.group = null;
    this.changed();
  }

  /** `group` names a drag, so all of it is one step to undo. */
  change(edit: (plan: AutoPlan) => void, group: string | null = null): void {
    if (!group || group !== this.group) {
      this.past.push(JSON.stringify([this.plan, this.selected]));
      if (this.past.length > MOST_UNDO) this.past.shift();
    }
    this.group = group;
    this.future = [];
    this.plan = structuredClone(this.plan);
    edit(this.plan);
    this.selected = Math.min(this.selected, this.plan.points.length - 1);
    this.changed();
  }

  endDrag(): void {
    this.group = null;
  }

  undo(): void {
    this.swap(this.past, this.future);
  }
  redo(): void {
    this.swap(this.future, this.past);
  }
  private swap(from: string[], to: string[]): void {
    const state = from.pop();
    if (!state) return;
    to.push(JSON.stringify([this.plan, this.selected]));
    [this.plan, this.selected] = JSON.parse(state) as [AutoPlan, number];
    this.group = null;
    this.changed();
  }

  /** Adds a point after the selected one and selects it. */
  add(x: number, y: number): void {
    this.change((plan) => {
      const from = plan.points[this.selected]!;
      const next = plan.points[this.selected + 1];
      // Splitting a curve would leave its old handles pointing the wrong way.
      from.after = null;
      if (next) next.before = null;
      plan.points.splice(this.selected + 1, 0, { ...this.within(x, y), headingDegrees: from.headingDegrees, before: null, after: null, power: this.selected ? from.power : 80, actions: [] });
      this.selected += 1;
    });
  }

  move(index: number, x: number, y: number, group: string | null = null): void {
    this.change((plan) => Object.assign(plan.points[index]!, this.within(x, y)), group);
  }

  turn(index: number, headingDegrees: number, group: string | null = null): void {
    this.change((plan) => { plan.points[index]!.headingDegrees = tenth(((headingDegrees % 360) + 360) % 360); }, group);
  }

  /** Bends the path with one of a point's two handles. If both were in line, they stay in line. */
  bend(index: number, which: 'before' | 'after', [x, y]: Vec2, group: string | null = null): void {
    this.change((plan) => {
      const p = plan.points[index]!;
      const other = which === 'before' ? 'after' : 'before';
      const paired = isSmooth(p);
      p[which] = [tenth(x), tenth(y)];
      const length = Math.hypot(x, y);
      if (!paired || !p[other] || length < 0.5) return;
      const reach = Math.hypot(...p[other]);
      p[other] = [tenth((-x / length) * reach), tenth((-y / length) * reach)];
    }, group);
  }

  /** Makes the path curve through a point instead of turning sharply at it. */
  smooth(index: number): void {
    this.change((plan) => {
      const p = plan.points[index]!;
      const a = plan.points[index - 1] ?? p;
      const b = plan.points[index + 1] ?? p;
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const along: Vec2 = [(b.x - a.x) / length, (b.y - a.y) / length];
      const reach = (q: PathPoint) => Math.hypot(q.x - p.x, q.y - p.y) / 3;
      if (a !== p) p.before = [tenth(-along[0] * reach(a)), tenth(-along[1] * reach(a))];
      if (b !== p) p.after = [tenth(along[0] * reach(b)), tenth(along[1] * reach(b))];
    });
  }

  straighten(index: number): void {
    this.change((plan) => { Object.assign(plan.points[index]!, { before: null, after: null }); });
  }

  remove(index: number): void {
    if (index === 0 || this.plan.points.length < 2) return; // Every plan needs a start.
    this.change((plan) => {
      plan.points.splice(index, 1);
      if (this.selected >= index) this.selected -= 1;
    });
  }

  setPower(index: number, power: number): void {
    this.change((plan) => { plan.points[index]!.power = Math.max(10, Math.min(100, Math.round(power))); });
  }

  addAction(index: number, action: Action): void {
    this.change((plan) => { plan.points[index]!.actions.push(action); });
  }
  setAction(index: number, at: number, action: Action): void {
    this.change((plan) => { plan.points[index]!.actions[at] = action; });
  }
  removeAction(index: number, at: number): void {
    this.change((plan) => { plan.points[index]!.actions.splice(at, 1); });
  }

  private within(x: number, y: number): { x: number; y: number } {
    const clamp = (v: number) => tenth(Math.max(-this.half, Math.min(this.half, v)));
    return { x: clamp(x), y: clamp(y) };
  }
}

export function isSmooth({ before, after }: PathPoint): boolean {
  if (!before || !after) return false;
  const size = Math.hypot(...before) * Math.hypot(...after);
  return size > 0 && (before[0] * after[0] + before[1] * after[1]) / size < -0.995;
}

/** Where a point's handles are drawn, on the field. Null where the path does not go on. */
export function handlesAt({ points }: AutoPlan, index: number): { before: Vec2 | null; after: Vec2 | null } {
  const p = points[index]!;
  const a = points[index - 1];
  const b = points[index + 1];
  // On a straight line a handle waits a third of the way along, ready to be dragged.
  const third = (q: PathPoint): Vec2 => [p.x + (q.x - p.x) / 3, p.y + (q.y - p.y) / 3];
  return { before: a ? handles(a, p)?.[1] ?? third(a) : null, after: b ? handles(p, b)?.[0] ?? third(b) : null };
}

/** The same auto for the other alliance: the field looks the same after half a turn. */
export function mirrored(plan: AutoPlan): AutoPlan {
  const flip = (v: Vec2 | null): Vec2 | null => v && [0 - v[0], 0 - v[1]];
  return {
    ...structuredClone(plan),
    alliance: plan.alliance === 'red' ? 'blue' : 'red',
    points: plan.points.map((p) => ({ ...structuredClone(p), x: 0 - p.x, y: 0 - p.y, headingDegrees: tenth((p.headingDegrees + 180) % 360), before: flip(p.before), after: flip(p.after) })),
  };
}
