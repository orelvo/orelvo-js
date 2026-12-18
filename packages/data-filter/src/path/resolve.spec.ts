import { describe, it, expect } from 'vitest';
import { resolvePath, assertSupportedPath } from './resolve';

const testData = {
  user: { name: 'Alice' },
  users: [
    { name: 'Alice', tags: ['a'] },
    { name: 'Bob', tags: ['b', 'c'] },
  ],
  metadata: { 'tag,version': 'v1' },
  'a.b': 'literal-dot-key',
};

describe('resolvePath (object keys separated by dots)', () => {
  it('resolves dotted paths', () => {
    expect(resolvePath(testData, 'user.name')).toBe('Alice');
    expect(resolvePath(testData, 'metadata.tag,version')).toBe('v1');
  });
  it('never indexes an array: a numeric segment and brackets are key names', () => {
    expect(resolvePath(testData, 'users.0.name')).toBeUndefined();
    expect(resolvePath(testData, 'users[0].name')).toBeUndefined();
    expect(resolvePath(testData, 'users.length')).toBeUndefined();
    expect(resolvePath({ users: { 0: { name: 'Zed' } } }, 'users.0.name')).toBe('Zed');
    expect(resolvePath({ 'users[0]': { name: 'Zed' } }, 'users[0].name')).toBe('Zed');
  });
  it('a dot always separates two keys: a key that contains a dot is not addressable', () => {
    expect(resolvePath(testData, 'a.b')).toBeUndefined();
    expect(resolvePath({ ...testData, a: { b: 'nested' } }, 'a.b')).toBe('nested');
  });
  it('a key that starts with $ is an ordinary key', () => {
    expect(resolvePath({ $a: 1, $: { user: 2 } }, '$a')).toBe(1);
    expect(resolvePath({ $a: 1, $: { user: 2 } }, '$.user')).toBe(2);
  });
  it('reads own keys of objects only', () => {
    expect(resolvePath({ s: 'str' }, 's.length')).toBeUndefined();
    expect(resolvePath({}, 'constructor')).toBeUndefined();
    expect(resolvePath({ o: {} }, 'o.toString')).toBeUndefined();
    expect(resolvePath('str', 'length')).toBeUndefined();
    expect(resolvePath(['a'], '0')).toBeUndefined();
  });
  it.each(['', '.', '.a', 'a.'])('refuses the empty path or segment in %j', (path) => {
    expect(() => resolvePath(testData, path)).toThrow(/empty/);
  });
  it('missing path: undefined by default, null with fallbackOnEmpty=false', () => {
    expect(resolvePath(testData, 'user.nope')).toBeUndefined();
    expect(resolvePath(testData, 'user.nope', { fallbackOnEmpty: false })).toBeNull();
  });
  it('nullish data resolves to undefined', () => {
    expect(resolvePath(null, 'a.b')).toBeUndefined();
    expect(resolvePath(undefined, 'a')).toBeUndefined();
  });
  it('preserves stored null values', () => {
    expect(resolvePath({ value: null }, 'value')).toBeNull();
  });
});

describe('removed jsonpath forms throw with guidance', () => {
  const removed = [
    'users[*].name',
    '$..name',
    'users[?(@.age > 25)].name',
    'users[0:2].name',
    'users[0,1].name',
    'users[(@.length-1)].name',
    'a..b',
  ];
  for (const path of removed) {
    it(`throws for '${path}'`, () => {
      expect(() => resolvePath(testData, path)).toThrow(/unsupported path syntax/);
    });
  }
  it('assertSupportedPath accepts plain paths', () => {
    expect(() => assertSupportedPath('a.b[0].c')).not.toThrow();
    expect(() => assertSupportedPath('$.user.name')).not.toThrow();
  });
});
