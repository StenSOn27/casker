import { describe, expect, it } from 'vitest';
import { BackupResult } from '../../../src/backup/domain/entities/BackupResult.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('BackupResult', () => {
  describe('succeeded', () => {
    it('records a successful attempt with path, size and database name', () => {
      const before = Date.now();
      const result = BackupResult.succeeded('postgresql', '/b/x.dump', 1234, 'shop');

      expect(result.getStatus()).toBe('success');
      expect(result.getDriverType()).toBe('postgresql');
      expect(result.getFilePath()).toBe('/b/x.dump');
      expect(result.getSizeBytes()).toBe(1234);
      expect(result.getName()).toBe('shop');
      expect(result.getErrorMessage()).toBeUndefined();
      expect(result.getCreatedAt().getTime()).toBeGreaterThanOrEqual(before);
      expect(result.getCreatedAt().getTime()).toBeLessThanOrEqual(Date.now());
    });

    it('gets a UUID v4 id', () => {
      expect(BackupResult.succeeded('postgresql', 'f', 1, 'db').getId()).toMatch(UUID_V4);
    });

    it('allows an empty (zero byte) dump', () => {
      expect(BackupResult.succeeded('postgresql', 'f', 0, 'db').getSizeBytes()).toBe(0);
    });
  });

  describe('failed', () => {
    it('records a failed attempt with size 0, the path and the reason', () => {
      const result = BackupResult.failed(
        'postgresql',
        '/b/x.dump',
        'shop',
        'pg_dump exited with code 1',
      );

      expect(result.getStatus()).toBe('failed');
      expect(result.getSizeBytes()).toBe(0);
      expect(result.getFilePath()).toBe('/b/x.dump');
      expect(result.getName()).toBe('shop');
      expect(result.getDriverType()).toBe('postgresql');
      expect(result.getErrorMessage()).toBe('pg_dump exited with code 1');
      expect(result.getId()).toMatch(UUID_V4);
    });
  });

  it('gives every attempt its own id', () => {
    const ids = new Set(
      Array.from({ length: 50 }, () => BackupResult.succeeded('postgresql', 'f', 1, 'db').getId()),
    );
    expect(ids.size).toBe(50);
  });

  describe('reconstitute', () => {
    it('restores a stored entry exactly, including id and creation time', () => {
      const at = new Date('2026-11-24T12:00:00.000Z');
      const result = BackupResult.reconstitute(
        'id-1',
        'postgresql',
        'f',
        7,
        'failed',
        'db',
        at,
        'boom',
      );

      expect(result.getId()).toBe('id-1');
      expect(result.getStatus()).toBe('failed');
      expect(result.getSizeBytes()).toBe(7);
      expect(result.getCreatedAt()).toEqual(at);
      expect(result.getErrorMessage()).toBe('boom');
    });

    it('keeps the error message empty for a stored success', () => {
      const result = BackupResult.reconstitute(
        'id-1',
        'postgresql',
        'f',
        7,
        'success',
        'db',
        new Date(),
      );
      expect(result.getErrorMessage()).toBeUndefined();
    });
  });
});
