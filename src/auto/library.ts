import type { Vec2 } from '../season/types';
import type { Action, AutoPlan, PathPoint } from './plan';

const FILE_KIND = 'ftc-simulator-auto';
const MOST_POINTS = 60;

export const newId = (): string => Math.random().toString(36).slice(2, 10);

export function toFile(plan: AutoPlan, season: string): string {
  return `${JSON.stringify({ kind: FILE_KIND, version: 1, season, plan: { name: plan.name, alliance: plan.alliance, points: plan.points } }, null, 2)}\n`;
}

/** A name that works in a file name and in a Java class name. */
export function plainName(name: string): string {
  const words = name.normalize('NFKD').replace(/[^\w\s-]/g, '').split(/[\s_-]+/).filter(Boolean);
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join('') || 'Auto';
}

/** Reads a plan from a file. Files can come from anyone, so nothing in them is trusted. */
export function fromFile(text: string, season: string): { plan: AutoPlan; warning: string | null } | { problem: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { problem: 'That file is not an auto from this simulator.' };
  }
  if (!isRecord(data) || data.kind !== FILE_KIND) return { problem: 'That file is not an auto from this simulator.' };
  if (data.version !== 1) return { problem: 'That file comes from a newer version of the simulator.' };
  const plan = readPlan(data.plan);
  if (!plan) return { problem: 'That file is damaged, so it was not opened.' };
  return { plan: { ...plan, id: newId() }, warning: data.season === season ? null : 'This auto was made for a different season, so its positions may be wrong.' };
}

/** Checks every value, and returns null when something is missing or impossible. */
export function readPlan(data: unknown): AutoPlan | null {
  if (!isRecord(data) || !Array.isArray(data.points) || data.points.length < 1 || data.points.length > MOST_POINTS) return null;
  if (data.alliance !== 'red' && data.alliance !== 'blue') return null;
  const points = data.points.map(readPoint);
  if (points.some((p) => p === null)) return null;
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 40) : 'Auto';
  return { id: typeof data.id === 'string' ? data.id : newId(), name, alliance: data.alliance, points: points as PathPoint[], ...(data.test === true && { test: true }) };
}

function readPoint(p: unknown): PathPoint | null {
  if (!isRecord(p)) return null;
  const x = inRange(p.x, -80, 80);
  const y = inRange(p.y, -80, 80);
  const headingDegrees = inRange(p.headingDegrees, -720, 720);
  const power = inRange(p.power, 10, 100);
  if (x === null || y === null || headingDegrees === null || power === null || !Array.isArray(p.actions)) return null;
  const before = readHandle(p.before);
  const after = readHandle(p.after);
  const actions = p.actions.map(readAction);
  if (before === undefined || after === undefined || actions.length > 20 || actions.some((a) => a === null)) return null;
  return { x, y, headingDegrees, power, before, after, actions: actions as Action[] };
}

function readHandle(v: unknown): Vec2 | null | undefined {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) return undefined;
  const x = inRange(v[0], -300, 300);
  const y = inRange(v[1], -300, 300);
  return x === null || y === null ? undefined : [x, y];
}

function readAction(a: unknown): Action | null {
  if (!isRecord(a)) return null;
  const count = inRange(a.count, 1, 10);
  if (a.kind === 'intake' && typeof a.on === 'boolean') return { kind: 'intake', on: a.on };
  if (a.kind === 'launch' && count !== null) return { kind: 'launch', count: Math.round(count) };
  if (a.kind === 'place' && count !== null && (a.ball === 'pollen' || a.ball === 'nectar')) return { kind: 'place', ball: a.ball, count: Math.round(count) };
  const seconds = inRange(a.seconds, 0, 30);
  return a.kind === 'wait' && seconds !== null ? { kind: 'wait', seconds } : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const inRange = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** The autos saved in this browser. */
export class Library {
  readonly plans: AutoPlan[];

  constructor(private readonly key: string, private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.plans = this.load();
  }

  /** Adds a plan, or replaces the one with the same id. Returns false when the browser would not save it. */
  save(plan: AutoPlan): boolean {
    const i = this.plans.findIndex((p) => p.id === plan.id);
    if (i < 0) this.plans.push(plan);
    else this.plans[i] = plan;
    return this.store();
  }

  remove(id: string): void {
    const i = this.plans.findIndex((p) => p.id === id);
    if (i >= 0) this.plans.splice(i, 1);
    this.store();
  }

  /** The name, with a number after it if another plan already has it. */
  freeName(name: string, except = ''): string {
    const taken = new Set(this.plans.filter((p) => p.id !== except).map((p) => p.name));
    if (!taken.has(name)) return name;
    const base = name.replace(/ \d+$/, '');
    for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
  }

  private store(): boolean {
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.plans));
      return this.storage !== null;
    } catch {
      return false;
    }
  }

  private load(): AutoPlan[] {
    try {
      const data: unknown = JSON.parse(this.storage?.getItem(this.key) ?? '[]');
      return Array.isArray(data) ? data.map(readPlan).filter((p) => p !== null) : [];
    } catch {
      return [];
    }
  }
}
