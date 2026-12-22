// Used by alias templates (`${user.name}`) only. A filter field is resolved by ./resolve, which reads object keys only.
// The same path grammar as lodash `_.get`: dots, `[0]`, `["quoted key"]`.
const PATH_PART = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g;
// Without a dot or a closed bracket the path is one key, however odd it looks.
const IS_NESTED = /\.|\[(?:[^[\]]*|(["'])(?:(?!\1)[^\\]|\\.)*?\1)\]/;

function parsePath(path: string): string[] {
  if (!IS_NESTED.test(path)) return [path];
  const keys = path.startsWith('.') ? [''] : [];
  for (const [part, index, quote, quoted] of path.matchAll(PATH_PART)) {
    keys.push(quote ? quoted.replace(/\\(\\)?/g, '$1') : (index ?? part));
  }
  return keys;
}

/** Read a dot/bracket path. A key that literally equals the whole path wins. */
export function getPath(data: unknown, path: string): unknown {
  if (data === null || data === undefined) return undefined;
  const keys = Object.hasOwn(Object(data) as object, path) ? [path] : parsePath(path);
  if (keys.length === 0) return undefined;
  let current: unknown = data;
  for (const key of keys) {
    if (current === null || current === undefined) return undefined;
    const next = (current as Record<string, unknown>)[key];
    // `constructor`, `toString` and other methods are not data; a getter on a class is.
    if (!Object.hasOwn(Object(current) as object, key) && (key in Object.prototype || typeof next === 'function')) return undefined;
    current = next;
  }
  return current;
}
