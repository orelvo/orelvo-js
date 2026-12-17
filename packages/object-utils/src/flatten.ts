/* eslint-disable @typescript-eslint/no-explicit-any */
export type ValueType = string | number | boolean | null | undefined | { [key: string]: any } | any[];

/**
 * convert nested object to flat object
 * @example
 * ```
 * const nestedObj =
 * {
 *  a: 1,
 *  b: {
 *      c: 10,
 *      d: 9
 *  }
 * }
 *
 * flatten(nestedObj)
 * result:
 * {
 *  a: 1,
 *  'b.c': 10,
 *  'b.d': 9
 * }
 * ```
 * An object without own keys (`{}`, Date, Map, Set, …) is kept as a value.
 * @param nestedObj object
 * @param prefix optional
 * @returns flat object
 * @throws on a circular reference
 */
export function flatten(nestedObj: object, prefix?: string): any {
  const entries: [string, unknown][] = [];
  const ancestors = new Set<object>();
  const walk = (obj: object, parent?: string): void => {
    if (ancestors.has(obj)) {
      throw new Error(`[object-utils] flatten: circular reference at '${parent}'`);
    }
    ancestors.add(obj);
    for (const [key, value] of Object.entries(obj) as [string, unknown][]) {
      const path = parent ? `${parent}.${key}` : key;
      if (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        Object.keys(value).length > 0
      ) {
        walk(value, path);
      } else {
        entries.push([path, value]);
      }
    }
    ancestors.delete(obj);
  };
  walk(nestedObj, prefix);
  // fromEntries defines own properties, so a '__proto__' key stays plain data.
  return Object.fromEntries(entries);
}
