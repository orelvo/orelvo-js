import { describe, it, expect } from 'vitest';
import { getPath } from './access';

describe('getPath', () => {
  const data = { a: [{ b: 1 }], 'x.y': 2, o: { 'p q': 3, 'r.s': 4 }, s: 'str', '0]': 5 };

  it.each([
    ['a[0].b', 1],
    ['a.0.b', 1],
    ['x.y', 2],
    ['o["p q"]', 3],
    ["o['r.s']", 4],
    ['s.length', 3],
    ['0]', 5],
    ['a[1].b', undefined],
    ['a.b.c.d', undefined],
    ['', undefined],
    ['[]]', undefined],
  ])('%s', (path, expected) => {
    expect(getPath(data, path)).toBe(expected);
  });

  it('is undefined for nullish data', () => {
    expect(getPath(null, 'a')).toBeUndefined();
    expect(getPath(undefined, 'a')).toBeUndefined();
  });
});
