/**
 * Deep copy that keeps prototypes and functions. `structuredClone` is not an option:
 * it throws on functions and strips class instances, and rows may hold either.
 * Objects it cannot copy (Error, Promise, WeakMap, ...) are kept by reference.
 */
export function cloneDeep<T>(value: T): T {
  return clone(value, new Map()) as T;
}

function clone(value: unknown, seen: Map<object, unknown>): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);

  if (value instanceof Date) return new Date(value);
  if (value instanceof RegExp) return new RegExp(value);
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    // Not value.slice(): on a Node Buffer that shares memory.
    return Uint8Array.prototype.slice.call(value);
  }
  if (value instanceof Map) {
    const copy = new Map<unknown, unknown>();
    seen.set(value, copy);
    for (const [k, v] of value) copy.set(k, clone(v, seen));
    return copy;
  }
  if (value instanceof Set) {
    const copy = new Set<unknown>();
    seen.set(value, copy);
    for (const v of value) copy.add(clone(v, seen));
    return copy;
  }

  const isArray = Array.isArray(value);
  if (!isArray && Object.prototype.toString.call(value) !== '[object Object]') return value;
  const copy = (isArray ? new Array(value.length) : Object.create(Object.getPrototypeOf(value) as object | null)) as object;
  seen.set(value, copy);
  for (const key of Object.keys(value)) {
    // defineProperty, so an own `__proto__` key (JSON.parse makes them) stays data.
    Object.defineProperty(copy, key, {
      value: clone((value as Record<string, unknown>)[key], seen),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return copy;
}
