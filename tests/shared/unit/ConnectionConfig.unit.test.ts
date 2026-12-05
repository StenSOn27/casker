import { describe, expect, it } from 'vitest';
import { DatabaseConnectionConfig } from '../../../src/shared/domain/value-objects/ConnectionConfig.js';
import { pgConnection } from '../../support/fixtures.js';

describe('DatabaseConnectionConfig.create', () => {
  it('accepts a valid connection and exposes its props', () => {
    const props = pgConnection();

    expect(DatabaseConnectionConfig.create(props).props).toEqual(props);
  });

  describe('port', () => {
    it.each([1, 5432, 65535])('accepts %i', (port) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ port }))).not.toThrow();
    });

    it.each([0, -1, 65536, 100000])('rejects %i', (port) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ port }))).toThrow(
        'Invalid port number',
      );
    });

    // KNOWN DEFECT (audit A-03): port is not validated as an integer. Remove `.fails` once fixed.
    it.fails.each([NaN, 1.5])('rejects the non-valid number %s', (port) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ port }))).toThrow();
    });
  });

  describe('host', () => {
    it.each(['', ' ', '   ', '\t', '\n'])('rejects empty or blank host %j', (host) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ host }))).toThrow(
        'Host cannot be empty',
      );
    });

    it.each(['localhost', '127.0.0.1', 'db.internal'])('accepts %s', (host) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ host }))).not.toThrow();
    });
  });

  describe('database', () => {
    it.each(['', ' ', '   ', '\t'])('rejects empty or blank database name %j', (database) => {
      expect(() => DatabaseConnectionConfig.create(pgConnection({ database }))).toThrow(
        'Database name cannot be empty',
      );
    });

    it('accepts a normal name', () => {
      expect(() =>
        DatabaseConnectionConfig.create(pgConnection({ database: 'shop' })),
      ).not.toThrow();
    });
  });

  it('produces a value object that is equal to one made of the same props', () => {
    const a = DatabaseConnectionConfig.create(pgConnection());
    const b = DatabaseConnectionConfig.create(pgConnection());

    expect(a.equals(b)).toBe(true);
    expect(a.equals(DatabaseConnectionConfig.create(pgConnection({ port: 5433 })))).toBe(false);
  });
});
