import type { RobotValues } from '../robot/profile';
import type { Job, JobKind, JobTypes, WorkReply, WorkRequest } from './jobs';

/** Leaves some of the computer for the screen. */
const WORKERS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));

export interface Work<R> {
  /** Results so far, in the order the jobs were given. Missing ones are undefined. */
  readonly results: (R | undefined)[];
  cancel(): void;
}

/** Runs jobs of one kind on background threads. `progress` runs after each result. */
export function startWork<K extends JobKind>(
  kind: K, jobs: readonly JobTypes[K]['job'][], values: Readonly<RobotValues>,
  { progress, finished, failed }: { progress(done: number): void; finished(results: JobTypes[K]['result'][]): void; failed(problem: string): void },
): Work<JobTypes[K]['result']> {
  const results: (JobTypes[K]['result'] | undefined)[] = jobs.map(() => undefined);
  let done = 0;
  let stopped = false;
  const workers = Array.from({ length: Math.min(WORKERS, jobs.length) }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  const cancel = () => {
    stopped = true;
    for (const w of workers) w.terminate();
  };
  const fail = (problem: string) => {
    if (stopped) return;
    cancel();
    failed(problem);
  };
  workers.forEach((worker, n) => {
    worker.addEventListener('message', ({ data }: MessageEvent<WorkReply>) => {
      if (stopped) return;
      if ('error' in data) {
        fail(data.error);
        return;
      }
      results[data.index] = data.result as JobTypes[K]['result'];
      done += 1;
      progress(done);
      if (done < jobs.length) return;
      cancel();
      finished(results as JobTypes[K]['result'][]);
    });
    worker.addEventListener('error', (e) => fail(e.message || 'The background work could not start.'));
    const share = jobs.flatMap((job, index) => (index % workers.length === n ? [{ index, job: { kind, ...job } as unknown as Job }] : []));
    worker.postMessage({ values, jobs: share } satisfies WorkRequest);
  });
  return { results, cancel };
}
