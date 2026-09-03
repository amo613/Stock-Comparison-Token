import type { JobDef } from '../types.ts';
import { faucetJob } from './faucet.job.ts';

export const faucetJobs: JobDef[] = [faucetJob];
