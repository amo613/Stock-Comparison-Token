import type { JobDef } from '../types.ts';
import { retentionJob } from './retention.job.ts';
import { rollup1hJob, rollup1mJob } from './rollup.job.ts';

export const maintenanceJobs: JobDef[] = [rollup1mJob, rollup1hJob, retentionJob];
