import { Command } from '@oclif/core';
import type { Handler } from '../../application/handlers/Handler.js';
import { processContext } from '../../application/context/ProcessContext.js';
import { randomUUID } from 'node:crypto';
import { userInfo } from 'node:os';

function currentUser(): string {
  try {
    return userInfo().username;
  } catch {
    // userInfo() throws when the uid has no passwd entry, e.g. in some containers
    return process.env['USER'] ?? 'unknown';
  }
}

export abstract class HandlerCliCommand<TFlags, TInput, TResult> extends Command {
  protected abstract parseFlags(): Promise<TFlags>;
  protected abstract toInput(flags: TFlags): TInput;
  // May be async so the composition root (and its heavy dependencies) is only
  // imported for the command that actually runs.
  protected abstract createHandler(): Handler<TInput, TResult> | Promise<Handler<TInput, TResult>>;
  protected abstract onSuccess(result: TResult, flags: TFlags): void;

  async run(): Promise<void> {
    await processContext.run({ processId: randomUUID(), user: currentUser() }, async () => {
      const flags = await this.parseFlags();
      const handler = await this.createHandler();
      const result = await handler.handle(this.toInput(flags));
      this.onSuccess(result, flags);
    });
  }
}
