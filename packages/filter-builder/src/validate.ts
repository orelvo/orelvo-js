import { matchQuery, type FilterMatchQuery } from "@orelvo/data-filter";

import { ENGINE_IDS, getEngine } from "./engines";
import { arityOf } from "./engines/arity";
import type { BuilderGroup, ElementType, FieldSchema, FieldType, LogicOp } from "./types";

/**
 * Error codes emitted by {@link validateTree}. Stable strings so a UI can map
 * them to messages / highlight the offending row (via `nodeId`).
 */
export type ValidateErrorCode =
  | "notAGroup"
  | "invalidLogic"
  | "emptyGroup"
  | "nestedGroupNotAllowed"
  | "invalidNode"
  | "unknownField"
  | "dataTypeMismatch"
  | "missingElementType"
  | "elementTypeMismatch"
  | "unknownOperator"
  | "operatorNotAllowed"
  | "missingValue"
  | "invalidValue";

export interface ValidateError {
  /** `id` of the offending group / condition, when the node carries one. */
  nodeId?: string;
  /** Field path of the offending condition, for messages that name the field. */
  path?: string;
  code: ValidateErrorCode;
}

export interface ValidateOptions {
  /**
   * App-level operator allowlist per dataType. When an entry exists for a
   * condition's `dataType`, its `operator` must be in the list. Intended to be
   * the intersection the consumer cares about (e.g. what both `data-filter` and
   * `pg-filter` support) — compute it with `getEngine(id).operators(...)`.
   */
  operators?: Partial<Record<FieldType, string[]>>;
  /** Reject nested groups (single-level trees only). Default: true (allowed). */
  allowNestedGroups?: boolean;
  /** Minimum children per group. Default 1 — rejects the `and`-of-empty ≡ true that matches everyone. */
  minChildren?: number;
}

export type ValidateResult =
  | { ok: true; tree: BuilderGroup }
  | { ok: false; errors: ValidateError[] };

const LOGIC_OPS: readonly LogicOp[] = ["and", "or", "nor", "not"];
const ELEMENT_TYPES: readonly unknown[] = ["string", "numeric", "date", "boolean", "object"] satisfies ElementType[];
const FIELD_TYPES: readonly unknown[] = [...ELEMENT_TYPES, "array"];
// With "" these match every row that has the field, so "" counts as not filled in.
const SUBSTRING_OPS = ["contains", "icontains", "startswith", "istartswith", "endswith", "iendswith"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function hasOperator(operator: string, dataType: string, elementType?: string): boolean {
  return ENGINE_IDS.some((id) => getEngine(id).operators(dataType, elementType).some((o) => o.op === operator));
}

/** data-filter and jsonb-query read numbers and dates most strictly; what they take, every engine takes. */
function isReadable(dataType: "numeric" | "date", value: unknown): boolean {
  try {
    matchQuery({}, { logic: "and", filters: [{ field: "v", dataType, operator: "eq", value }] } as FilterMatchQuery);
    return true;
  } catch {
    return false;
  }
}

/** One value of a field (or array element) of type `type`. */
function isOne(type: string, operator: string, value: unknown): boolean {
  switch (type) {
    case "numeric":
      return typeof value === "number" && isReadable(type, value);
    case "date":
      return (typeof value === "string" || value instanceof Date) && isReadable(type, value);
    case "boolean":
      return typeof value === "boolean";
    case "object":
      // haskey, hasanykey and hasallkeys take key names; the others compare with an object.
      return operator.startsWith("has")
        ? typeof value === "string"
        : isRecord(value) && !Array.isArray(value) && !(value instanceof Date);
    default:
      return typeof value === "string";
  }
}

function valueError(type: string, operator: string, value: unknown): "missingValue" | "invalidValue" | undefined {
  const arity = arityOf(operator);
  if (arity === "none") return undefined;
  const isBlank = (v: unknown) => v === "" && (type !== "string" || SUBSTRING_OPS.includes(operator));
  if (value === undefined || value === null || isBlank(value)) return "missingValue";
  if (arity === "one") return isOne(type, operator, value) ? undefined : "invalidValue";
  if (!Array.isArray(value)) return "invalidValue";
  if (value.every(isBlank)) return "missingValue"; // also an empty list
  if (arity === "two" && value.length !== 2) return "invalidValue";
  return value.every((v) => isOne(type, operator, v)) ? undefined : "invalidValue";
}

/** `schema` is absent inside an elemmatch: there the types the conditions declare are used. */
function walkGroup(
  node: unknown,
  schema: Map<string, FieldSchema> | undefined,
  options: Required<Pick<ValidateOptions, "allowNestedGroups" | "minChildren">> &
    Pick<ValidateOptions, "operators">,
  errors: ValidateError[],
): void {
  if (!isRecord(node) || node.kind !== "group") {
    errors.push({ code: "notAGroup", nodeId: isRecord(node) ? (node.id as string | undefined) : undefined });
    return;
  }
  const nodeId = typeof node.id === "string" ? node.id : undefined;
  if (!LOGIC_OPS.includes(node.logic as LogicOp)) {
    errors.push({ nodeId, code: "invalidLogic" });
  }
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length < options.minChildren) {
    errors.push({ nodeId, code: "emptyGroup" });
  }
  for (const child of children) {
    if (isRecord(child) && child.kind === "group") {
      if (!options.allowNestedGroups) {
        errors.push({ nodeId: child.id as string | undefined, code: "nestedGroupNotAllowed" });
        continue;
      }
      walkGroup(child, schema, options, errors);
    } else {
      walkCondition(child, schema, options, errors);
    }
  }
}

