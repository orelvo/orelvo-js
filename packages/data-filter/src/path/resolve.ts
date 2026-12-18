import type { PathResolveOptions } from '../types';

/**
 * Throw on a field that is not a path. A path is object keys separated by
 * dots, the same in the SQL engines, and no key may be empty. Every other
 * character is part of a key name: `*`, brackets, `?`, `$`, commas and colons
 * have no meaning (`a[*]` is the key `a[*]`).
 */
export function assertSupportedPath(path: string): void {
  if (typeof path !== 'string') {
    throw new Error(`[data-filter] condition field must be a string, got ${path === null ? 'null' : typeof path}`);
  }
  if (path.split('.').includes('')) {
    throw new Error(`[data-filter] invalid field '${path}': it is empty or has an empty path segment`);
  }
}

/**
 * Resolve a dot path of object keys. Nothing else is read: a numeric segment
 * is a key name and never an array index, brackets, `*` and `$` are ordinary
 * characters, a key that itself contains a dot cannot be addressed, and an
 * array or a string has no keys (`tags.0`, `name.length` are missing). With
 * `fallbackOnEmpty: false`, a missing path yields `null` instead of `undefined`.
 */
export function resolvePath(
  data: unknown,
  path: string,
  options: PathResolveOptions = {},
): unknown {
  const { fallbackOnEmpty = true } = options;
  assertSupportedPath(path);
  let value: unknown = data;
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null || Array.isArray(value) || !Object.hasOwn(value, key)) {
      value = undefined;
      break;
    }
    value = (value as Record<string, unknown>)[key];
  }
  return fallbackOnEmpty ? value : value ?? null;
}
