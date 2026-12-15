import { normalizeFlow, type FlowDoc, type FlowEdge } from "./schema";

/**
 * 內部用(不從 index 匯出):正常出邊 + 每個 `node.timeout` 轉成的虛擬 `trigger: "timeout"` 邊
 * (id `${nodeId}:timeout`)。給需要「沿所有路徑走」的演算法用(graph 走訪、projection 縮線)。
 */
export function pathEdges(doc: FlowDoc): FlowEdge[] {
  const d = normalizeFlow(doc);
  const timeouts = d.nodes.flatMap((n): FlowEdge[] =>
    n.timeout
      ? [{ id: `${n.id}:timeout`, source: n.id, target: n.timeout.target, trigger: "timeout", ...(n.timeout.label !== undefined ? { label: n.timeout.label } : {}) }]
      : [],
  );
  return [...d.edges, ...timeouts];
}