function walkCondition(
  node: unknown,
  schema: Map<string, FieldSchema> | undefined,
  options: Parameters<typeof walkGroup>[2],
  errors: ValidateError[],
): void {
  if (!isRecord(node) || node.kind !== "condition") {
    errors.push({ code: "invalidNode", nodeId: isRecord(node) ? (node.id as string | undefined) : undefined });
    return;
  }
  const nodeId = typeof node.id === "string" ? node.id : undefined;
  const field = typeof node.field === "string" ? node.field : undefined;
  const operator = typeof node.operator === "string" ? node.operator : undefined;
  const path = field;

  if (!field || !operator) {
    errors.push({ nodeId, path, code: "invalidNode" });
    return;
  }

  const fieldSchema = schema?.get(field);
  if (schema && !fieldSchema?.include) {
    errors.push({ nodeId, path, code: "unknownField" });
    return; // no schema → the remaining checks can't be trusted
  }

  const dataType = fieldSchema?.dataType ?? node.dataType;
  const elementType = fieldSchema?.elementType ?? node.elementType;
  if (!FIELD_TYPES.includes(dataType) || (dataType === "array" && elementType && !ELEMENT_TYPES.includes(elementType))) {
    errors.push({ nodeId, path, code: "invalidNode" });
    return;
  }

  const allowlist = options.operators?.[dataType as FieldType];
  if (allowlist && !allowlist.includes(operator)) {
    errors.push({ nodeId, path, code: "operatorNotAllowed" });
  }

  if (node.dataType !== dataType) {
    errors.push({ nodeId, path, code: "dataTypeMismatch" });
    return; // the operator and value were chosen for another type
  }

  // Array conditions must carry elementType, or the engine throws at match time
  // and the failure is swallowed into `uncoverable` (see issue #266).
  if (dataType === "array" && (!node.elementType || node.elementType !== elementType)) {
    errors.push({ nodeId, path, code: node.elementType ? "elementTypeMismatch" : "missingElementType" });
    return;
  }

  if (!hasOperator(operator, dataType as string, elementType as string | undefined)) {
    errors.push({ nodeId, path, code: "unknownOperator" });
    return;
  }

  if (operator === "elemmatch") {
    // DECISION: the inner conditions use element-relative paths (`sku`, `qty`) that a
    // flat `FieldSchema[]` does not list, so their fields are not looked up. Everything
    // else is checked. The engines refuse an empty inner group whatever `minChildren` is.
    if (!isRecord(node.filters)) errors.push({ nodeId, path, code: "emptyGroup" });
    else walkGroup(node.filters, undefined, { ...options, minChildren: Math.max(1, options.minChildren) }, errors);
    return;
  }

  // Only mongo and es-query take a plain value for an array of objects; they check it themselves.
  if (dataType === "array" && elementType === "object") {
    if (arityOf(operator) !== "none" && (node.value === undefined || node.value === null)) {
      errors.push({ nodeId, path, code: "missingValue" });
    }
    return;
  }
  const code = valueError((dataType === "array" ? elementType : dataType) as string, operator, node.value);
  if (code) errors.push({ nodeId, path, code });
}

/**
 * Validate a candidate `BuilderGroup` against a field-schema allowlist before
 * persisting or evaluating it. A field with `include: false` counts as unknown.
 * It does not know which engine will run the tree: pass `options.operators` for that. Reports **per-node** errors (`nodeId`/`path`) so
 * a UI can highlight the offending row. This is the write-time flip side of the
 * evaluation-time silent failure in issue #266. See issue #278.
 */
export function validateTree(
  tree: unknown,
  schema: FieldSchema[],
  options: ValidateOptions = {},
): ValidateResult {
  const errors: ValidateError[] = [];
  const schemaMap = new Map(schema.map((f) => [f.path, f]));
  walkGroup(
    tree,
    schemaMap,
    {
      allowNestedGroups: options.allowNestedGroups ?? true,
      minChildren: options.minChildren ?? 1,
      operators: options.operators,
    },
    errors,
  );
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, tree: tree as BuilderGroup };
}
