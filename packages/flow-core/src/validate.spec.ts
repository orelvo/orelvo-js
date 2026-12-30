import { describe, expect, it } from "vitest";

import { nodeById, reachableNodes } from "./graph";
import { projectFlow } from "./projection";
import { advance, startFlow } from "./runtime";
import { emptyFlow, flowDocSchema, parseFlow, type FlowDoc, type FlowEdge, type FlowNode } from "./schema";
import { validateFlow } from "./validate";

const node = (id: string, type: FlowNode["type"], extra: Partial<FlowNode> = {}): FlowNode => ({
  id, type, position: { x: 0, y: 0 }, ...extra,
});
const edge = (id: string, source: string, target: string, sourceHandle?: string): FlowEdge => ({
  id, source, target, ...(sourceHandle !== undefined ? { sourceHandle } : {}),
});

/** start → form → condition ─yes→ action → end / ─no→ end */
const good: FlowDoc = {
  version: 1,
  nodes: [node("s", "start"), node("f", "form", { timeout: { target: "e" } }), node("c", "condition"), node("a", "action"), node("e", "end")],
  edges: [edge("1", "s", "f"), edge("2", "f", "c"), edge("3", "c", "a", "yes"), edge("4", "c", "e", "no"), edge("5", "a", "e")],
};
const issues = (doc: FlowDoc) => {
  const r = validateFlow(doc);
  return r.ok ? [] : r.issues.map(({ message, ...rest }) => (expect(message).not.toBe(""), rest));
};

describe("duplicate node ids", () => {
  // A form and an end share the id "n".
  const twice: FlowDoc = { version: 1, nodes: [node("s", "start"), node("n", "form"), node("n", "end")], edges: [edge("1", "s", "n")] };

  it("parseFlow and flowDocSchema refuse them, naming the id", () => {
    expect(() => parseFlow(JSON.stringify(twice))).toThrow(/duplicate node id: n/);
    expect(flowDocSchema.safeParse(twice).success).toBe(false);
  });

  it("in a doc that was never parsed, runtime, graph and projection use the same (first) node", () => {
    expect(startFlow(twice)).toMatchObject({ at: "n", awaiting: "submit" });
    expect(nodeById(twice).get("n")?.type).toBe("form");
    expect(reachableNodes(twice, "s").map((n) => n.type)).toEqual(["form"]);
    expect(projectFlow(twice, { keep: [] }).edges).toEqual([]); // the form is dropped, so nothing leads to it
  });

  it("validateFlow reports them", () => {
    expect(issues({ ...good, nodes: [...good.nodes, node("a", "end")] })).toEqual([{ code: "duplicateNodeId", nodeId: "a" }]);
  });
});

describe("validateFlow", () => {
  it("accepts a flow that can run, also in the old timeout-edge form", () => {
    expect(validateFlow(good)).toEqual({ ok: true });
    const legacy: FlowDoc = {
      ...good,
      nodes: good.nodes.map((n) => (n.id === "f" ? node("f", "form") : n)),
      edges: [...good.edges, { ...edge("t", "f", "e"), trigger: "timeout" }],
    };
    expect(validateFlow(legacy)).toEqual({ ok: true });
  });

  it("an unfinished draft still parses; validateFlow says what is missing", () => {
    expect(() => parseFlow(JSON.stringify(emptyFlow()))).not.toThrow();
    expect(issues(emptyFlow())).toEqual([{ code: "outEdgeCount", nodeId: "start" }]);
    expect(issues({ version: 1, nodes: [], edges: [] })).toEqual([{ code: "startCount" }]);
  });

  it("reports references to nodes that do not exist", () => {
    const doc: FlowDoc = {
      ...good,
      nodes: good.nodes.map((n) => (n.id === "f" ? { ...n, timeout: { target: "ghost" } } : n)),
      edges: good.edges.map((e) => (e.id === "4" ? { ...e, target: "ghost" } : e)),
    };
    expect(() => advance(doc, startFlow(doc), { type: "timeout" })).toThrow(/node not found: ghost/); // what it prevents
    expect(issues(doc)).toEqual([{ code: "unknownNode", nodeId: "f" }, { code: "unknownNode", edgeId: "4" }]);
    expect(issues({ ...good, edges: [...good.edges, edge("6", "ghost", "e")] })).toEqual([{ code: "unknownNode", edgeId: "6" }]);
  });

  it("reports a second start and a repeated edge id", () => {
    expect(issues({ ...good, nodes: [...good.nodes, node("s2", "start")], edges: [...good.edges, edge("6", "s2", "f")] })).toEqual([{ code: "startCount" }]);
    expect(issues({ ...good, edges: good.edges.map((e) => (e.id === "5" ? { ...e, id: "1" } : e)) })).toEqual([{ code: "duplicateEdgeId", edgeId: "1" }]);
  });

  it("reports a start, form or action without exactly one way out, and a condition with none", () => {
    expect(issues({ ...good, edges: good.edges.filter((e) => e.id !== "5") })).toEqual([{ code: "outEdgeCount", nodeId: "a" }]);
    expect(issues({ ...good, edges: [...good.edges, edge("6", "f", "e")] })).toEqual([{ code: "outEdgeCount", nodeId: "f" }]);
    expect(issues({ ...good, edges: good.edges.filter((e) => e.source !== "c") })).toEqual([{ code: "outEdgeCount", nodeId: "c" }]);
  });

  it("reports a branch that can never be taken: no handle, or a handle already used", () => {
    expect(issues({ ...good, edges: good.edges.map((e) => (e.id === "4" ? edge("4", "c", "e") : e)) })).toEqual([{ code: "missingHandle", edgeId: "4" }]);
    expect(issues({ ...good, edges: good.edges.map((e) => (e.id === "4" ? edge("4", "c", "e", "yes") : e)) })).toEqual([{ code: "duplicateHandle", edgeId: "4" }]);
  });
});
