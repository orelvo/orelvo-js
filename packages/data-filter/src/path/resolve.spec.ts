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

describe('wildcard and bracket characters are part of a key name', () => {
  const forms = ['users[*].name', 'users[?(@.age > 25)].name', 'users[0:2].name', 'users[0,1].name', 'users[(@.length-1)].name', '*', 'a*b'];
  it.each(forms)('%s is a plain path: missing on ordinary data, found when the keys exist', (path) => {
    expect(resolvePath(testData, path)).toBeUndefined();
    const [head, ...rest] = path.split('.');
    const nested = rest.length ? { [head]: { [rest.join('.')]: 'hit' } } : { [head]: 'hit' };
    // 'users[?(@.age > 25)].name' holds a dot inside the brackets, which still separates keys.
    if (path.split('.').length <= 2) expect(resolvePath(nested, path)).toBe('hit');
  });
  it.each(['$..name', 'a..b'])('%s has an empty segment and is refused for that', (path) => {
    expect(() => resolvePath(testData, path)).toThrow(/empty path segment/);
  });
  it('assertSupportedPath accepts plain paths', () => {
    expect(() => assertSupportedPath('a.b[0].c')).not.toThrow();
    expect(() => assertSupportedPath('$.user.name')).not.toThrow();
    expect(() => assertSupportedPath('users[*].name')).not.toThrow();
  });
  it.each([7, null, undefined, {}, ['a']])('a field that is not a string (%j) is a usage error, not a TypeError', (field) => {
    expect(() => resolvePath(testData, field as never)).toThrow(/\[data-filter\] condition field must be a string/);
  });
});
