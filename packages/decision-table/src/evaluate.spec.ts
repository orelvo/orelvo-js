import { describe, expect, it } from 'vitest';

import { evaluateTable, DecisionTableError } from './evaluate';
import type { DecisionTable } from './types';
import { decisionTableSchema } from './schema';
import { getEngine, type BuilderGroup } from '@orelvo/filter-builder';

const cond = (id: string, field: string, operator: string, value: unknown, dataType = 'numeric'): BuilderGroup => ({
  kind: 'group',
  id: `g-${id}`,
  logic: 'and',
  children: [{ kind: 'condition', id: `c-${id}`, field, dataType: dataType as never, operator, value }],
});

const TABLE: DecisionTable = {
  version: 1,
  outputs: [{ key: 'approver' }, { key: 'note' }],
  hitPolicy: 'first',
  rules: [
    { id: 'big', when: cond('big', 'amount', 'gt', 100000), outputs: { approver: 'CFO' } },
    { id: 'eng', when: {
        kind: 'group', id: 'g-eng', logic: 'and',
        children: [
          { kind: 'condition', id: 'c-a', field: 'amount', dataType: 'numeric', operator: 'gt', value: 50000 },
          { kind: 'condition', id: 'c-d', field: 'dept', dataType: 'string', operator: 'eq', value: 'Engineering' },
        ],
      }, outputs: { approver: 'VP Engineering', note: '= "routed for " & dept' } },
  ],
  defaultOutputs: { approver: 'Direct Manager' },
};

describe('evaluateTable — hit policies', () => {
  it('first: takes the first matching rule only', async () => {
    const r = await evaluateTable(TABLE, { amount: 200000, dept: 'Engineering' });
    expect(r.matched).toEqual(['big']);
    expect(r.outputs).toEqual({ approver: 'CFO' });
    expect(r.usedDefault).toBe(false);
    expect(r.ruleErrors).toEqual([]);
  });

  it('collect: gathers every matching rule in order (array)', async () => {
    const t: DecisionTable = { ...TABLE, hitPolicy: 'collect' };
    const r = await evaluateTable(t, { amount: 200000, dept: 'Engineering' });
    expect(r.matched).toEqual(['big', 'eng']);
    expect(Array.isArray(r.outputs)).toBe(true);
    expect((r.outputs as Record<string, unknown>[])[0]).toEqual({ approver: 'CFO' });
    expect((r.outputs as Record<string, unknown>[])[1]).toEqual({ approver: 'VP Engineering', note: 'routed for Engineering' });
  });

  it('no match + defaultOutputs → usedDefault (first: record; collect: single-element array)', async () => {
    const rFirst = await evaluateTable(TABLE, { amount: 10, dept: 'HR' });
    expect(rFirst.matched).toEqual([]);
    expect(rFirst.usedDefault).toBe(true);
    expect(rFirst.outputs).toEqual({ approver: 'Direct Manager' });

    const rCollect = await evaluateTable({ ...TABLE, hitPolicy: 'collect' }, { amount: 10, dept: 'HR' });
    expect(rCollect.usedDefault).toBe(true);
    expect(rCollect.outputs).toEqual([{ approver: 'Direct Manager' }]);
  });

  it('no match + no default → first: null; collect: []', async () => {
    const noDefault: DecisionTable = { ...TABLE, defaultOutputs: undefined };
    expect((await evaluateTable(noDefault, { amount: 1 })).outputs).toBeNull();
    expect((await evaluateTable({ ...noDefault, hitPolicy: 'collect' }, { amount: 1 })).outputs).toEqual([]);
  });
});

