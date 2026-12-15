import { z } from 'zod';
import { validateTree, type BuilderGroup, type ValidateError } from '@orelvo/filter-builder';

import type { DecisionTable } from './types';

const LOGIC_OPS = new Set(['and', 'or', 'nor', 'not']);

/** 結構性檢查:是否為 BuilderGroup 的殼(不深驗 children 內容)。 */
export function isGroupShell(v: unknown): v is BuilderGroup {
  if (typeof v !== 'object' || v === null) return false;
  const g = v as Record<string, unknown>;
  return (
    g.kind === 'group' &&
    typeof g.id === 'string' &&
    g.id.length > 0 &&
    typeof g.logic === 'string' &&
    LOGIC_OPS.has(g.logic) &&
    Array.isArray(g.children)
  );
}

// Structural codes only: no field schema is required here, so unknownField and the
// checks that depend on it are not reported.
const STRUCTURAL_CODES = new Set(['notAGroup', 'invalidLogic', 'emptyGroup', 'invalidNode']);

/**
 * Problems that make a rule's `when` unusable as a decision gate: an empty group
 * (which would match every context) or a condition with no field/operator (which
 * the compiler drops, leaving an empty group). Empty array = structurally sound.
 * "Always" must be expressed with `defaultOutputs`, not an empty `when`.
 */
export function whenErrors(when: unknown): ValidateError[] {
  const res = validateTree(when, [], { minChildren: 1 });
  return res.ok ? [] : res.errors.filter((e) => STRUCTURAL_CODES.has(e.code));
}

export function formatWhenErrors(errors: ValidateError[]): string {
  return `invalid condition tree: ${errors.map((e) => (e.nodeId ? `${e.code} (${e.nodeId})` : e.code)).join(', ')}`;
}

const builderGroupSchema = z.custom<BuilderGroup>(isGroupShell, 'invalid builder group');

const outputDefSchema = z.object({
  key: z.string().min(1),
  label: z.string().optional(),
});

const ruleSchema = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  when: builderGroupSchema,
  outputs: z.record(z.string(), z.unknown()),
});

// v1 looseness (deliberate): only validates "array or undefined" — structural, not deep;
// elements are not checked against FieldSchema.
const inputsSchema = z.custom<DecisionTable['inputs']>(
  (v) => v === undefined || Array.isArray(v),
  'inputs must be undefined or an array'
).optional();

/** Envelope only (does not inspect `when` contents) — evaluateTable reports those per rule. */
export const decisionTableEnvelopeSchema: z.ZodType<DecisionTable> = z
  .object({
    version: z.literal(1),
    name: z.string().optional(),
    inputs: inputsSchema,
    outputs: z.array(outputDefSchema).min(1),
    hitPolicy: z.enum(['first', 'collect']),
    rules: z.array(ruleSchema),
    defaultOutputs: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((t) => new Set(t.rules.map((r) => r.id)).size === t.rules.length, {
    message: 'duplicated rule id',
    path: ['rules'],
  }) as z.ZodType<DecisionTable>;

/** Full parse-time validation: envelope + every rule's `when` must be non-empty and complete. */
export const decisionTableSchema: z.ZodType<DecisionTable> = decisionTableEnvelopeSchema.superRefine((t, ctx) => {
  t.rules.forEach((rule, i) => {
    const errors = whenErrors(rule.when);
    if (errors.length > 0) {
      ctx.addIssue({ code: 'custom', message: formatWhenErrors(errors), path: ['rules', i, 'when'] });
    }
  });
});

export function parseTable(json: string): DecisionTable {
  return decisionTableSchema.parse(JSON.parse(json));
}

export function tableToJson(table: DecisionTable): string {
  return JSON.stringify(table, null, 2);
}
