import { describe, it, expect } from 'vitest';
import { cloneDeep } from './cloneDeep';

class Money {
  constructor(public amount: { value: number }) {}
  double() {
    return this.amount.value * 2;
  }
}

describe('cloneDeep', () => {
  it('copies nested data without sharing it', () => {
    const source = { list: [{ n: 1 }], when: new Date(5), map: new Map([['k', { n: 1 }]]), set: new Set([1]) };
    const copy = cloneDeep(source);
    expect(copy).toEqual(source);
    copy.list[0].n = 2;
    copy.map.get('k')!.n = 2;
    expect(source.list[0].n).toBe(1);
    expect(source.map.get('k')!.n).toBe(1);
    expect(copy.when).not.toBe(source.when);
  });

  it('keeps class instances and functions, which structuredClone cannot', () => {
    const source = { price: new Money({ value: 2 }), fn: () => 1 };
    const copy = cloneDeep(source);
    expect(copy.price).not.toBe(source.price);
    expect(copy.price.double()).toBe(4);
    expect(copy.fn).toBe(source.fn);
  });

  it('does not share memory with a Buffer', () => {
    const source = { bytes: Buffer.from('hi') };
    const copy = cloneDeep(source);
    copy.bytes[0] = 0;
    expect(source.bytes.toString()).toBe('hi');
    expect(Buffer.isBuffer(copy.bytes)).toBe(true);
  });

  it('handles cycles', () => {
    const source: { self?: unknown } = {};
    source.self = source;
    const copy = cloneDeep(source);
    expect(copy.self).toBe(copy);
  });

  it('keeps an own __proto__ key as data', () => {
    const copy = cloneDeep(JSON.parse('{"__proto__":{"admin":true}}') as Record<string, unknown>);
    expect(Object.keys(copy)).toEqual(['__proto__']);
    expect(copy.admin).toBeUndefined();
  });
});
