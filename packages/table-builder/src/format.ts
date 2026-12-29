import { resolveLabel } from '@orelvo/data-schema';
import type { TableColumnConfig } from './types';
import { toDate, toNumber } from './values';

// JavaScript reads a date without a time as midnight UTC, so it must be shown in UTC as well:
// west of UTC the local time zone gives the day before.
const DATE_ONLY = /^\d{4}(-\d{2}){0,2}$/;

function formatNumeric(value: unknown, format: 'integer' | 'decimal' | 'percent' | 'currency', locale: string): string {
  const n = toNumber(value);
  if (Number.isNaN(n)) return String(value);
  switch (format) {
    case 'integer':
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n);
    case 'decimal':
      return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    case 'percent':
      // percent expects a normalized 0–1 fraction (0.15 → '15%'); raw 15 would render '1,500%'.
      return new Intl.NumberFormat(locale, { style: 'percent' }).format(n);
    case 'currency':
      // Currency is fixed to USD for now; parameterizing the currency code is future work (spec §8.4).
      return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(n);
  }
}

function formatDate(value: unknown, format: 'date' | 'datetime' | 'time', locale: string): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const options: Intl.DateTimeFormatOptions =
    format === 'date' ? { dateStyle: 'medium' } : format === 'datetime' ? { dateStyle: 'medium', timeStyle: 'short' } : { timeStyle: 'short' };
  if (typeof value === 'string' && DATE_ONLY.test(value)) options.timeZone = 'UTC';
  return new Intl.DateTimeFormat(locale, options).format(date);
}

// Renders a raw cell value as a display string for a given column config.
// Precedence: null/undefined -> ''; options (value -> label) lookup wins over format when present
// (miss falls back to String(value)); otherwise dataType-appropriate Intl formatting per
// `column.format`; with no format at all, String(value).
export function formatCell(value: unknown, column: TableColumnConfig, locale = 'en'): string {
  if (value === null || value === undefined) return '';

  if (column.options !== undefined) {
    const match = column.options.find((option) => option.value === value);
    if (match !== undefined) return resolveLabel(match.label, locale);
    return String(value);
  }

  if (column.format === undefined) return String(value);

  switch (column.format) {
    case 'integer':
    case 'decimal':
    case 'percent':
    case 'currency':
      return formatNumeric(value, column.format, locale);
    case 'date':
    case 'datetime':
    case 'time':
      return formatDate(value, column.format, locale);
    default:
      return String(value);
  }
}
