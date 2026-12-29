import type { BuilderCondition, BuilderGroup, BuilderItem, LogicOp } from "./types";

type IdGen = () => string;

export function emptyGroup(id: IdGen): BuilderGroup {
  return { kind: "group", id: id(), logic: "and", children: [] };
}

function blankCondition(id: IdGen): BuilderCondition {
  return { kind: "condition", id: id(), field: "", dataType: "string", operator: "", value: "" };
}

// Apply `fn` to the group directly below `item`, if any: a nested group, or the inner group of an elemmatch.
function inItem(item: BuilderItem, fn: (group: BuilderGroup) => BuilderGroup): BuilderItem {
  if (item.kind === "group") return fn(item);
  return item.filters ? { ...item, filters: fn(item.filters) } : item;
}

// Append a child under the group whose id matches targetId (immutable).
function appendTo(group: BuilderGroup, targetId: string, child: BuilderItem): BuilderGroup {
  if (group.id === targetId) return { ...group, children: [...group.children, child] };
  return {
    ...group,
    children: group.children.map((c) => inItem(c, (g) => appendTo(g, targetId, child))),
  };
}

export function addCondition(group: BuilderGroup, targetId: string, id: IdGen): BuilderGroup {
  return appendTo(group, targetId, blankCondition(id));
}

export function addGroup(group: BuilderGroup, targetId: string, id: IdGen): BuilderGroup {
  return appendTo(group, targetId, emptyGroup(id));
}

export function setLogic(group: BuilderGroup, targetId: string, logic: LogicOp): BuilderGroup {
  if (group.id === targetId) return { ...group, logic };
  return {
    ...group,
    children: group.children.map((c) => inItem(c, (g) => setLogic(g, targetId, logic))),
  };
}

export function updateNode(
  group: BuilderGroup,
  targetId: string,
  patch: Omit<Partial<BuilderCondition>, "kind" | "id">,
): BuilderGroup {
  return {
    ...group,
    children: group.children.map((c) =>
      c.kind === "condition" && c.id === targetId
        ? { ...c, ...patch }
        : inItem(c, (g) => updateNode(g, targetId, patch)),
    ),
  };
}

export function removeNode(group: BuilderGroup, targetId: string): BuilderGroup {
  return {
    ...group,
    children: group.children
      .filter((c) => c.id !== targetId)
      .map((c) => inItem(c, (g) => removeNode(g, targetId))),
  };
}
