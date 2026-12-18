import { typeTransfer, type DataType } from "@orelvo/data-transform";

export const CONVERT_TYPES: DataType[] = ["string", "number", "integer", "boolean", "date", "any"];

export type ConvertResult =
  | { ok: true; output: string; runtimeType: string }
  | { ok: false; error: "nan" | "notInteger" | "notBoolean" | "invalidDate" };

const ERRORS = { number: "nan", integer: "notInteger", boolean: "notBoolean", date: "invalidDate" } as const;

export function convertType(input: string, type: DataType): ConvertResult {
  try {
    const result = typeTransfer(input, type);
    if (result instanceof Date) return { ok: true, output: result.toISOString(), runtimeType: "Date" };
    return { ok: true, output: String(result), runtimeType: typeof result };
  } catch (error) {
    // string and any never throw.
    if (type === "string" || type === "any") throw error;
    return { ok: false, error: ERRORS[type] };
  }
}
