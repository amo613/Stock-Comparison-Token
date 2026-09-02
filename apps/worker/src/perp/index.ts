import type { JobDef } from '../types.ts';
import { perpIndexJob } from './perp-index.job.ts';

export const perpJobs: JobDef[] = [perpIndexJob];
