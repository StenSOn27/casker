import { processContext } from '../../application/context/ProcessContext.js';
import type { Logger } from '../../domain/interfaces/Logger.js';

export class LoggerImpl implements Logger {
  log(message: string) {
    const id = processContext.getStore()?.processId ?? '';
    process.stderr.write(`[${id}] ${message}\n`);
  }
}
