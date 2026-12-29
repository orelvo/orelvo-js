import { getByPath } from '@orelvo/data-schema';
import type { ScalarType, SortState } from '@orelvo/data-schema';
import type { TableColumnConfig } from './types';
import { toDate, toNumber } from './values';

const sortValues: Record<ScalarType, (value: unknown) => number | string> = {
  numeric: toNumber,
  date: (value) => toDate(value).getTime(),
  string: String,
  boolean: Number, // false (0) sorts before true (1) ascending
};

function compare(a: number | string, b: number | string): number {
  if (typeof a === 'string' || typeof b === 'string') return String(a).localeCompare(String(b));
  return a < b ? -1 : a > b ? 1 : 0;
}

// Client-side sort over static rows. Values are read via `getByPath` (so nested keys like
// 'author.name' work) and compared according to the matching column's `dataType`.
// null, undefined and values that are not a number / date in a numeric / date column (NaN here)
// always sink to the bottom, regardless of `sort.direction`. The sort is stable (ties keep their
// original relative order) and the input array/rows are never mutated.
export function sortRows(rows: Record<string, unknown>[], sort: SortState, columns: TableColumnConfig[]): Record<string, unknown>[] {
  const column = columns.find((c) => c.key === sort.key);
  const toSortValue = sortValues[column?.dataType ?? 'string'];
  const dir = sort.direction === 'desc' ? -1 : 1;

  return rows
    .map((row, index) => {
      const raw = getByPath(row, sort.key);
      const value = raw === null || raw === undefined ? NaN : toSortValue(raw);
      return { row, index, value, missing: Number.isNaN(value) };
    })
    .sort((a, b) => {
      if (a.missing || b.missing) return Number(a.missing) - Number(b.missing) || a.index - b.index;
      return compare(a.value, b.value) * dir || a.index - b.index;
    })
    .map((entry) => entry.row);
}