describe('evaluateTable — "=" expressions', () => {
  it('resolves expression outputs against the context', async () => {
    const r = await evaluateTable(TABLE, { amount: 60000, dept: 'Engineering' });
    expect(r.matched).toEqual(['eng']);
    expect(r.outputs).toEqual({ approver: 'VP Engineering', note: 'routed for Engineering' });
  });

  it('expressions can read nested context paths', async () => {
    const t: DecisionTable = {
      version: 1,
      outputs: [{ key: 'assignee' }],
      hitPolicy: 'first',
      rules: [{ id: 'r1', when: cond('r1', 'amount', 'gt', 0), outputs: { assignee: '= user.name' } }],
    };
    const r = await evaluateTable(t, { amount: 1, user: { name: 'Amy' } });
    expect(r.outputs).toEqual({ assignee: 'Amy' });
  });

  it('expression failure → key undefined + ruleErrors (non-strict), throws in strict', async () => {
    const bad: DecisionTable = {
      ...TABLE,
      rules: [{ id: 'r1', when: cond('r1', 'amount', 'gt', 0), outputs: { approver: '= $notAFunction(' } }],
    };
    const r = await evaluateTable(bad, { amount: 5 });
    expect(r.matched).toEqual(['r1']);
    expect((r.outputs as Record<string, unknown>).approver).toBeUndefined();
    expect(r.ruleErrors).toHaveLength(1);
    expect(r.ruleErrors[0]).toMatchObject({ ruleId: 'r1', kind: 'expression' });

    await expect(evaluateTable(bad, { amount: 5 }, { strict: true })).rejects.toBeInstanceOf(DecisionTableError);
  });
});

describe('evaluateTable — "=" expressions that yield nothing', () => {
  const withOutput = (note: string, over: Partial<DecisionTable> = {}): DecisionTable => ({
    ...TABLE,
    rules: [{ id: 'r1', when: cond('r1', 'amount', 'gt', 0), outputs: { approver: 'CFO', note } }],
    ...over,
  });
  const ctx = { amount: 5, user: { name: 'Amy' }, items: [{ status: 'open' }] };

  it.each(['= user.nmae', "= items[status='paid']"])('%s → key undefined + ruleErrors, throws in strict', async (note) => {
    const r = await evaluateTable(withOutput(note), ctx);
    expect(r.matched).toEqual(['r1']);
    expect(r.outputs).toEqual({ approver: 'CFO', note: undefined });
    expect(r.ruleErrors).toEqual([expect.objectContaining({ ruleId: 'r1', kind: 'expression' })]);
    expect(r.ruleErrors[0]!.message).toContain('"note"');
    await expect(evaluateTable(withOutput(note), ctx, { strict: true })).rejects.toBeInstanceOf(DecisionTableError);
  });

  it('reports it for every rule of a collect table and for defaultOutputs', async () => {
    const collect = withOutput('= nope', { hitPolicy: 'collect' });
    collect.rules.push({ ...collect.rules[0]!, id: 'r2' });
    expect((await evaluateTable(collect, ctx)).ruleErrors.map((e) => e.ruleId)).toEqual(['r1', 'r2']);
    const fallback: DecisionTable = { ...TABLE, rules: [], defaultOutputs: { note: '= nope' } };
    expect((await evaluateTable(fallback, ctx)).ruleErrors.map((e) => e.ruleId)).toEqual(['__default__']);
  });

  it('null, false, 0, "" and an explicit fallback are values, not errors', async () => {
    for (const [note, value] of [
      ['= gone', null],
      ['= amount > 9', false],
      ['= amount - 5', 0],
      ['= ""', ''],
      ['= $exists(user.nick) ? user.nick : null', null],
    ] as const) {
      const r = await evaluateTable(withOutput(note), { ...ctx, gone: null }, { strict: true });
      expect((r.outputs as Record<string, unknown>).note).toBe(value);
      expect(r.ruleErrors).toEqual([]);
    }
  });
});

