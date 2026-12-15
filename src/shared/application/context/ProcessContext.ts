import { AsyncLocalStorage } from 'node:async_hooks';

export type ProcessContext = { processId: string; user: string };

export const processContext = new AsyncLocalStorage<ProcessContext>();
