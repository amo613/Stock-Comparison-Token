import type { JobDef, LoopDef } from '../types.ts';
import { finnhubJob } from './finnhub.job.ts';
import { pythJob } from './pyth.job.ts';
import { quotesJob } from './quotes.job.ts';
import { schedulerLoop } from './scheduler.loop.ts';
import { sweepJob } from './sweep.job.ts';

export const pricingJobs: JobDef[] = [sweepJob, pythJob, quotesJob, finnhubJob];
export const pricingLoops: LoopDef[] = [schedulerLoop];