describe('evaluateTable — regexEngine', () => {
  class Refuse extends RegExp {
    constructor(pattern: string | RegExp, flags?: string) {
      super(pattern, flags);
      throw new Error('refused by the engine');
    }
  }
  const regexEngine = Refuse as unknown as RegExpConstructor;

  it('runs every regex in rule outputs and defaultOutputs through regexEngine', async () => {
    const outputs = { note: '= $match(s, /^(a+)+$/)' };
    const rule: DecisionTable = { ...TABLE, rules: [{ id: 'r1', when: cond('r1', 'amount', 'gt', 0), outputs }] };
    const fallback: DecisionTable = { ...TABLE, rules: [], defaultOutputs: outputs };
    for (const table of [rule, fallback]) {
      const r = await evaluateTable(table, { amount: 1, s: 'aa' }, { regexEngine });
      expect(r.ruleErrors).toEqual([
        expect.objectContaining({ kind: 'expression', message: expect.stringContaining('refused by the engine') }),
      ]);
      expect((await evaluateTable(table, { amount: 1, s: 'aa' })).ruleErrors).toEqual([]);
    }
  });

  it('conditions never run a regex from the table', async () => {
    const table: DecisionTable = {
      ...TABLE,
      rules: [{ id: 'r1', when: cond('r1', 's', 'regex', '^(a+)+$', 'string'), outputs: { note: 'x' } }],
    };
    const r = await evaluateTable(table, { s: 'aa' });
    expect(r.matched).toEqual([]);
    expect(r.ruleErrors).toEqual([expect.objectContaining({ kind: 'uncoverable' })]);
  });
});

describe('evaluateTable — uncoverable rules', () => {
  const uncoverable: DecisionTable = {
    ...TABLE,
    defaultOutputs: undefined,
    rules: [
      { id: 'u1', when: cond('u1', 'amount', 'not-a-real-op', 1), outputs: { approver: 'X' } },
      { id: 'ok', when: cond('ok', 'amount', 'gt', 0), outputs: { approver: 'Manager' } },
    ],
  };

  it('skips the uncoverable rule, records ruleErrors, and still evaluates the rest', async () => {
    const r = await evaluateTable(uncoverable, { amount: 5 });
    expect(r.ruleErrors).toHaveLength(1);
    expect(r.ruleErrors[0]).toMatchObject({ ruleId: 'u1', kind: 'uncoverable' });
    expect(r.matched).toEqual(['ok']);
    expect(r.outputs).toEqual({ approver: 'Manager' });
  });

  it('strict → throws DecisionTableError immediately', async () => {
    await expect(evaluateTable(uncoverable, { amount: 5 }, { strict: true })).rejects.toBeInstanceOf(DecisionTableError);
  });
});

describe('evaluateTable — invalid rules (#315, #316)', () => {
  const group = (children: BuilderGroup['children']): BuilderGroup => ({ kind: 'group', id: 'g-x', logic: 'and', children });
  const arrayNoElementType = group([
    { kind: 'condition', id: 'c-x', field: 'tags', dataType: 'array', operator: 'contains', value: 'urgent' },
  ]);
  const exprValue = group([
    { kind: 'condition', id: 'c-x', field: 'amount', dataType: 'numeric', operator: 'gt', value: '=budget' },
  ]);
  const emptyWhen = group([]);
  const noField = group([{ kind: 'condition', id: 'c-x', field: '', dataType: 'numeric', operator: 'gt', value: 100000 }]);
  const noOp = group([{ kind: 'condition', id: 'c-x', field: 'amount', dataType: 'numeric', operator: '', value: 1 }]);
  const ctx = { tags: ['urgent'], amount: 10, budget: 5 };

  const tableWith = (when: BuilderGroup, hitPolicy: DecisionTable['hitPolicy'] = 'first'): DecisionTable => ({
    ...TABLE,
    hitPolicy,
    rules: [
      { id: 'bad', when, outputs: { approver: 'CEO' } },
      { id: 'catch-all', when: cond('all', 'amount', 'gte', 0), outputs: { approver: 'Later' } },
    ],
  });

  for (const [name, when] of Object.entries({ arrayNoElementType, exprValue, emptyWhen, noField, noOp })) {
    it(`${name}: first → stops at the rule, no fall-through, no default`, async () => {
      const r = await evaluateTable(tableWith(when), ctx);
      expect(r.ruleErrors).toHaveLength(1);
      expect(r.ruleErrors[0]).toMatchObject({ ruleId: 'bad', kind: 'invalid' });
      expect(r.matched).toEqual([]);
      expect(r.outputs).toBeNull();
      expect(r.usedDefault).toBe(false);
    });

    it(`${name}: strict → throws DecisionTableError`, async () => {
      await expect(evaluateTable(tableWith(when), ctx, { strict: true })).rejects.toBeInstanceOf(DecisionTableError);
    });
  }

  it('collect → stops too: no partial collection, no default', async () => {
    const t: DecisionTable = { ...tableWith(emptyWhen, 'collect') };
    t.rules = [t.rules[1]!, t.rules[0]!]; // a valid matching rule before the invalid one
    const r = await evaluateTable(t, ctx);
    expect(r.ruleErrors).toEqual([expect.objectContaining({ ruleId: 'bad', kind: 'invalid' })]);
    expect(r.matched).toEqual([]);
    expect(r.outputs).toEqual([]);
    expect(r.usedDefault).toBe(false);
  });

  it('first: an earlier match still wins before the invalid rule is reached', async () => {
    const t = tableWith(emptyWhen);
    t.rules = [t.rules[1]!, t.rules[0]!];
    const r = await evaluateTable(t, ctx);
    expect(r.matched).toEqual(['catch-all']);
    expect(r.ruleErrors).toEqual([]);
  });
});

