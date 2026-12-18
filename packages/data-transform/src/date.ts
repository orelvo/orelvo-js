export const toDate = (value: string | number | Date): Date => {
  // new Date(null) and new Date(true) are moments in 1970, not errors.
  const usable = typeof value === 'string' || typeof value === 'number' || value instanceof Date;
  const date = new Date(usable ? value : NaN);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`toDate: invalid date value: ${String(value)}`);
  }
  return date;
};

export const toDateString = (value: string | number | Date): string => toDate(value).toISOString();
