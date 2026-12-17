import { toDateString } from './date';
import { toBoolean } from './boolean';
import { toNumber } from './number';

export type JsonbDataType =
  | 'string' | 'numeric' | 'date' | 'boolean'
  | 'objectString' | 'objectNumeric' | 'objectDate' | 'objectBoolean'
  | 'arrayString' | 'arrayNumeric' | 'arrayDate' | 'arrayBoolean'
  | 'arrayObjectString' | 'arrayObjectNumeric' | 'arrayObjectDate' | 'arrayObjectBoolean';

export type JsonbValueType =
  | string
  | number
  | boolean
  | Date
  | null
  | undefined;

export type JsonbValueTransfer = {
  [key in JsonbDataType]: (value: JsonbValueType) => JsonbValueType;
};

/** Convert `value` for a JSONB field. null / undefined stay as they are; a value that cannot convert throws. */
export const jsonbTransfer = (value: JsonbValueType, type: JsonbDataType): JsonbValueType => {
  if (value === null || value === undefined) return value;
  const transfer: JsonbValueTransfer = {
    string: () => value,
    numeric: () => toNumber(value),
    date: () => toDateString(value as string | number),
    boolean: () => toBoolean(value as boolean | string),
    objectString: () => value,
    objectNumeric: () => toNumber(value),
    objectDate: () => toDateString(value as string | number),
    objectBoolean: () => toBoolean(value as boolean | string),
    arrayString: () => value,
    arrayNumeric: () => toNumber(value),
    arrayDate: () => toDateString(value as string | number),
    arrayBoolean: () => toBoolean(value as boolean | string),
    arrayObjectString: () => value,
    arrayObjectNumeric: () => toNumber(value),
    arrayObjectDate: () => toDateString(value as string | number),
    arrayObjectBoolean: () => toBoolean(value as boolean | string),
  };
  if (!Object.keys(transfer).includes(type)) type = 'string';
  return transfer[type](value);
};
