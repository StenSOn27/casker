import { describe, expect, it } from 'vitest';
import { PostgresRestoreCommandBuilder } from '../../../src/restore/infrastructure/builders/PostgresRestoreCommandBuilder.js';
import { pgConnection } from '../../support/fixtures.js';

describe('PostgresRestoreCommandBuilder', () => {
  const builder = new PostgresRestoreCommandBuilder();

  it('hands the connection password to pg_restore (PGPASSWORD), not on the command line', () => {
    const spec = builder.buildRestoreCommandSpec(pgConnection({ password: 's3cret-pass' }), 'f');

    expect(spec.env).toMatchObject({ PGPASSWORD: 's3cret-pass' });
    expect(spec.args.join(' ')).not.toContain('s3cret-pass');
  });

  it('sets no PGPASSWORD when no password is given', () => {
    const spec = builder.buildRestoreCommandSpec(pgConnection({ password: undefined }), 'f');

    expect(spec.env).not.toHaveProperty('PGPASSWORD');
  });

  it('limits how long pg_restore waits for an unreachable server (PGCONNECT_TIMEOUT)', () => {
    const spec = builder.buildRestoreCommandSpec(pgConnection(), 'f');

    expect(spec.env).toMatchObject({ PGCONNECT_TIMEOUT: '10' });
  });
});
