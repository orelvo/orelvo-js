import { ColumnQueryError } from '../errors';

export type ColumnType = 'text' | 'numeric' | 'integer' | 'timestamp' | 'boolean' | 'uuid';

export type ColumnConfig = Record<string, { column: string; type: ColumnType }>;

/** Look a name up in the allowlist. Own keys only, so 'constructor' is unknown. */
export function findColumn(config: ColumnConfig, name: string): ColumnConfig[string] {
  if (typeof name !== 'string' || !Object.hasOwn(config, name)) {
    throw new ColumnQueryError(`Unknown column: ${JSON.stringify(name)}`, 'UNKNOWN_COLUMN');
  }
  return config[name];
}
