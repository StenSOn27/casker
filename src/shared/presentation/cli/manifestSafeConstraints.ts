import type { Command } from '@oclif/core';

type Constraints = NonNullable<(typeof Command)['constraints']>;

/**
 * `oclif manifest` copies every static property of a command into
 * oclif.manifest.json, including `constraints`. A constraint object references
 * itself (`are = this`), so JSON.stringify throws on it. A non-enumerable
 * `toJSON` returning undefined drops the array from the manifest, while
 * `Command.parse()` still receives it (it spreads the class) and validates.
 */
export function manifestSafeConstraints(constraints: Constraints): Constraints {
  Object.defineProperty(constraints, 'toJSON', { value: () => undefined, enumerable: false });
  return constraints;
}
