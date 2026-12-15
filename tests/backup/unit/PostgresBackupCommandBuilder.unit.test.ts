import { describe, expect, it } from 'vitest';
import { PostgresBackupCommandBuilder } from '../../../src/backup/infrastructure/builders/PostgresBackupCommandBuilder.js';
import { pgConnection } from '../../support/fixtures.js';

// FR-7: pg_dump -h <host> -p <port> -U <username> -d <database> -Fc, stdout -> backup file
describe('PostgresBackupCommandBuilder', () => {
  const builder = new PostgresBackupCommandBuilder();

  it('builds the pg_dump command in custom format (-Fc)', () => {
    const spec = builder.buildBackupCommandSpec(pgConnection(), '/backups/x.dump');

    expect(spec.bin).toBe('pg_dump');
    expect(spec.args).toEqual([
      '-h',
      'localhost',
      '-p',
      '5432',
      '-U',
      'admin',
      '-d',
      'shop',
      '-Fc',
    ]);
  });

  it('redirects the dump to the backup file on the host', () => {
    const spec = builder.buildBackupCommandSpec(pgConnection(), '/backups/x.dump');

    expect(spec.stdoutFile).toBe('/backups/x.dump');
    expect(spec.stdinFile).toBeUndefined();
  });

  it('uses the connection values, with the port as a string argument', () => {
    const spec = builder.buildBackupCommandSpec(
      pgConnection({ host: 'db.internal', port: 65535, username: 'bob', database: 'orders' }),
      'f',
    );

    expect(spec.args).toEqual([
      '-h',
      'db.internal',
      '-p',
      '65535',
      '-U',
      'bob',
      '-d',
      'orders',
      '-Fc',
    ]);
  });

  it('never puts the password on the command line', () => {
    const spec = builder.buildBackupCommandSpec(pgConnection({ password: 's3cret-pass' }), 'f');

    expect(spec.args.join(' ')).not.toContain('s3cret-pass');
  });

  it('hands the connection password to pg_dump (PGPASSWORD)', () => {
    const spec = builder.buildBackupCommandSpec(pgConnection({ password: 's3cret-pass' }), 'f');

    expect(spec.env).toMatchObject({ PGPASSWORD: 's3cret-pass' });
  });

  it('limits how long pg_dump waits for an unreachable server (PGCONNECT_TIMEOUT)', () => {
    const spec = builder.buildBackupCommandSpec(pgConnection(), 'f');

    expect(spec.env).toMatchObject({ PGCONNECT_TIMEOUT: '10' });
  });
});
