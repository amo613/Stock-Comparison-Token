import type { JobDef } from '../types.ts';
import { discoveryJob } from './discovery.job.ts';

export const discoveryJobs: JobDef[] = [discoveryJob];
