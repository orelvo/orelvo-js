import { describe, expect, it } from "vitest";

import type { FlowDoc } from "./schema";
import { projectFlow } from "./projection";
import { advance, startFlow } from "./runtime";

/** start → form → cond ─yes→ act1 → end / ─no→ act2 → end(內建範例的拓撲)。 */
const doc: FlowDoc = {
  version: 1,
  nodes: [
    { id: "start", type: "start", position: { x: 0, y: 0 } },
    { id: "form1", type: "form", position: { x: 200, y: 0 } },
    { id: "cond1", type: "condition", position: { x: 400, y: 0 } },
    { id: "act1", type: "action", position: { x: 600, y: -80 } },
    { id: "act2", type: "action", position: { x: 600, y: 80 } },
    { id: "end", type: "end", position: { x: 800, y: 0 } },
  ],
  edges: [
    { id: "e1", source: "start", target: "form1" },
    { id: "e2", source: "form1", target: "cond1", trigger: "onSubmit" },
    { id: "e3", source: "cond1", target: "act1", sourceHandle: "yes", label: "yes" },
    { id: "e4", source: "cond1", target: "act2", sourceHandle: "no", label: "no" },
    { id: "e5", source: "act1", target: "end" },
    { id: "e6", source: "act2", target: "end" },
  ],
};

