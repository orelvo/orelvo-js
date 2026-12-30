import { z } from "zod";

import { repeatedIds } from "./repeated-ids";

export const flowNodeTypeSchema = z.enum(["start", "end", "form", "condition", "action"]);

export const flowNodeSchema = z.object({
  id: z.string().min(1),
  type: flowNodeTypeSchema,
  position: z.object({ x: z.number(), y: z.number() }),
  // 內嵌既有工具 JSON;Phase 1 以 unknown 透傳(深度驗證交給各編輯器)。
  config: z.unknown().optional(),
  // 預留(Phase 2 才執行,Phase 1 只存):
  inputs: z.array(z.string()).optional(),
  outputCollection: z.boolean().optional(),
  /**
   * 逾時逃逸路徑(form / action / condition 節點):收到 `{ type: "timeout" }` 時落到 `target`。
   * 它不是出邊 —— 出邊只放正常路徑,故 `options` / `decide` / `resolveHandle` 都看不到它(#317)。
   * 截止時間由消費端自己排程;引擎只負責路由。
   */
  timeout: z
    .object({
      target: z.string().min(1),
      label: z.string().optional(),
    })
    .optional(),
});

export const flowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  label: z.string().optional(),
  /**
   * 預留的邊觸發標記(例 `"onSubmit"`)。
   * @deprecated `trigger: "timeout"` 邊已棄用:載入時由 `normalizeFlow` 轉成來源節點的 `timeout` 設定(#317)。
   */
  trigger: z.string().optional(),
  condition: z.unknown().optional(),
});

const flowDocShape = z.object({
  version: z.literal(1),
  nodes: z.array(flowNodeSchema),
  edges: z.array(flowEdgeSchema),
});

export type FlowNodeType = z.infer<typeof flowNodeTypeSchema>;
export type FlowNode = z.infer<typeof flowNodeSchema>;
export type FlowEdge = z.infer<typeof flowEdgeSchema>;
export type FlowDoc = z.infer<typeof flowDocShape>;

/**
 * 向後相容:把舊版 `trigger: "timeout"` 邊搬成來源節點的 `timeout: { target, label }`,並移除該邊。
 * 同一節點有多條時取第一條(與舊 runtime 的 `find` 一致);節點已有 `timeout` 則以節點為準。
 * 沒有舊邊時原樣回傳同一個物件。
 */
export function normalizeFlow(doc: FlowDoc): FlowDoc {
  if (!doc.edges.some((e) => e.trigger === "timeout")) return doc;
  const timeouts = new Map<string, NonNullable<FlowNode["timeout"]>>();
  for (const e of doc.edges) {
    if (e.trigger !== "timeout" || timeouts.has(e.source)) continue;
    timeouts.set(e.source, { target: e.target, ...(e.label !== undefined ? { label: e.label } : {}) });
  }
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (n.timeout || !timeouts.has(n.id) ? n : { ...n, timeout: timeouts.get(n.id) })),
    edges: doc.edges.filter((e) => e.trigger !== "timeout"),
  };
}

/**
 * 解析 + 正規化(舊 timeout 邊 → 節點 `timeout`)。
 * 重複的節點 id 直接拒絕:邊指向哪一個沒有答案。其餘完整性問題(指向不存在的節點、
 * 缺出邊…)在編輯中的草稿很正常,這裡放行,發佈前用 `validateFlow` 檢查。
 */
export const flowDocSchema = flowDocShape
  .superRefine((doc, ctx) => {
    for (const id of repeatedIds(doc.nodes)) {
      ctx.addIssue({ code: "custom", path: ["nodes"], message: `duplicate node id: ${id}` });
    }
  })
  .transform(normalizeFlow);

/** 全新流程:一顆 start 節點。 */
export const emptyFlow = (): FlowDoc => ({
  version: 1,
  nodes: [{ id: "start", type: "start", position: { x: 0, y: 0 } }],
  edges: [],
});

export const parseFlow = (json: string): FlowDoc => flowDocSchema.parse(JSON.parse(json));

export const flowToJson = (doc: FlowDoc): string => JSON.stringify(doc, null, 2);
