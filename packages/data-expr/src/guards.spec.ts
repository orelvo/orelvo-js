import { describe, it, expect } from 'vitest';
import { compile } from './compile';

describe('DoS guards', () => {
  it('aborts a runaway expression via timeoutMs', async () => {
    const runaway = compile('($f := function($x){$f($x+1)}; $f(0))', {
      timeoutMs: 100,
      maxDepth: 1_000_000_000,
    });
    await expect(runaway.evaluate({})).rejects.toMatchObject({
      name: 'DataExprError',
      kind: 'timeout',
    });
  });

  it('aborts deep recursion via maxDepth', async () => {
    const deep = compile('($f := function($x){$x < 100000 ? $f($x+1) + 1 : 0}; $f(0))', {
      timeoutMs: 60_000,
      maxDepth: 50,
    });
    await expect(deep.evaluate({})).rejects.toMatchObject({
      name: 'DataExprError',
      kind: 'depth',
    });
  });

  it('guards reset per call: normal evaluation is unaffected and reusable', async () => {
    const expr = compile('$sum(items.amount)', { timeoutMs: 1000, maxDepth: 100 });
    expect(await expr.evaluate({ items: [{ amount: 1 }, { amount: 2 }] })).toBe(3);
    expect(await expr.evaluate({ items: [{ amount: 5 }] })).toBe(5);
  });

  it('gives overlapping calls on one instance separate budgets', async () => {
    const expr = compile('items.($f := function($x){$x + 1}; $f(n))', { maxDepth: 20 });
    const data = { items: Array.from({ length: 20 }, (_, n) => ({ n })) };
    const results = await Promise.all(Array.from({ length: 50 }, () => expr.evaluate(data)));
    for (const r of results) expect(r).toHaveLength(20);
  });

  it.each([NaN, 0, -1, '100' as unknown as number])('rejects %s as a limit', (bad) => {
    expect(() => compile('1', { timeoutMs: bad })).toThrow(RangeError);
    expect(() => compile('1', { maxDepth: bad })).toThrow(RangeError);
  });

  it('accepts Infinity to turn a limit off', async () => {
    expect(await compile('1 + 1', { timeoutMs: Infinity, maxDepth: Infinity }).evaluate({})).toBe(2);
  });

  it('runs every regex through regexEngine', async () => {
    const Refuse = function () {
      throw new Error('regex refused');
    } as unknown as RegExpConstructor;
    const guarded = compile('$contains(s, /(a+)+$/)', { regexEngine: Refuse });
    await expect(guarded.evaluate({ s: 'aaaa' })).rejects.toMatchObject({
      kind: 'evaluate',
      message: expect.stringContaining('regex refused') as string,
    });
    expect(await compile('$contains(s, /a+$/)').evaluate({ s: 'baa' })).toBe(true);
  });
});
