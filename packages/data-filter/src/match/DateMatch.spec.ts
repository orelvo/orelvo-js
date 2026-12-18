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
      const q = new DateMatch('missingField', 'isnull', null as never, data);
      expect(q.isMatch).toBe(true);
    });

    it('should not match existing field', () => {
      const q = new DateMatch('createdAt', 'isnull', null as never, data);
      expect(q.isMatch).toBe(false);
    });
  });

  describe('isnotnull', () => {
    it('should match existing field', () => {
      const q = new DateMatch('createdAt', 'isnotnull', null as never, data);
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
      '2026-01-15T08:00:00', '2026-01-15T08:00:00+0000', true, new Date('nope'), NaN, Infinity, {},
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

  describe('a comparison takes one date; only range and terms take a list', () => {
    it.each(['eq', 'neq', 'gt', 'gte', 'lt', 'lte'] as const)('%s refuses a list, as the SQL engines do', (operator) => {
      expect(() => new DateMatch('createdAt', operator, [new Date('2024-06-15'), new Date('2025-01-01')], data)).toThrow(
        /takes one date, not a list/,
      );
    });
    it('terms and range take one', () => {
      expect(new DateMatch('createdAt', 'terms', [new Date('2024-06-15'), new Date('2025-01-01')], data).isMatch).toBe(true);
      expect(new DateMatch('createdAt', 'range', ['2024-01-01', '2025-01-01'], data).isMatch).toBe(true);
    });
  });

  describe('a condition value may be a Date or a number of milliseconds since 1970', () => {
    const row = { d: '2026-01-15T00:00:00.000Z' };
    const ms = Date.parse('2026-01-15T00:00:00.000Z');
    it('a number is epoch milliseconds', () => {
      expect(new DateMatch('d', 'eq', ms as never, row).isMatch).toBe(true);
      expect(new DateMatch('d', 'lt', (ms + 1) as never, row).isMatch).toBe(true);
      expect(new DateMatch('d', 'gt', (ms - 1) as never, row).isMatch).toBe(true);
      expect(new DateMatch('d', 'range', [ms, ms] as never, row).isMatch).toBe(true);
      expect(new DateMatch('d', 'terms', [0, ms] as never, row).isMatch).toBe(true);
      expect(new DateMatch('d', 'eq', 0 as never, { d: '1970-01-01' }).isMatch).toBe(true);
      // half a millisecond is 500 microseconds
      expect(new DateMatch('d', 'eq', (ms + 0.5) as never, { d: '2026-01-15T00:00:00.0005Z' }).isMatch).toBe(true);
    });
    it('a Date is the moment it is', () => {
      expect(new DateMatch('d', 'eq', new Date(ms), row).isMatch).toBe(true);
    });
    it('only a condition value: a stored number is still not a date', () => {
      expect(new DateMatch('d', 'eq', ms as never, { d: ms } as never).isMatch).toBe(false);
    });
  });
});
