import type { PathResolveOptions } from '../types';

export function hasWildcardSyntax(path: string): boolean {
  // Excluding `[` keeps these linear on a long run of brackets.
  return (
    path.includes('*') ||
    /\[[^[\]]*,/.test(path) ||
    path.includes('..') ||
    /\[[^[\]]*:/.test(path) ||
    /\[\?/.test(path)
  );
}

/**
 * Throw on a field that is not a path. A path is object keys separated by
 * dots, the same in the SQL engines: no key may be empty, and the wildcard and
 * script forms the removed jsonpath engine used to handle (`*`, `[a,b]`,
 * `[a:b]`, `[?...]`, `[(...)]`, `..`) are refused rather than read as key names.
 */
export function assertSupportedPath(path: string): void {
  if (hasWildcardSyntax(path) || /\[\(/.test(path)) {
    throw new Error(
      `[data-filter] unsupported path syntax '${path}': wildcard/jsonpath forms were removed — use dataType 'array'/'elemmatch', or an '=' expression`,
    );
  }
  if (path.split('.').includes('')) {
    throw new Error(`[data-filter] invalid field '${path}': it is empty or has an empty path segment`);
  }
}

/**
 * Resolve a dot path of object keys. Nothing else is read: a numeric segment
 * is a key name and never an array index, brackets and `$` are ordinary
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
