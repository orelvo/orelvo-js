import { describe, expect, it } from "vitest";

import { treeToFilterGroup } from "./compile";
import { ENGINE_IDS, getEngine } from "./engines";
import { runLiveMatch } from "./live-match";
import type { BuilderCondition, BuilderGroup, ElementType, FieldSchema, FieldType } from "./types";
import { validateTree } from "./validate";

const schema: FieldSchema[] = [
  { path: "title", dataType: "string", include: true, kind: "jsonb" },
  { path: "age", dataType: "numeric", include: true, kind: "column" },
  { path: "roles", dataType: "array", elementType: "string", include: true, kind: "jsonb" },
  { path: "items", dataType: "array", elementType: "object", include: true, kind: "jsonb" },
];

function group(children: BuilderGroup["children"]): BuilderGroup {
  return { kind: "group", id: "root", logic: "and", children };
}

describe("validateTree (issue #278)", () => {
  it("accepts a valid single-level tree", () => {
    const tree = group([
      { kind: "condition", id: "c1", field: "title", dataType: "string", operator: "contains", value: "eng" },
      { kind: "condition", id: "c2", field: "age", dataType: "numeric", operator: "gte", value: 18 },
    ]);
    const r = validateTree(tree, schema);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.tree).toBe(tree);
  });

  it("rejects an empty group (and-of-empty ≡ matches everyone)", () => {
    const r = validateTree(group([]), schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain("emptyGroup");
  });

  it("rejects an unknown field, reporting the offending nodeId", () => {
    const tree = group([
      { kind: "condition", id: "bad", field: "nope", dataType: "string", operator: "eq", value: "x" },
    ]);
    const r = validateTree(tree, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toEqual([{ nodeId: "bad", path: "nope", code: "unknownField" }]);
    }
  });

  it("rejects a dataType that disagrees with the field catalog", () => {
    const tree = group([
      { kind: "condition", id: "c", field: "age", dataType: "string", operator: "eq", value: "18" },
    ]);
    const r = validateTree(tree, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain("dataTypeMismatch");
  });

  it("rejects an array condition missing elementType (guards issue #266)", () => {
    const tree = group([
      { kind: "condition", id: "c", field: "roles", dataType: "array", operator: "eq", value: "admin" },
    ]);
    const r = validateTree(tree, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain("missingElementType");
  });

  it("rejects an operator outside the app allowlist", () => {
    const tree = group([
      { kind: "condition", id: "c", field: "title", dataType: "string", operator: "icontains", value: "x" },
    ]);
    const r = validateTree(tree, schema, { operators: { string: ["eq", "contains"] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain("operatorNotAllowed");
  });

  it("accepts an allowlisted operator", () => {
    const tree = group([
      { kind: "condition", id: "c", field: "title", dataType: "string", operator: "contains", value: "x" },
    ]);
    expect(validateTree(tree, schema, { operators: { string: ["eq", "contains"] } }).ok).toBe(true);
  });

  it("rejects a missing value for a value-bearing operator, but not for null-checks", () => {
    const missing = group([
      { kind: "condition", id: "c", field: "title", dataType: "string", operator: "contains" },
    ]);
    const r = validateTree(missing, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain("missingValue");

    const nullCheck = group([
      { kind: "condition", id: "c", field: "title", dataType: "string", operator: "isnull" },
    ]);
    expect(validateTree(nullCheck, schema).ok).toBe(true);
  });

  it("rejects nested groups when allowNestedGroups is false", () => {
    const tree = group([
      { kind: "group", id: "inner", logic: "or", children: [
        { kind: "condition", id: "c", field: "age", dataType: "numeric", operator: "gte", value: 1 },
      ] },
    ]);
    expect(validateTree(tree, schema, { allowNestedGroups: false }).ok).toBe(false);
    expect(validateTree(tree, schema).ok).toBe(true); // allowed by default
  });

  it("rejects a non-group root and non-object input", () => {
    expect(validateTree(null, schema).ok).toBe(false);
    expect(validateTree({ kind: "condition" }, schema).ok).toBe(false);
  });

  it("validates an elemmatch condition as a leaf and does NOT descend into its inner group", () => {
    // Inner conditions reference element-relative paths (sku/qty) absent from the
    // flat top-level schema; recursing would spuriously flag them. Pin: ok:true
    // even though the inner group would be "invalid" against this schema.
    const tree = group([
      {
        kind: "condition", id: "em", field: "items", dataType: "array", elementType: "object",
        operator: "elemmatch",
        filters: {
          kind: "group", id: "ig", logic: "and",
          children: [
            { kind: "condition", id: "s", field: "sku", dataType: "string", operator: "eq", value: "A" },
            { kind: "condition", id: "q", field: "qty", dataType: "numeric", operator: "gt", value: 1 },
          ],
        },
      },
    ]);
    expect(validateTree(tree, schema).ok).toBe(true);
  });

  it("collects errors from multiple offending nodes", () => {
    const tree = group([
      { kind: "condition", id: "a", field: "nope", dataType: "string", operator: "eq", value: "x" },
      { kind: "condition", id: "b", field: "roles", dataType: "array", operator: "eq", value: "admin" },
    ]);
    const r = validateTree(tree, schema);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const ids = r.errors.map((e) => e.nodeId);
      expect(ids).toContain("a");
      expect(ids).toContain("b");
    }
  });

  describe("rejects what an engine would refuse or misread", () => {
    const fields: FieldSchema[] = [
      ...schema,
      { path: "born", dataType: "date", include: true, kind: "jsonb" },
      { path: "active", dataType: "boolean", include: true, kind: "jsonb" },
      { path: "meta", dataType: "object", include: true, kind: "jsonb" },
      { path: "secret", dataType: "string", include: false, kind: "jsonb" },
    ];
    /** Codes for one condition; its types are taken from the schema unless given. */
    const codes = (c: Partial<BuilderCondition>, options?: Parameters<typeof validateTree>[2]): string[] => {
      const f = fields.find((x) => x.path === c.field);
      const node = { kind: "condition", id: "c", dataType: f?.dataType, elementType: f?.elementType, ...c } as BuilderCondition;
      const r = validateTree(group([node]), fields, options);
      if (r.ok) return [];
      expect(r.errors.every((e) => e.nodeId !== undefined)).toBe(true); // a UI can point at the row
      return r.errors.map((e) => e.code);
    };

    it("an operator no engine has for the field's type", () => {
      expect(codes({ field: "title", operator: "banana", value: "x" })).toEqual(["unknownOperator"]);
      expect(codes({ field: "active", operator: "gt", value: true })).toEqual(["unknownOperator"]);
      expect(codes({ field: "roles", operator: "elemmatch" })).toEqual(["unknownOperator"]);
    });

    it("a value of the wrong shape or type", () => {
      const bad: [string, string, unknown][] = [
        ["age", "range", 5],
        ["age", "range", [1]],
        ["age", "range", [1, 2, 3]],
        ["age", "range", [1, ""]],
        ["age", "eq", "abc"],
        ["age", "eq", "5"],
        ["age", "eq", NaN],
        ["age", "eq", [5]],
        ["age", "terms", 5],
        ["age", "terms", [1, "abc"]],
        ["title", "eq", 5],
        ["title", "contains", ["a", "b"]],
        ["born", "gt", "abc"],
        ["born", "gt", "2024-02-30"],
        ["born", "gt", 5],
        ["active", "eq", "true"],
        ["meta", "eq", "x"],
        ["meta", "contains", ["x"]],
        ["meta", "haskey", 5],
        ["meta", "hasanykey", [5]],
        ["roles", "containsall", "admin"],
      ];
      for (const [field, operator, value] of bad) {
        expect(codes({ field, operator, value }), `${field} ${operator} ${JSON.stringify(value)}`).toEqual(["invalidValue"]);
      }
    });

    it("a value left blank, which for a substring operator would match every row", () => {
      expect(codes({ field: "age", operator: "eq", value: "" })).toEqual(["missingValue"]);
      expect(codes({ field: "age", operator: "range", value: ["", ""] })).toEqual(["missingValue"]);
      expect(codes({ field: "title", operator: "terms", value: [] })).toEqual(["missingValue"]);
      expect(codes({ field: "title", operator: "contains", value: "" })).toEqual(["missingValue"]);
      expect(codes({ field: "title", operator: "eq", value: "" })).toEqual([]); // "is the empty string" is a real question
    });

    it("an elementType other than the field's", () => {
      expect(codes({ field: "roles", elementType: "numeric", operator: "eq", value: 5 })).toEqual(["elementTypeMismatch"]);
    });

    it("a field the schema excludes", () => {
      expect(codes({ field: "secret", operator: "eq", value: "x" })).toEqual(["unknownField"]);
    });

    it("an elemmatch without a usable inner group, checked by the types its conditions declare", () => {
      const inner = (children: unknown[]): BuilderGroup => ({ kind: "group", id: "ig", logic: "and", children } as BuilderGroup);
      const sku = { kind: "condition", id: "s", field: "sku", dataType: "string", operator: "eq", value: "A" };
      const elem = (filters?: BuilderGroup) => ({ field: "items", operator: "elemmatch", filters });
      expect(codes(elem())).toEqual(["emptyGroup"]);
      expect(codes(elem(inner([])))).toEqual(["emptyGroup"]);
      expect(codes(elem(inner([])), { minChildren: 0 })).toEqual(["emptyGroup"]);
      expect(codes(elem(inner([{ ...sku, field: "" }])))).toEqual(["invalidNode"]);
      expect(codes(elem(inner([{ ...sku, dataType: "wat" }])))).toEqual(["invalidNode"]);
      expect(codes(elem(inner([{ ...sku, dataType: "array" }])))).toEqual(["missingElementType"]);
      expect(codes(elem(inner([{ ...sku, dataType: "numeric", operator: "range", value: 5 }])))).toEqual(["invalidValue"]);
      expect(codes(elem(inner([sku])), { operators: { string: ["contains"] } })).toEqual(["operatorNotAllowed"]);
      expect(codes(elem(inner([sku])))).toEqual([]);
    });
  });

  it("accepts a not group with several children: the engines read it as not (a and b)", () => {
    const tree: BuilderGroup = { ...group([
      { kind: "condition", id: "a", field: "age", dataType: "numeric", operator: "gte", value: 1 },
      { kind: "condition", id: "b", field: "age", dataType: "numeric", operator: "lte", value: 2 },
    ]), logic: "not" };
    expect(validateTree(tree, schema).ok).toBe(true);
    expect(runLiveMatch([{ age: 0 }, { age: 1 }, { age: 3 }], tree).matched).toEqual([{ age: 0 }, { age: 3 }]);
  });

  it("whatever it accepts, every engine that offers the operator compiles", () => {
    const types: [FieldType, ElementType?][] = [
      ["string"], ["numeric"], ["date"], ["boolean"], ["object"],
      ["array", "string"], ["array", "numeric"], ["array", "date"], ["array", "boolean"],
    ];
    const values: unknown[] = [
      undefined, null, "", "x", "5", "2024-01-02", "2024-01", 5, NaN, Infinity, 1e21, true, "true", new Date(0), new Date("x"),
      [], ["x"], ["x", "y"], [5], [5, 6], [5, 6, 7], ["2024-01-02", "2024-01-03"], [true], [null], ["", ""], [5, ""], { a: 1 }, [{ a: 1 }],
    ];
    const refused: string[] = [];
    const accepted = new Set<string>();
    const offered = new Set<string>();
    for (const [dataType, elementType] of types) {
      const field: FieldSchema = { path: "f", dataType, elementType, include: true, kind: "jsonb" };
      for (const id of ENGINE_IDS) {
        for (const { op } of getEngine(id).operators(dataType, elementType)) {
          // es-query takes no object values, and nothing else is a value for an object field.
          if (id === "es-query" && dataType === "object" && !op.startsWith("is")) continue;
          const name = [id, dataType, elementType, op].join(" ");
          offered.add(name);
          for (const value of values) {
            const tree = group([{ kind: "condition", id: "c", field: "f", dataType, elementType, operator: op, value }]);
            if (!validateTree(tree, [field]).ok) continue;
            accepted.add(name);
            const live = runLiveMatch([{}], tree);
            const ok = id === "data-filter"
              ? !live.invalid && !live.uncoverable
              : getEngine(id).compile(treeToFilterGroup(tree), { fields: [field] }).ok;
            if (!ok) refused.push(`${name} ${JSON.stringify(value)}`);
          }
        }
      }
    }
    expect(refused).toEqual([]);
    expect([...offered].filter((name) => !accepted.has(name))).toEqual([]); // no operator is shut out
  });
});
