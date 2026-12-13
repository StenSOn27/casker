import { AsyncLocalStorage } from 'node:async_hooks';

type ProccessID = { processId: string };

export const processContext = new AsyncLocalStorage<ProccessID>();
