import { outgoingEdges } from "./graph";
import { repeatedIds } from "./repeated-ids";
import { normalizeFlow, type FlowDoc } from "./schema";

export type FlowIssueCode =
  | "startCount"
  | "duplicateNodeId"
  | "duplicateEdgeId"
  | "unknownNode"
  | "outEdgeCount"
  | "missingHandle"
  | "duplicateHandle";

/** 一個結構問題;`nodeId`／`edgeId` 指出出問題的節點或邊。 */
export interface FlowIssue {
  code: FlowIssueCode;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export type FlowValidationResult = { ok: true } | { ok: false; issues: FlowIssue[] };

/**
 * 存檔/發佈前檢查:流程圖的結構能不能跑完。通過後 `startFlow`／`advance` 不會因為圖本身
 * 有問題而丟 `no-path` 或 `no-edge`(沒設 `timeout` 的節點收到 timeout 事件除外)。
 * 回報每一個問題;`edge.condition` 的內容交給 `validateFlowConditions`。
 */
export function validateFlow(input: FlowDoc): FlowValidationResult {
  const doc = normalizeFlow(input);
  const ids = new Set(doc.nodes.map((n) => n.id));
  const outgoing = outgoingEdges(doc);
  const issues: FlowIssue[] = [];

  const starts = doc.nodes.filter((n) => n.type === "start").length;
  if (starts !== 1) issues.push({ code: "startCount", message: `expected exactly one start node, got ${starts}` });
  for (const nodeId of repeatedIds(doc.nodes)) {
    issues.push({ code: "duplicateNodeId", nodeId, message: `duplicate node id: ${nodeId}` });
  }
  for (const edgeId of repeatedIds(doc.edges)) {
    issues.push({ code: "duplicateEdgeId", edgeId, message: `duplicate edge id: ${edgeId}` });
  }

  for (const node of doc.nodes) {
    const nodeId = node.id;
    if (node.timeout && !ids.has(node.timeout.target)) {
      issues.push({ code: "unknownNode", nodeId, message: `timeout of ${nodeId} points to a missing node: ${node.timeout.target}` });
    }
    if (node.type === "end") continue;
    const out = outgoing.get(nodeId) ?? [];
    if (node.type !== "condition") {
      if (out.length !== 1) {
        issues.push({ code: "outEdgeCount", nodeId, message: `expected exactly one out-edge from ${nodeId}, got ${out.length}` });
      }
      continue;
    }
    if (out.length === 0) issues.push({ code: "outEdgeCount", nodeId, message: `condition ${nodeId} has no out-edge` });
    const handles = new Set<string>();
    for (const { id: edgeId, sourceHandle } of out) {
      if (sourceHandle === undefined) {
        issues.push({ code: "missingHandle", edgeId, message: `edge ${edgeId} leaves condition ${nodeId} without a sourceHandle` });
      } else if (handles.has(sourceHandle)) {
        issues.push({ code: "duplicateHandle", edgeId, message: `condition ${nodeId} already has a branch "${sourceHandle}"` });
      } else {
        handles.add(sourceHandle);
      }
    }
  }

  for (const edge of doc.edges) {
    for (const end of new Set([edge.source, edge.target])) {
      if (!ids.has(end)) issues.push({ code: "unknownNode", edgeId: edge.id, message: `edge ${edge.id} refers to a missing node: ${end}` });
    }
  }
  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}
