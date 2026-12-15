import { describe, expect, it } from 'vitest';

import { decisionTableSchema, parseTable, tableToJson } from './schema';
import type { DecisionTable } from './types';

const WHEN = {
  kind: 'group', id: 'g1', logic: 'and',
  children: [{ kind: 'condition', id: 'c1', field: 'amount', dataType: 'numeric', operator: 'gt', value: 1 }],
} as const;

const VALID: DecisionTable = {
  version: 1,
  name: 'routing',
  outputs: [{ key: 'approver', label: 'Approver' }],
  hitPolicy: 'first',
  rules: [{ id: 'r1', when: { ...WHEN }, outputs: { approver: 'Manager' } }],
  defaultOutputs: { approver: 'Direct Manager' },
};

describe('decisionTableSchema', () => {
  it('accepts a valid table and round-trips through JSON', () => {
    expect(() => decisionTableSchema.parse(VALID)).not.toThrow();
    expect(parseTable(tableToJson(VALID))).toEqual(VALID);
  });

  it('rejects a bad version, bad hitPolicy, and missing outputs', () => {
    expect(() => decisionTableSchema.parse({ ...VALID, version: 2 })).toThrow();
    expect(() => decisionTableSchema.parse({ ...VALID, hitPolicy: 'unique' })).toThrow();
    expect(() => decisionTableSchema.parse({ ...VALID, outputs: undefined })).toThrow();
  });

  it('rejects a rule whose when is not a group shell', () => {
    const bad = { ...VALID, rules: [{ id: 'r1', when: { nope: true }, outputs: {} }] };
    expect(() => decisionTableSchema.parse(bad)).toThrow();
  });

  it('rejects duplicated rule ids', () => {
    const bad = {
      ...VALID,
      rules: [
        { id: 'dup', when: { ...WHEN }, outputs: {} },
        { id: 'dup', when: { ...WHEN, id: 'g2' }, outputs: {} },
      ],
    };
    expect(() => decisionTableSchema.parse(bad)).toThrow();
  });

  it('rejects an empty or incomplete when (#316) — "always" belongs in defaultOutputs', () => {
    const withWhen = (when: unknown) => ({ ...VALID, rules: [{ id: 'r1', when, outputs: {} }] });
    const empty = { kind: 'group', id: 'g', logic: 'and', children: [] };
    const noField = { ...WHEN, children: [{ ...WHEN.children[0], field: '' }] };
    const noOp = { ...WHEN, children: [{ ...WHEN.children[0], operator: '' }] };
    const nestedEmpty = { ...WHEN, children: [...WHEN.children, { ...empty, id: 'g-inner' }] };
    for (const when of [empty, noField, noOp, nestedEmpty]) {
      const res = decisionTableSchema.safeParse(withWhen(when));
      expect(res.success).toBe(false);
      expect(res.error?.issues[0]?.path).toEqual(['rules', 0, 'when']);
    }
  });

  it('parseTable throws on invalid JSON text', () => {
    expect(() => parseTable('not json')).toThrow();
    expect(() => parseTable('{"version":1}')).toThrow();
  });
});