describe('evaluateTable — elemmatch with an empty or incomplete inner condition', () => {
  type Leaf = Record<string, unknown>;
  const group = (children: unknown[], logic = 'and') => ({ kind: 'group', id: 'g', logic, children });
  const leaf = (over: Leaf = {}): Leaf => ({
    kind: 'condition', id: 'c-in', field: 'price', dataType: 'numeric', operator: 'gt', value: 1, ...over,
  });
  const elem = (filters: unknown, field = 'items'): Leaf => ({
    kind: 'condition', id: 'c-elem', field, dataType: 'array', elementType: 'object', operator: 'elemmatch', filters,
  });
  const tableWith = (when: unknown): DecisionTable => ({
    ...TABLE,
    rules: [{ id: 'r', when: when as BuilderGroup, outputs: { approver: 'X' } }],
  });

  const brokenInner: Record<string, unknown> = {
    'no filters': undefined,
    'null filters': null,
    'filters in the compiled shape': { logic: 'and', filters: [] },
    'empty group': group([]),
    'nested empty group': group([leaf(), group([])]),
    'no field': group([leaf({ field: '' })]),
    'no operator': group([leaf({ operator: '' })]),
    'one incomplete leaf beside a complete one': group([leaf(), leaf({ field: '' })]),
    'no value': group([leaf({ value: undefined })]),
    'blank numeric value': group([leaf({ value: '' })]),
    'elemmatch in elemmatch, empty': group([elem(group([]), 'subs')]),
    'elemmatch in elemmatch, no value': group([elem(group([leaf({ value: undefined })]), 'subs')]),
    'elemmatch in a group in elemmatch': group([leaf(), group([elem(group([leaf({ field: '' })]), 'subs')])]),
  };
  const contexts = [{ items: [{ price: 5, subs: [{ price: 5 }] }] }, { items: [] }, {}];

  for (const [name, inner] of Object.entries(brokenInner)) {
    it.each([
      ['direct', group([elem(inner)])],
      ['negated', group([elem(inner)], 'not')],
      ['in a nested group', group([group([elem(inner)], 'nor')])],
    ])(`${name} (%s): rejected at parse time, never matches`, async (_where, when) => {
      const table = tableWith(when);
      const saved = decisionTableSchema.safeParse(table);
      expect(saved.success).toBe(false);
      expect(saved.error?.issues[0]?.path).toEqual(['rules', 0, 'when']);
      for (const ctx of contexts) {
        const r = await evaluateTable(table, ctx);
        expect(r.matched).toEqual([]);
        expect(r.ruleErrors).toEqual([expect.objectContaining({ ruleId: 'r', kind: 'invalid' })]);
      }
    });
  }

  it.each(['isnull', 'isnotnull', 'exists', 'eq', 'neq', 'contains', 'terms'])(
    'an object array takes elemmatch only: %s is refused at any depth',
    async (operator) => {
      const cond = { ...elem(undefined), operator, value: ['a'] };
      for (const when of [group([cond]), group([group([cond])], 'not'), group([elem(group([cond]))], 'nor')]) {
        const table = tableWith(when);
        expect(decisionTableSchema.safeParse(table).success).toBe(false);
        for (const ctx of contexts) {
          const r = await evaluateTable(table, ctx);
          expect(r.matched).toEqual([]);
          expect(r.ruleErrors).toEqual([expect.objectContaining({ kind: 'invalid' })]);
        }
      }
    },
  );

  it('an operator data-filter does not know stays uncoverable on an object array', async () => {
    const table = tableWith(group([{ ...elem(undefined), operator: 'isempty' }]));
    expect(decisionTableSchema.safeParse(table).success).toBe(true);
    expect((await evaluateTable(table, {})).ruleErrors).toEqual([expect.objectContaining({ kind: 'uncoverable' })]);
  });

  it('names the elemmatch condition when its filters are missing', async () => {
    const r = await evaluateTable(tableWith(group([elem(undefined)])), {});
    expect(r.ruleErrors[0]?.message).toContain('c-elem');
  });

  it('accepts every operator the editor offers inside elemmatch', () => {
    const values: Record<string, unknown> = { string: 'a', numeric: 1, boolean: true, date: '2026-01-01', object: { a: 1 } };
    const engine = getEngine('data-filter');
    const leaves = [
      ...Object.keys(values).flatMap((t) => engine.operators(t as never).map((o) => ({ dataType: t, of: t, ...o }))),
      ...['string', 'numeric', 'boolean', 'date'].flatMap((t) =>
        engine.operators('array', t as never).map((o) => ({ dataType: 'array', elementType: t, of: t, ...o })),
      ),
    ].map(({ op, arity, of, ...type }) => {
      const v = values[of];
      return leaf({ ...type, operator: op, value: arity === 'none' ? undefined : arity === 'one' ? v : [v, v] });
    });
    expect(leaves.length).toBeGreaterThan(40);
    for (const l of [...leaves, leaf({ operator: 'exists', value: undefined })]) {
      const res = decisionTableSchema.safeParse(tableWith(group([elem(group([l]))])));
      expect(res.success, JSON.stringify(l)).toBe(true);
    }
  });
});

