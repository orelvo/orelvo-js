"use client";

import { Checkbox } from "@orelvo/web-ui/components/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orelvo/web-ui/components/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@orelvo/web-ui/components/tooltip";

import type { FieldSchema, FieldType } from "@orelvo/filter-builder";
import { dataTypeBadge } from "@orelvo/filter-builder-ui";

const TYPES: FieldType[] = ["string", "numeric", "date", "boolean", "object", "array"];

export interface MetadataStripLabels {
  include: string;
  type: string;
  /** a11y label for the column/jsonb toggle — only used when `showKind`. */
  kind?: string;
}

export function MetadataStrip({
  schema,
  onChange,
  labels,
  showKind = false,
}: {
  schema: FieldSchema[];
  onChange: (next: FieldSchema[]) => void;
  labels: MetadataStripLabels;
  /** Show a per-field column/jsonb toggle (pg-filter mixes both targets). */
  showKind?: boolean;
}) {
  function patch(path: string, p: Partial<FieldSchema>) {
    onChange(schema.map((f) => (f.path === path ? { ...f, ...p } : f)));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {schema.map((f) => (
        <div
          key={f.path}
          className={`flex h-8 ${showKind ? "w-[208px]" : "w-[168px]"} items-center gap-1.5 rounded-md border bg-card pr-1 pl-2`}
        >
          <Checkbox
            aria-label={`${labels.include} ${f.path}`}
            checked={f.include}
            onCheckedChange={(c) => patch(f.path, { include: c === true })}
          />
          {showKind ? (
            <button
              type="button"
              aria-label={`${labels.kind ?? "kind"} ${f.path}`}
              title={f.kind === "column" ? "column" : "jsonb"}
              onClick={() => patch(f.path, { kind: f.kind === "column" ? "jsonb" : "column" })}
              className={`h-[22px] shrink-0 rounded-md px-1.5 font-mono text-[10px] font-semibold leading-none ${
                f.kind === "column" ? "bg-signal/12 text-signal" : "bg-muted text-muted-foreground"
              }`}
            >
              {f.kind === "column" ? "col" : "json"}
            </button>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                {f.path}
              </span>
            </TooltipTrigger>
            <TooltipContent className="font-mono">{f.path}</TooltipContent>
          </Tooltip>
          <Select
            value={f.dataType}
            onValueChange={(v) => patch(f.path, { dataType: v as FieldType })}
          >
            <SelectTrigger
              size="sm"
              aria-label={`${labels.type} ${f.path}`}
              className={`h-[22px]! min-h-0 w-auto shrink-0 rounded-md border-0 px-2 py-0 font-mono text-[11px] font-semibold leading-none [&>svg]:hidden ${dataTypeBadge(f.dataType)}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((tp) => (
                <SelectItem key={tp} value={tp} className="text-xs">
                  {tp}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  );
}
