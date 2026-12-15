import { describe, expect, it } from 'vitest';
import { PostgresRestoreCommandBuilder } from '../../../src/restore/infrastructure/builders/PostgresRestoreCommandBuilder.js';
import { pgConnection } from '../../support/fixtures.js';

describe('PostgresRestoreCommandBuilder', () => {
  const builder = new PostgresRestoreCommandBuilder();

  it('hands the connection password to pg_restore (PGPASSWORD), not on the command line', () => {
    const spec = builder.buildRestoreCommandSpec(pgConnection({ password: 's3cret-pass' }), 'f');

    expect(spec.env).toEqual({ PGPASSWORD: 's3cret-pass' });
    expect(spec.args.join(' ')).not.toContain('s3cret-pass');
  });

  it('sets no PGPASSWORD when no password is given', () => {
    const spec = builder.buildRestoreCommandSpec(pgConnection({ password: undefined }), 'f');

    expect(spec.env).toEqual({});
  });
});