describe('evaluateTable — defaultOutputs expressions', () => {
  it('resolves "=" expressions inside defaultOutputs against the context', async () => {
    const t: DecisionTable = {
      ...TABLE,
      rules: [],
      defaultOutputs: { approver: 'Direct Manager', note: '= "dept " & dept' },
    };
    const r = await evaluateTable(t, { dept: 'HR' });
    expect(r.usedDefault).toBe(true);
    expect(r.outputs).toEqual({ approver: 'Direct Manager', note: 'dept HR' });
  });

  it('expression failure inside defaultOutputs lands in ruleErrors with ruleId __default__', async () => {
    const t: DecisionTable = { ...TABLE, rules: [], defaultOutputs: { approver: '= $notAFunction(' } };
    const r = await evaluateTable(t, {});
    expect((r.outputs as Record<string, unknown>).approver).toBeUndefined();
    expect(r.ruleErrors).toHaveLength(1);
    expect(r.ruleErrors[0]).toMatchObject({ ruleId: '__default__', kind: 'expression' });
  });
});

describe('evaluateTable — boundaries', () => {
  it('validates the table at the boundary (invalid table throws)', async () => {
    await expect(evaluateTable({ version: 2 } as never, {})).rejects.toThrow();
  });

  it('empty rules → default or null; elemmatch nesting matches array items', async () => {
    const empty: DecisionTable = { ...TABLE, rules: [], defaultOutputs: undefined };
    expect((await evaluateTable(empty, {})).outputs).toBeNull();

    const withElem: DecisionTable = {
      ...TABLE,
      defaultOutputs: undefined,
      rules: [{
        id: 'elem',
        when: {
          kind: 'group', id: 'g-e', logic: 'and',
          children: [{
            kind: 'condition', id: 'c-e', field: 'items', dataType: 'array', elementType: 'object',
            operator: 'elemmatch',
            filters: cond('inner', 'price', 'gt', 10000),
          }],
        },
        outputs: { approver: 'Procurement' },
      }],
    };
    const r = await evaluateTable(withElem, { items: [{ price: 5 }, { price: 20000 }] });
    expect(r.matched).toEqual(['elem']);
  });
});
