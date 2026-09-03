import type { LoopDef } from '../types.ts';
import { publisherLoop } from './publisher.loop.ts';

export const oracleLoops: LoopDef[] = [publisherLoop];
