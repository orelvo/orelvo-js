import { MarkerType, type Node as RFNode, type Edge as RFEdge } from "@xyflow/react";

import { normalizeFlow, type FlowDoc, type FlowNode, type FlowNodeType } from "@orelvo/flow-core";

export interface FlowNodeData {
  type: FlowNodeType;
  config?: unknown;
  label?: string;
  [key: string]: unknown;
}

/** 各節點型別的預設 config(內嵌既有工具 JSON 的初值)。 */
export function defaultConfig(type: FlowNodeType): unknown {
  switch (type) {
    case "form":
      return { version: 1, fields: [] }; // FormConfig
    case "action":
      return { kind: "notify", params: {} };
    default:
      return undefined; // condition 由 inspector 以 emptyGroup 延遲種子;start/end 無 config
  }
}

export function toReactFlow(input: FlowDoc): { nodes: RFNode[]; edges: RFEdge[] } {
  const doc = normalizeFlow(input); // 舊 trigger:"timeout" 邊 → node.timeout(不畫成邊)
  const nodes: RFNode[] = doc.nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: n.position,
    data: {
      type: n.type,
      config: n.config,
      ...(n.inputs !== undefined ? { inputs: n.inputs } : {}),
      ...(n.outputCollection !== undefined ? { outputCollection: n.outputCollection } : {}),
      ...(n.timeout !== undefined ? { timeout: n.timeout } : {}),
    } satisfies FlowNodeData,
  }));
  const edges: RFEdge[] = doc.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    label: e.label,
    type: "adaptive", // 顯示用:對齊吸直線、大角度弧線(不存回 FlowDoc)
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 }, // 方向箭頭(顯示用)
    ...(e.trigger !== undefined || e.condition !== undefined
      ? {
          data: {
            ...(e.trigger !== undefined ? { trigger: e.trigger } : {}),
            ...(e.condition !== undefined ? { condition: e.condition } : {}),
          },
        }
      : {}),
  }));
  return { nodes, edges };
}

export function toFlowDoc(nodes: RFNode[], edges: RFEdge[]): FlowDoc {
  return {
    version: 1,
    nodes: nodes.map((n) => {
      const data = n.data as FlowNodeData;
      return {
        id: n.id,
        type: data.type,
        position: n.position,
        config: data.config,
        ...(data.inputs !== undefined ? { inputs: data.inputs as string[] } : {}),
        ...(data.outputCollection !== undefined ? { outputCollection: data.outputCollection as boolean } : {}),
        ...(data.timeout !== undefined ? { timeout: data.timeout as FlowNode["timeout"] } : {}),
      };
    }),
    edges: edges.map((e) => {
      const eData = e.data as { trigger?: string; condition?: unknown } | undefined;
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? undefined,
        label: typeof e.label === "string" ? e.label : undefined,
        ...(eData?.trigger !== undefined ? { trigger: eData.trigger } : {}),
        ...(eData?.condition !== undefined ? { condition: eData.condition } : {}),
      };
    }),
  };
}

// 節點的近似佔位(含明顯間距,避免新節點彼此貼太近),用於找空位。
const SLOT_W = 260;
const SLOT_H = 160;

/** 回傳一個不與既有節點重疊的擺放位置(由左上往右、再往下掃)。 */
export function findFreePosition(existing: { x: number; y: number }[]): { x: number; y: number } {
  const X0 = 60;
  const Y0 = 60;
  const COLS = 4;
  const taken = (x: number, y: number) =>
    existing.some((p) => Math.abs(p.x - x) < SLOT_W && Math.abs(p.y - y) < SLOT_H);
  for (let row = 0; row < 100; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = X0 + col * SLOT_W;
      const y = Y0 + row * SLOT_H;
      if (!taken(x, y)) return { x, y };
    }
  }
  return { x: X0, y: Y0 };
}

/** 由既有 id 推導下一個同型別編號(純函式;只跟 `type-N` 格式的同型別 id 比,必不撞名)。 */
export function nextNodeId(type: FlowNodeType, existingIds: string[]): string {
  const re = new RegExp(`^${type}-(\\d+)$`);
  const max = existingIds.reduce((m, id) => {
    const g = re.exec(id);
    return g ? Math.max(m, Number(g[1])) : m;
  }, 0);
  return `${type}-${max + 1}`;
}

export function newNode(
  type: FlowNodeType,
  position: { x: number; y: number },
  existingIds: string[] = [],
): RFNode {
  return {
    id: nextNodeId(type, existingIds),
    type,
    position,
    data: { type, config: defaultConfig(type) } satisfies FlowNodeData,
  };
}
