import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { DATE_SHAPE, storedDate } from './dateShape';

describe('DATE_SHAPE', () => {
  it('is the pattern the shared case file states, which jsonb-query checks its own copy against', () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, '../../../jsonb-query/contract/date-dirty-values.json'), 'utf8'),
    ) as { dateShape: string };
    expect(DATE_SHAPE).toBe(file.dateShape);
  });
});

describe('storedDate — microseconds, rounded as PostgreSQL rounds', () => {
  const base = storedDate('2026-01-15T00:00:00Z')!;
  const after = (fraction: string) => storedDate(`2026-01-15T00:00:00${fraction}Z`)! - base;

  // What `('2026-01-15T00:00:00' || fraction || 'Z')::timestamptz` gave on PostgreSQL 11, 16 and 17.
  it.each([
    ['.0004', 400n],
    ['.123456', 123456n],
    ['.1234564', 123456n],
    ['.1234566', 123457n],
    ['.1234565', 123456n],
    ['.1234575', 123458n],
    ['.0000005', 0n],
    ['.0000015', 2n],
    ['.5000005', 500000n],
    ['.999999499', 999999n],
    ['.999999500', 1000000n],
    ['.9999995', 1000000n],
    ['.123456789', 123457n],
  ])('%s is %s microseconds', (fraction, expected) => {
    expect(after(fraction)).toBe(expected);
  });

  it('keeps exact microseconds far past 2^53, and carries past year 9999', () => {
    const last = storedDate('9999-12-31T23:59:59.999999Z')!;
    expect(last).toBe(253402300799999999n);
    expect(storedDate('9999-12-31T23:59:59.9999999Z')! - last).toBe(1n);
    expect(storedDate('2026-12-31T23:59:59.9999995Z')).toBe(storedDate('2027-01-01')!);
  });

  it('reads a plain date as midnight UTC and an offset as written', () => {
    expect(storedDate('2026-01-15')).toBe(base);
    expect(storedDate('2026-01-15T08:00:00.000001+08:00')! - base).toBe(1n);
    expect(storedDate(new Date('2026-01-15T00:00:00.123Z'))! - base).toBe(123000n);
  });

  it('is undefined for what is not a date', () => {
    for (const v of ['2026-02-30', '7', 7, true, null, undefined, {}, new Date('nope'), '2026-01-15T00:00:00.1234567890Z']) {
      expect(storedDate(v)).toBeUndefined();
    }
  });
});
