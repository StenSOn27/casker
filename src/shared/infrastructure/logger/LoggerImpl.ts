import { processContext } from '../../application/context/ProcessContext.js';
import type { Logger } from '../../domain/interfaces/Logger.js';

export class LoggerImpl implements Logger {
  log(message: string) {
    const context = processContext.getStore();
    const prefix = context ? `${context.processId} user=${context.user}` : '';
    process.stderr.write(`[${prefix}] ${message}\n`);
  }
}
