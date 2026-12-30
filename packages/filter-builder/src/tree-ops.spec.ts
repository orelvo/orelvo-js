import { beforeEach, describe, expect, it } from "vitest";

import { addCondition, addGroup, emptyGroup, removeNode, setLogic, updateNode } from "./tree-ops";
import type { BuilderCondition, BuilderGroup } from "./types";

let counter = 0;
const id = () => `id-${counter++}`;

describe("tree-ops", () => {
  beforeEach(() => {
    counter = 0;
  });

  it("emptyGroup creates an and-group with no children", () => {
    const g = emptyGroup(id);
    expect(g.kind).toBe("group");
    expect(g.logic).toBe("and");
    expect(g.children).toEqual([]);
  });

  it("addCondition appends a blank condition to the target group", () => {
    const root = emptyGroup(id);
    const next = addCondition(root, root.id, id);
    expect(next.children).toHaveLength(1);
    expect((next.children[0] as BuilderCondition).kind).toBe("condition");
  });

  it("addGroup appends a nested group", () => {
    const root = emptyGroup(id);
    const next = addGroup(root, root.id, id);
    expect((next.children[0] as BuilderGroup).kind).toBe("group");
  });

  it("addCondition targets a nested group by id", () => {
    const base = emptyGroup(id);
    const root = addGroup(base, base.id, id);
    const nested = root.children[0] as BuilderGroup;
    const next = addCondition(root, nested.id, id);
    expect((next.children[0] as BuilderGroup).children).toHaveLength(1);
  });

  it("setLogic changes a group's logic immutably", () => {
    const root = emptyGroup(id);
    const next = setLogic(root, root.id, "or");
    expect(next.logic).toBe("or");
    expect(root.logic).toBe("and"); // original untouched
  });

  it("updateNode patches a condition by id", () => {
    let root = emptyGroup(id);
    root = addCondition(root, root.id, id);
    const cid = (root.children[0] as BuilderCondition).id;
    const next = updateNode(root, cid, { field: "age", dataType: "numeric", operator: "gt", value: 18 });
    expect(root.children[0]).not.toBe(next.children[0]); // immutable
    expect((next.children[0] as BuilderCondition).field).toBe("age");
  });

  describe("inside the inner group of an elemmatch", () => {
    const leaf = (cid: string): BuilderCondition => ({
      kind: "condition", id: cid, field: "sku", dataType: "string", operator: "eq", value: "a",
    });
    const elem = (cid: string, filters: BuilderGroup): BuilderCondition => ({
      kind: "condition", id: cid, field: "items", dataType: "array", elementType: "object", operator: "elemmatch", filters,
    });
    const inner = (gid: string, children: BuilderGroup["children"]): BuilderGroup => ({
      kind: "group", id: gid, logic: "and", children,
    });
    // root > elemmatch > "outer" > elemmatch > "deep" > leaf: an elemmatch in an elemmatch
    const root = inner("root", [elem("e1", inner("outer", [leaf("a"), elem("e2", inner("deep", [leaf("b")]))]))]);
    const outerOf = (g: BuilderGroup) => (g.children[0] as BuilderCondition).filters!;
    const deepOf = (g: BuilderGroup) => (outerOf(g).children[1] as BuilderCondition).filters!;

    it("updateNode, removeNode, addCondition, addGroup and setLogic reach it at any depth", () => {
      const before = JSON.stringify(root);
      expect(outerOf(updateNode(root, "a", { value: "z" })).children[0]).toMatchObject({ id: "a", value: "z" });
      expect(deepOf(updateNode(root, "b", { value: "z" })).children[0]).toMatchObject({ id: "b", value: "z" });
      expect(outerOf(removeNode(root, "a")).children.map((c) => c.id)).toEqual(["e2"]);
      expect(deepOf(removeNode(root, "b")).children).toEqual([]);
      expect(deepOf(addCondition(root, "deep", id)).children).toHaveLength(2);
      expect(outerOf(addGroup(root, "outer", id)).children[2]!.kind).toBe("group");
      expect(deepOf(setLogic(root, "deep", "or")).logic).toBe("or");
      expect(outerOf(setLogic(root, "deep", "or")).logic).toBe("and");
      expect(JSON.stringify(root)).toBe(before); // original untouched
    });

    it("updateNode on the elemmatch itself keeps its inner group", () => {
      const next = updateNode(root, "e1", { field: "lines" });
      expect(next.children[0]).toMatchObject({ id: "e1", field: "lines" });
      expect(outerOf(next).children).toHaveLength(2);
    });
  });

  it("removeNode deletes a child by id", () => {
    let root = emptyGroup(id);
    root = addCondition(root, root.id, id);
    const cid = (root.children[0] as BuilderCondition).id;
    expect(removeNode(root, cid).children).toHaveLength(0);
  });
});