describe("projectFlow", () => {
  it("keeps start/end regardless of the keep set", () => {
    const out = projectFlow(doc, { keep: [] });
    expect(out.nodes.map((n) => n.id)).toEqual(["start", "end"]);
  });

  it("filters actions and contracts edges, keeping yes/no as parallel labeled edges", () => {
    const out = projectFlow(doc, { keep: ["form", "condition"] });
    expect(out.nodes.map((n) => n.id)).toEqual(["start", "form1", "cond1", "end"]);
    const contracted = out.edges.filter((e) => e.source === "cond1" && e.target === "end");
    expect(contracted).toHaveLength(2); // yes/no 平行邊不被去重
    expect(contracted.map((e) => e.label).sort()).toEqual(["no", "yes"]);
    expect(contracted.map((e) => e.id).sort()).toEqual(["proj-cond1-end-no", "proj-cond1-end-yes"]);
    // 縮線邊沿用鏈上第一條邊的 sourceHandle
    expect(contracted.find((e) => e.label === "yes")?.sourceHandle).toBe("yes");
    // 縮線邊不沿用 trigger/condition
    expect(contracted.every((e) => e.trigger === undefined && e.condition === undefined)).toBe(true);
  });

  it("preserves untouched original edges with all fields", () => {
    const out = projectFlow(doc, { keep: ["form", "condition"] });
    expect(out.edges.find((e) => e.id === "e2")?.trigger).toBe("onSubmit");
  });

  it("contracts through chains of removed nodes", () => {
    const chain: FlowDoc = {
      version: 1,
      nodes: [
        { id: "s", type: "start", position: { x: 0, y: 0 } },
        { id: "a1", type: "action", position: { x: 100, y: 0 } },
        { id: "a2", type: "action", position: { x: 200, y: 0 } },
        { id: "e", type: "end", position: { x: 300, y: 0 } },
      ],
      edges: [
        { id: "c1", source: "s", target: "a1", label: "go" },
        { id: "c2", source: "a1", target: "a2" },
        { id: "c3", source: "a2", target: "e" },
      ],
    };
    const out = projectFlow(chain, { keep: [] });
    expect(out.edges).toHaveLength(1);
    expect(out.edges[0]).toMatchObject({ id: "proj-s-e-go", source: "s", target: "e", label: "go" });
  });

  it("dedupes identical (source, target, sourceHandle, label) and drops self-loops; survives cycles among removed nodes", () => {
    const loop: FlowDoc = {
      version: 1,
      nodes: [
        { id: "s", type: "start", position: { x: 0, y: 0 } },
        { id: "a1", type: "action", position: { x: 100, y: 0 } },
        { id: "a2", type: "action", position: { x: 200, y: 0 } },
        { id: "e", type: "end", position: { x: 300, y: 0 } },
      ],
      edges: [
        { id: "l1", source: "s", target: "a1" },
        { id: "l2", source: "a1", target: "a2" },
        { id: "l3", source: "a2", target: "a1" }, // 被移除節點間的環
        { id: "l4", source: "a1", target: "e" },
        { id: "l5", source: "a2", target: "e" },
      ],
    };
    const out = projectFlow(loop, { keep: [] });
    // 兩條路徑 s→…→e 都無 label → 去重成一條;不會無窮迴圈
    expect(out.edges).toHaveLength(1);
    expect(out.edges[0]).toMatchObject({ source: "s", target: "e" });
  });

  it("preserves an original kept→kept edge over a contracted duplicate with the same (source, target, sourceHandle, label)", () => {
    const withDirect: FlowDoc = {
      version: 1,
      nodes: [
        { id: "start", type: "start", position: { x: 0, y: 0 } },
        { id: "cond", type: "condition", position: { x: 200, y: 0 } },
        { id: "act1", type: "action", position: { x: 400, y: 0 } },
        { id: "end", type: "end", position: { x: 600, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "start", target: "cond" },
        { id: "e3", source: "cond", target: "act1", sourceHandle: "yes", label: "yes" },
        { id: "e5", source: "act1", target: "end" },
        // 直接原始邊放在最後,確保收縮邊會先佔用同一 key
        { id: "direct", source: "cond", target: "end", sourceHandle: "yes", label: "yes", trigger: "onX" },
      ],
    };
    const out = projectFlow(withDirect, { keep: ["condition"] });
    const condToEnd = out.edges.filter((e) => e.source === "cond" && e.target === "end" && e.label === "yes");
    expect(condToEnd).toHaveLength(1); // 不應同時保留原始邊與收縮邊的重複
    expect(condToEnd[0]?.id).toBe("direct");
    expect(condToEnd[0]?.trigger).toBe("onX");
  });

  it("keeps node.timeout, retargeting it past removed nodes (or dropping it when nothing kept is reachable)", () => {
    const withTimeout: FlowDoc = {
      ...doc,
      nodes: doc.nodes.map((n) =>
        n.id === "form1" ? { ...n, timeout: { target: "act1", label: "late" } } : n.id === "cond1" ? { ...n, timeout: { target: "cond1" } } : n,
      ),
    };
    const out = projectFlow(withTimeout, { keep: ["form", "condition"] });
    expect(out.nodes.find((n) => n.id === "form1")?.timeout).toEqual({ target: "end", label: "late" });
    expect(out.nodes.find((n) => n.id === "cond1")?.timeout).toEqual({ target: "cond1" });
    const ghost = projectFlow({ ...doc, nodes: doc.nodes.map((n) => (n.id === "form1" ? { ...n, timeout: { target: "ghost" } } : n)) }, { keep: ["form"] });
    expect(ghost.nodes.find((n) => n.id === "form1")?.timeout).toBeUndefined();
  });

  describe("a removed node whose timeout leads to a kept node is contracted (like main)", () => {
    const at = { x: 0, y: 0 };
    const nodes: FlowDoc["nodes"] = [
      { id: "s", type: "start", position: at },
      { id: "f", type: "form", position: at },
      { id: "c", type: "condition", position: at },
      { id: "esc", type: "condition", position: at },
      { id: "e", type: "end", position: at },
    ];
    const rest: FlowDoc["edges"] = [
      { id: "3", source: "c", target: "e" },
      { id: "4", source: "esc", target: "e" },
    ];
    const legacy: FlowDoc = {
      version: 1,
      nodes,
      edges: [
        { id: "1", source: "s", target: "f" },
        { id: "2", source: "f", target: "c" },
        { id: "t", source: "f", target: "esc", trigger: "timeout" },
        ...rest,
      ],
    };
    const nodeLevel: FlowDoc = {
      version: 1,
      nodes: nodes.map((n) => (n.id === "f" ? { ...n, timeout: { target: "esc" } } : n)),
      edges: [{ id: "1", source: "s", target: "f" }, { id: "2", source: "f", target: "c" }, ...rest],
    };
    for (const [name, d] of [["legacy edge", legacy], ["node-level", nodeLevel]] as const) {
      it(name, () => {
        const out = projectFlow(d, { keep: ["condition"] });
        expect(out.edges.map((e) => `${e.source}>${e.target}`)).toEqual(["c>e", "esc>e", "s>esc", "s>c"]);
      });
    }
  });

  describe("branches told apart by sourceHandle only", () => {
    const at = { x: 0, y: 0 };
    const branches = (yes: Partial<FlowDoc["edges"][number]>, no: Partial<FlowDoc["edges"][number]>): FlowDoc => ({
      version: 1,
      nodes: [
        { id: "s", type: "start", position: at },
        { id: "c", type: "condition", position: at },
        { id: "a1", type: "action", position: at },
        { id: "a2", type: "action", position: at },
        { id: "e", type: "end", position: at },
      ],
      edges: [
        { id: "1", source: "s", target: "c" },
        { id: "2", source: "c", target: "a1", ...yes },
        { id: "3", source: "c", target: "a2", ...no },
        { id: "4", source: "a1", target: "e" },
        { id: "5", source: "a2", target: "e" },
      ],
    });

    it("keeps every branch, and the projected flow still runs down each", () => {
      const out = projectFlow(branches({ sourceHandle: "yes" }, { sourceHandle: "no" }), { keep: ["condition"] });
      expect(out.edges.map((e) => e.id)).toEqual(["1", "proj-c-e-yes", "proj-c-e-no"]);
      const state = startFlow(out);
      expect(state.options).toEqual(["yes", "no"]);
      expect(advance(out, state, { type: "decide", handle: "no" })).toMatchObject({ at: "e", status: "done" });
    });

    it("keeps a branch whose target is also reached by an unprojected one", () => {
      const doc = branches({ sourceHandle: "yes" }, { sourceHandle: "no", target: "e" });
      expect(startFlow(projectFlow(doc, { keep: ["condition"] })).options?.sort()).toEqual(["no", "yes"]);
    });

    it("gives every edge its own id, also when two branches share a label", () => {
      const out = projectFlow(branches({ sourceHandle: "yes", label: "next" }, { sourceHandle: "no", label: "next" }), { keep: ["condition"] });
      expect(out.edges.map((e) => e.sourceHandle)).toEqual([undefined, "yes", "no"]);
      expect(new Set(out.edges.map((e) => e.id)).size).toBe(3);
    });
  });

  it("does not mutate the input doc", () => {
    const snapshot = JSON.stringify(doc);
    projectFlow(doc, { keep: [] });
    expect(JSON.stringify(doc)).toBe(snapshot);
  });
});
