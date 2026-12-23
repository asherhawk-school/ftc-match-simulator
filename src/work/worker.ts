/// <reference lib="webworker" />
import { Simulation } from '../drive/simulation';
import { buildField } from '../field/buildField';
import { loadPhysics } from '../physics/world';
import { profileFrom } from '../robot/profile';
import { currentSeason } from '../season';
import { runJob, type WorkReply, type WorkRequest } from './jobs';

const { season } = currentSeason;

self.addEventListener('message', async ({ data }: MessageEvent<WorkRequest>) => {
  const reply = (message: WorkReply) => self.postMessage(message);
  try {
    await loadPhysics();
    const sim = new Simulation(season, buildField(season), profileFrom(data.values));
    for (const { index, job } of data.jobs) reply({ index, result: runJob(job, sim, season) });
  } catch (error) {
    reply({ error: String(error) });
  }
});
