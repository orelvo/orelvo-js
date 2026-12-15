import { pathEdges } from "./path-edges";
import { normalizeFlow, type FlowDoc, type FlowEdge, type FlowNode, type FlowNodeType } from "./schema";

export interface ProjectOptions {
  /** 要保留的「中間節點」型別;start/end 永遠保留,不受此參數影響。 */
  keep: FlowNodeType[];
}

/** 縮線新邊 id:label 併入以保住 yes/no 平行邊的唯一性。 */
function contractedId(source: string, target: string, label?: string): string {
  return label ? `proj-${source}-${target}-${label}` : `proj-${source}-${target}`;
}

/** 節點型別過濾投影:移除不在 keep 集合的中間節點,其入邊×出邊自動「縮線」接起。 */
export function projectFlow(input: FlowDoc, options: ProjectOptions): FlowDoc {
  const doc = normalizeFlow(input);
  const keep = new Set<FlowNodeType>(["start", "end", ...options.keep]);
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const isKept = (id: string): boolean => {
    const n = nodeById.get(id);
    return n !== undefined && keep.has(n.type);
  };

  // 含 node.timeout 的虛擬邊:被移除節點的逾時路徑也要能縮線接到後面的保留節點。
  const outgoing = new Map<string, FlowEdge[]>();
  for (const e of pathEdges(doc)) {
    const list = outgoing.get(e.source);
    if (list) list.push(e);
    else outgoing.set(e.source, [e]);
  }

  const edges: FlowEdge[] = [];
  const seen = new Set<string>(); // (source, target, label) 去重

  // 第一輪:保留節點→保留節點的原始邊一律原樣保留,並登記 key,優先於任何縮線邊。
  for (const e of doc.edges) {
    if (!isKept(e.source) || !isKept(e.target)) continue;
    const key = `${e.source}|${e.target}|${e.label ?? ""}`;
    seen.add(key);
    edges.push({ ...e }); // 原樣保留(含 trigger/condition)
  }

  // 第二輪:只從「以被移除節點為目標的保留節點出邊」出發,沿被移除節點 DFS,收所有可達的保留節點,
  // 產生縮線邊;對已存在的 key(不論來自原始邊或先前縮線邊)去重。
  for (const first of doc.edges) {
    if (!isKept(first.source) || isKept(first.target)) continue;
    const stack: FlowEdge[] = [first];
    const visited = new Set<string>(); // 防被移除節點間的環
    while (stack.length > 0) {
      const edge = stack.pop()!;
      if (isKept(edge.target)) {
        if (first.source === edge.target) continue; // 自環丟棄
        const key = `${first.source}|${edge.target}|${first.label ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({
          id: contractedId(first.source, edge.target, first.label),
          source: first.source,
          target: edge.target,
          ...(first.sourceHandle !== undefined ? { sourceHandle: first.sourceHandle } : {}),
          ...(first.label !== undefined ? { label: first.label } : {}),
        });
      } else if (!visited.has(edge.target)) {
        visited.add(edge.target);
        for (const next of outgoing.get(edge.target) ?? []) stack.push(next);
      }
    }
  }

  // 保留節點的 timeout 若指向被移除節點,沿被移除節點往後找第一個保留節點(找不到就拿掉 timeout)。
  const keptTimeoutTarget = (from: string): string | undefined => {
    const stack = [from];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (isKept(id)) return id;
      if (visited.has(id)) continue;
      visited.add(id);
      for (const e of [...(outgoing.get(id) ?? [])].reverse()) stack.push(e.target); // reverse:依原始順序先探
    }
    return undefined;
  };
  const projectNode = (n: FlowNode): FlowNode => {
    if (!n.timeout || isKept(n.timeout.target)) return { ...n };
    const { timeout, ...rest } = n;
    const target = keptTimeoutTarget(timeout.target);
    return target ? { ...rest, timeout: { ...timeout, target } } : rest;
  };

  return {
    version: 1,
    nodes: doc.nodes.filter((n) => keep.has(n.type)).map(projectNode),
    edges,
  };
}
