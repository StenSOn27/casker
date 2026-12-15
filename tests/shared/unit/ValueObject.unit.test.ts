import { describe, expect, it } from 'vitest';
import { ValueObject } from '../../../src/shared/domain/value-objects/ValueObject.js';
import type { ValueObjectProps } from '../../../src/shared/domain/value-objects/ValueObject.js';

class Probe extends ValueObject<ValueObjectProps> {}

describe('ValueObject.equals', () => {
  const probe = new Probe({ host: 'db', port: 5432 });

  it('is true for the same values', () => {
    expect(probe.equals(new Probe({ host: 'db', port: 5432 }))).toBe(true);
  });

  it('is false for undefined', () => {
    expect(probe.equals(undefined)).toBe(false);
  });

  it('is false for null', () => {
    expect(probe.equals(null as unknown as Probe)).toBe(false);
  });

  it('is false for an object without props', () => {
    expect(probe.equals({} as Probe)).toBe(false);
  });

  it('is false when the other has more fields, even if the shared ones match', () => {
    expect(probe.equals(new Probe({ host: 'db', port: 5432, user: 'admin' }))).toBe(false);
  });
});
