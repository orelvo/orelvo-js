import { describe, it, expect } from 'vitest';
import { toBoolean } from './boolean';

describe('toBoolean', () => {
  it('should parse string "true" as boolean true', () => {
    expect(toBoolean('true')).toBe(true);
  });

  it('should parse string "false" as boolean false', () => {
    expect(toBoolean('false')).toBe(false);
  });

  it('should pass through boolean true', () => {
    expect(toBoolean(true)).toBe(true);
  });

  it('should pass through boolean false', () => {
    expect(toBoolean(false)).toBe(false);
  });

  it('accepts yes', () => {
    expect(toBoolean('yes')).toBe(true);
  });

  it('accepts the text PostgreSQL accepts, in any case', () => {
    for (const t of ['TRUE', ' t ', 'Yes', 'on', '1', 1]) expect(toBoolean(t)).toBe(true);
    for (const f of ['FALSE', 'f', 'No', 'off', '0', 0]) expect(toBoolean(f)).toBe(false);
  });

  it('throws instead of guessing', () => {
    for (const bad of ['', '否', 'maybe', 2, null, undefined, 'constructor']) {
      expect(() => toBoolean(bad as string)).toThrow(/invalid boolean/);
    }
  });
});
