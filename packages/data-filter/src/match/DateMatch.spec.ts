import { describe, it, expect } from 'vitest';
import { DateMatch } from './DateMatch';

describe('DateMatch', () => {
  const data = {
    createdAt: new Date('2024-06-15'),
    updatedAt: new Date('2024-01-01'),
  };

  describe('eq', () => {
    it('should match equal date', () => {
      const q = new DateMatch('createdAt', 'eq', new Date('2024-06-15'), data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match different date', () => {
      const q = new DateMatch('createdAt', 'eq', new Date('2024-01-01'), data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('neq', () => {
    it('should match when dates are different', () => {
      const q = new DateMatch('createdAt', 'neq', new Date('2024-01-01'), data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('gt', () => {
    it('should match when target > value', () => {
      const q = new DateMatch('createdAt', 'gt', new Date('2024-01-01'), data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match when target < value', () => {
      const q = new DateMatch('createdAt', 'gt', new Date('2025-01-01'), data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('gte', () => {
    it('should match when target >= value', () => {
      const q = new DateMatch('createdAt', 'gte', new Date('2024-06-15'), data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('lt', () => {
    it('should match when target < value', () => {
      const q = new DateMatch('createdAt', 'lt', new Date('2025-01-01'), data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('lte', () => {
    it('should match when target <= value', () => {
      const q = new DateMatch('createdAt', 'lte', new Date('2024-06-15'), data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('range', () => {
    it('should match when target is within range', () => {
      const q = new DateMatch('createdAt', 'range', [new Date('2024-01-01'), new Date('2024-12-31')], data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match when target is outside range', () => {
      const q = new DateMatch('createdAt', 'range', [new Date('2025-01-01'), new Date('2025-12-31')], data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('isnull', () => {
    it('should match null field', () => {
      const q = new DateMatch('missingField', 'isnull', null, data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match existing field', () => {
      const q = new DateMatch('createdAt', 'isnull', null, data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('isnotnull', () => {
    it('should match existing field', () => {
      const q = new DateMatch('createdAt', 'isnotnull', null, data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('terms', () => {
    it('should match when target is in terms list', () => {
      const q = new DateMatch('createdAt', 'terms', [new Date('2024-06-15'), new Date('2024-07-01')], data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match when target is not in terms list', () => {
      const q = new DateMatch('createdAt', 'terms', [new Date('2025-01-01'), new Date('2025-07-01')], data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('string date input', () => {
    it('should match with date string', () => {
      const q = new DateMatch('createdAt', 'eq', '2024-06-15', data);
      expect(q.isMatch).toBe(true);
    });
  });

  describe('a condition value that is not a date is refused', () => {
    it.each([
      'garbage', '', '7', '0', '2026', '2026-01-15 00:00:00', 'Jan 15 2026', '2026/01/15', '2026-01-15\n',
      '2026-01-15T08:00:00', 7, true, new Date('nope'),
    ])('throws for %j', (value) => {
      expect(() => new DateMatch('createdAt', 'eq', value as never, data)).toThrow(/needs a date/);
      expect(() => new DateMatch('createdAt', 'terms', ['2024-06-15', value] as never, data)).toThrow(/needs a date/);
      expect(() => new DateMatch('createdAt', 'neq', value as never, {})).toThrow(/needs a date/);
    });
    it('isnull / isnotnull take no value', () => {
      expect(new DateMatch('createdAt', 'isnull', undefined as never, {}).isMatch).toBe(true);
    });
  });

  describe('a stored value is a date only as a string in the shared shape', () => {
    const stored = (d: unknown, operator = 'gte', value: unknown = '1970-01-01') =>
      new DateMatch('d', operator as never, value as never, { d } as never).isMatch;
    it.each([
      '7', '0', '2026', '2026-01-15 00:00:00', 'Jan 15 2026', '2026/01/15', '2026-01-15\n', '2026-01-15T08:00:00',
      7, 0, true, false, '', {}, ['2026-01-15'],
    ])('%j is not a date: no positive condition matches it, neq does', (d) => {
      expect(stored(d)).toBe(false);
      expect(stored(d, 'lte', '9999-12-31')).toBe(false);
      expect(stored(d, 'neq', '2026-01-15')).toBe(true);
    });
    it('a plain date is midnight UTC, whatever the process time zone', () => {
      expect(stored('2026-01-15', 'eq', '2026-01-15T00:00:00Z')).toBe(true);
      expect(stored('2026-01-15', 'eq', '2026-01-15T08:00:00+08:00')).toBe(true);
      expect(stored('2026-01-15T00:00:00.000Z', 'eq', '2026-01-15')).toBe(true);
    });
    it('an offset is read as written', () => {
      expect(stored('2026-01-15T08:00:00+08:00', 'eq', new Date('2026-01-15T00:00:00Z'))).toBe(true);
    });
  });

  describe('operator validation', () => {
    it('throws on a type-mismatched operator', () => {
      expect(
        () => new DateMatch('createdAt', 'contains' as never, new Date('2024-01-01'), data),
      ).toThrow(/unsupported operator/);
    });
    it('throws on a prototype method name used as operator', () => {
      expect(
        () => new DateMatch('createdAt', 'toString' as never, new Date('2024-01-01'), data),
      ).toThrow(/unsupported operator/);
    });
  });

  describe('neq (multi-value, value-absent contract)', () => {
    it('no match when ANY value is present (all must be absent)', () => {
      // createdAt = 2024-06-15 is present, so neq over [present, absent] is false
      const q = new DateMatch(
        'createdAt',
        'neq',
        [new Date('2024-06-15'), new Date('2025-01-01')],
        data,
      );
      expect(q.isMatch).toBe(false);
    });
    it('matches when ALL values are absent', () => {
      const q = new DateMatch(
        'createdAt',
        'neq',
        [new Date('2025-01-01'), new Date('2026-01-01')],
        data,
      );
      expect(q.isMatch).toBe(true);
    });
  });
});
