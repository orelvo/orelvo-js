import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { dayRange, toDateText, toDateTimeText } from './dateText';

interface CaseFile {
  cases: Array<{ name: string; type: 'date' | 'datetime'; input: string; expect: { ok: boolean; value?: string } }>;
}
const { cases } = JSON.parse(readFileSync(join(__dirname, '../contract/date-values.json'), 'utf8')) as CaseFile;

describe('contract/date-values.json', () => {
  it.each(cases)('$name', ({ type, input, expect: expected }) => {
    const convert = type === 'date' ? toDateText : toDateTimeText;
    if (expected.ok) expect(convert(input)).toBe(expected.value);
    else expect(() => convert(input)).toThrow();
  });
});

describe('toDateTimeText with a Date', () => {
  it('takes a Date as is', () => {
    expect(toDateTimeText(new Date('2026-12-24T08:00:00+08:00'))).toBe('2026-12-24T00:00:00.000Z');
  });
  it.each([new Date(NaN), new Date(Date.UTC(10000, 0, 1)), new Date(-62198755200000)])('refuses %o', (date) => {
    expect(() => toDateTimeText(date)).toThrow(/0001 and 9999/);
  });
  it.each([null, undefined, 1766534400000, {}])('refuses %o', (value) => {
    expect(() => toDateTimeText(value as never)).toThrow(/expected/);
    expect(() => toDateText(value as never)).toThrow(/expected/);
  });
});

describe('dayRange', () => {
  it.each([
    ['2026-12-18', 'Asia/Taipei', undefined, '2026-12-17T16:00:00.000Z', '2026-12-18T16:00:00.000Z'],
    ['2026-12-18', 'UTC', undefined, '2026-12-18T00:00:00.000Z', '2026-12-19T00:00:00.000Z'],
    ['2026-12-01', 'Asia/Taipei', '2026-12-31', '2026-11-30T16:00:00.000Z', '2026-12-31T16:00:00.000Z'],
    // clocks go forward: a 23-hour day
    ['2026-03-08', 'America/New_York', undefined, '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z'],
    // clocks go back: a 25-hour day
    ['2026-11-01', 'America/New_York', undefined, '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z'],
    // midnight does not exist: the day starts at 01:00 local
    ['2018-11-04', 'America/Sao_Paulo', undefined, '2018-11-04T03:00:00.000Z', '2018-11-05T02:00:00.000Z'],
    // the hour before midnight happens twice: the day still starts at its own 00:00
    ['2018-02-18', 'America/Sao_Paulo', undefined, '2018-02-18T03:00:00.000Z', '2018-02-19T03:00:00.000Z'],
    // midnight itself happens twice (01:00 falls back to 00:00): the day starts at the first one
    ['2026-11-01', 'America/Havana', undefined, '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z'],
    ['2026-01-01', 'Pacific/Kiritimati', undefined, '2025-12-31T10:00:00.000Z', '2026-01-01T10:00:00.000Z'],
    ['2026-06-15', 'Asia/Kolkata', undefined, '2026-06-14T18:30:00.000Z', '2026-06-15T18:30:00.000Z'],
    // the zone skipped the next day (2011-12-30): the 29th ends where the 31st starts
    ['2011-12-29', 'Pacific/Apia', undefined, '2011-12-29T10:00:00.000Z', '2011-12-30T10:00:00.000Z'],
    ['2011-12-28', 'Pacific/Apia', '2011-12-29', '2011-12-28T10:00:00.000Z', '2011-12-30T10:00:00.000Z'],
    ['2011-12-31', 'Pacific/Apia', undefined, '2011-12-30T10:00:00.000Z', '2011-12-31T10:00:00.000Z'],
    // the same for 1994-12-31 on Kiritimati
    ['1994-12-30', 'Pacific/Kiritimati', undefined, '1994-12-30T10:00:00.000Z', '1994-12-31T10:00:00.000Z'],
  ])('%s in %s (to %s)', (from, timeZone, to, start, end) => {
    expect(dayRange(from, timeZone, to)).toEqual({ start, end });
  });

  it('refuses an unknown zone, a bad date and a reversed range', () => {
    expect(() => dayRange('2026-12-18', 'Mars/Olympus')).toThrow(/unknown time zone/);
    expect(() => dayRange('2026-02-30', 'UTC')).toThrow(/toDateText/);
    expect(() => dayRange('2026-12-18T00:00:00Z', 'UTC')).toThrow(/toDateText/);
    expect(() => dayRange('2026-12-18', 'UTC', '2026-12-17')).toThrow(/earlier than the start day/);
  });

  it('refuses a day the zone skipped, as "from" or as "to"', () => {
    expect(() => dayRange('2011-12-30', 'Pacific/Apia')).toThrow(/dayRange: cannot place 2011-12-30/);
    expect(() => dayRange('2011-12-29', 'Pacific/Apia', '2011-12-30')).toThrow(/dayRange: cannot place 2011-12-30/);
    expect(() => dayRange('1994-12-31', 'Pacific/Kiritimati')).toThrow(/dayRange: cannot place 1994-12-31/);
  });

  it('refuses a day whose end is past year 9999 with its own error', () => {
    expect(() => dayRange('9999-12-31', 'UTC')).toThrow(/^dayRange: .*9999-12-31.*0001 and 9999/);
    expect(() => dayRange('0001-01-01', 'Asia/Taipei')).toThrow(/^dayRange: .*0001-01-01.*0001 and 9999/);
    expect(dayRange('9999-12-30', 'UTC').end).toBe('9999-12-31T00:00:00.000Z');
  });

  it.each([undefined, null, '', 8, {}])('refuses %o as the time zone instead of using the host zone', (timeZone) => {
    expect(() => dayRange('2026-12-18', timeZone as never)).toThrow(/^dayRange: a time zone is required/);
  });
});
