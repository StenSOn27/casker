import { afterEach, describe, expect, it, vi } from 'vitest';
import { processContext } from '../../../src/shared/application/context/ProcessContext.js';
import { LoggerImpl } from '../../../src/shared/infrastructure/logger/LoggerImpl.js';

describe('LoggerImpl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function captureStderr() {
    const lines: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    return lines;
  }

  it('prefixes each line with the process id and the user who started the command', () => {
    const lines = captureStderr();

    processContext.run({ processId: 'p-1', user: 'alice' }, () => {
      new LoggerImpl().log('backup started');
    });

    expect(lines).toEqual(['[p-1 user=alice] backup started\n']);
  });
});
