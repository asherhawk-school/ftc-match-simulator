import { cycleTime, type Cycle } from './tracker';

export type PracticeKind = 'cycles' | 'accuracy' | 'last60' | 'match';

/** One finished drill or match. */
export interface Session {
  kind: PracticeKind;
  /** Milliseconds since 1970. */
  at: number;
  points: number;
  cycles: Cycle[];
  shots: number;
  hits: number;
  tips: number;
  parked: boolean;
  flowers: number;
}

export const KINDS: Record<PracticeKind, { name: string; about: string; seconds: number }> = {
  cycles: { name: 'Cycle time', about: 'Pick up balls and launch them, over and over, for 90 seconds.', seconds: 90 },
  accuracy: { name: 'Launch accuracy', about: 'Your robot is handed new pollen each time it is empty. Hit the raised cell as often as you can in 60 seconds.', seconds: 60 },
  last60: { name: 'Last 60 seconds', about: 'Flowers are open and all nectar can come in. Tip, fill flowers and park before time runs out.', seconds: 60 },
  match: { name: 'Full matches', about: 'Matches you play in Match mode are added here by themselves.', seconds: 0 },
};

export interface Measure {
  name: string;
  unit: string;
  /** Null when this session has nothing to measure. */
  of(s: Session): number | null;
  /** Whether a smaller number is better. */
  less?: true;
}
const average = (list: readonly number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
export const averageCycle = (s: Pick<Session, 'cycles'>): number | null => average(s.cycles.map(cycleTime));

const CYCLE: Measure = { name: 'Average cycle', unit: 's', of: averageCycle, less: true };
const ACCURACY: Measure = { name: 'Shots that went in', unit: '%', of: (s) => (s.shots ? (100 * s.hits) / s.shots : null) };
const POINTS: Measure = { name: 'Points', unit: '', of: (s) => s.points };
/** What to graph for each kind. The first one matters most. */
export const MEASURES: Record<PracticeKind, readonly Measure[]> = {
  cycles: [CYCLE, ACCURACY], accuracy: [ACCURACY], last60: [POINTS, ACCURACY], match: [POINTS, CYCLE],
};

/** What to work on, most useful first. */
export function advice(s: Session, earlier: readonly Session[], capacity: number): string[] {
  const list: string[] = [];
  const main = MEASURES[s.kind][0]!;
  const now = main.of(s);
  const past = earlier.filter((e) => e.kind === s.kind).map((e) => main.of(e)).filter((v) => v !== null);
  if (now !== null && past.length) {
    const best = main.less ? Math.min(...past) : Math.max(...past);
    const show = (v: number) => `${v.toFixed(main.unit === 's' ? 1 : 0)}${main.unit === '%' ? '%' : main.unit && ` ${main.unit}`}`;
    const better = main.less ? now < best : now > best;
    list.push(better ? `Your best yet. The best before this was ${show(best)}.` : `Your best is still ${show(best)}.`);
  }
  if (!s.shots) list.push('You did not launch anything. Pick up balls with the intake, then line up with your raised cell.');
  else if (s.hits / s.shots < (s.kind === 'accuracy' ? 0.95 : 0.75)) list.push(`${s.shots - s.hits} of ${s.shots} shots missed. Stop moving, and wait until "Next shot" says it is lined up.`);

  const { cycles } = s;
  if (cycles.length) {
    const part = (key: 'collect' | 'aim' | 'launch' | 'back') => average(cycles.map((c) => c[key]))!;
    const parts = [
      { seconds: part('collect'), text: 'picking up balls. Go for groups of balls instead of single ones, and leave the intake on while you drive' },
      { seconds: part('aim'), text: 'driving to your spot and aiming. Pick one spot you can find without thinking, and turn on the way there' },
      { seconds: part('back'), text: 'driving back to more balls. Look for the next ones while you launch' },
    ].sort((a, b) => b.seconds - a.seconds);
    const [slowest] = parts;
    list.push(`You spent the most time ${slowest!.text}. It took ${slowest!.seconds.toFixed(1)} of ${averageCycle(s)!.toFixed(1)} seconds each trip.`);
    const load = average(cycles.map((c) => c.balls))!;
    if (load < capacity * 0.75) list.push(`You launched ${load.toFixed(1)} balls per trip, but your robot holds ${capacity}. Fuller loads save trips.`);
  } else if (s.kind === 'cycles') list.push('You did not finish a whole trip. Launch what you hold, then go straight for the next ball.');
  if (s.kind === 'last60' || s.kind === 'match') {
    if (!s.parked) list.push('You did not park. That is 5 points for touching your loading zone at the end.');
    if (!s.flowers) list.push('No flower was yours. One nectar in a flower takes it, and every ball in it counts for you.');
  }
  if (!list.length) list.push('Nothing stands out. Try to beat this one.');
  return list;
}

const MOST = 400;
interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** Every session so far, saved in the browser. */
export class History {
  readonly sessions: Session[];

  constructor(private readonly key: string, private readonly storage: Store | null) {
    this.sessions = this.read();
  }

  /** Returns false when it could not be saved. */
  add(session: Session): boolean {
    this.sessions.push(session);
    this.sessions.splice(0, this.sessions.length - MOST);
    return this.save();
  }

  clear(): void {
    this.sessions.length = 0;
    this.save();
  }

  of(kind: PracticeKind): Session[] {
    return this.sessions.filter((s) => s.kind === kind);
  }

  private save(): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(this.key, JSON.stringify(this.sessions));
      return true;
    } catch {
      return false;
    }
  }

  private read(): Session[] {
    try {
      const data: unknown = JSON.parse(this.storage?.getItem(this.key) ?? '[]');
      return Array.isArray(data) ? data.filter(isSession) : [];
    } catch {
      return [];
    }
  }
}

function isSession(data: unknown): data is Session {
  if (!data || typeof data !== 'object') return false;
  const s = data as Record<string, unknown>;
  const numbers = ['at', 'points', 'shots', 'hits', 'tips', 'flowers'].every((k) => Number.isFinite(s[k]));
  return numbers && typeof s.kind === 'string' && s.kind in KINDS && typeof s.parked === 'boolean' && Array.isArray(s.cycles)
    && s.cycles.every((c: unknown) => c !== null && typeof c === 'object' && ['collect', 'aim', 'launch', 'back', 'balls'].every((k) => Number.isFinite((c as Record<string, unknown>)[k])));
}
