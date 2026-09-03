import type { JobDef, LoopDef } from '../types.ts';
import { earningsLoop } from './earnings.loop.ts';
import { fillsLoop } from './fills.loop.ts';
import { keeperLoop } from './keeper.loop.ts';
import { perpIndexJob } from './perp-index.job.ts';
import { reopenLoop } from './reopen.loop.ts';
import { snapshotLoop } from './snapshot.loop.ts';

export const perpJobs: JobDef[] = [perpIndexJob];
export const perpLoops: LoopDef[] = [keeperLoop, snapshotLoop, earningsLoop, fillsLoop, reopenLoop];
