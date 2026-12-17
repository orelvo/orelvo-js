import { toBoolean } from './boolean';
import { toDate } from './date';
import { toInteger, toNumber } from './number';

export type DataType = 'string' | 'number' | 'boolean' | 'any' | 'integer' | 'date';
export type MgoDataType = DataType;
export type ValueType =
  | string
  | number
  | boolean
  | Date
  | RegExp
  | null
  | undefined;

/** Convert `value` to `type`. null / undefined stay as they are; a value that cannot convert throws. */
export const typeTransfer = (value: ValueType, type: DataType): ValueType => {
  if (value === null || value === undefined) return value;
  const transfer = {
    any: () => value,
    date: () => toDate(value as string | number),
    string: () => value,
    number: () => toNumber(value),
    integer: () => toInteger(value),
    boolean: () => toBoolean(value as boolean | string),
  };
  if (!Object.prototype.hasOwnProperty.call(transfer, type)) type = 'any';
  return transfer[type]();
};
