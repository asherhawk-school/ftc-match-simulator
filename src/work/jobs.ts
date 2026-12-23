import { runTrial, type ErrorSizes, type Outcome } from '../auto/trials';
import type { AutoPlan } from '../auto/plan';
import type { Simulation } from '../drive/simulation';
import type { RobotValues } from '../robot/profile';
import type { Season } from '../season/types';

/** Things that take a while and can run many at a time, away from the screen. */
export interface JobTypes {
  auto: { job: { plan: AutoPlan; seed: number; errors: ErrorSizes }; result: Outcome };
}
export type JobKind = keyof JobTypes;
export type Job = { [K in JobKind]: { kind: K } & JobTypes[K]['job'] }[JobKind];

export interface WorkRequest {
  values: Readonly<RobotValues>;
  jobs: readonly { index: number; job: Job }[];
}
export type WorkReply = { index: number; result: JobTypes[JobKind]['result'] } | { error: string };

export function runJob(job: Job, sim: Simulation, season: Season): JobTypes[JobKind]['result'] {
  switch (job.kind) {
    case 'auto': return runTrial(sim, season, job.plan, job.seed, job.errors);
  }
}
