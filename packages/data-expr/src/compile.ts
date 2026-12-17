import jsonata from 'jsonata';
import { DataExprError } from './errors';
import type { CompiledExpr, ExprOptions } from './types';

const DEFAULT_TIMEOUT_MS = 1000;
const DEFAULT_MAX_DEPTH = 100;

// jsonata treats NaN and 0 as "no limit", which would silently switch a guard off.
function assertPositive(name: string, value: number): void {
  if (typeof value !== 'number' || !(value > 0)) {
    throw new RangeError(`[data-expr] ${name} must be a positive number (Infinity turns it off)`);
  }
}

/**
 * Parse an expression once and return a reusable evaluator. Each evaluate()
 * call gets its own timeout/depth budget, so calls may overlap.
 * Throws DataExprError(kind 'compile') synchronously on a malformed expression,
 * and RangeError on a `timeoutMs` / `maxDepth` that is not a positive number.
 */
export function compile(expression: string, options: ExprOptions = {}): CompiledExpr {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxDepth = DEFAULT_MAX_DEPTH,
    strict = false,
    onUndefined,
    regexEngine,
  } = options;
  assertPositive('timeoutMs', timeoutMs);
  assertPositive('maxDepth', maxDepth);

  let parsed: jsonata.Expression;
  try {
    parsed = jsonata(expression, {
      timeout: timeoutMs,
      stack: maxDepth,
      RegexEngine: regexEngine,
    });
  } catch (cause) {
    throw new DataExprError(
      'compile',
      expression,
      `invalid expression: ${(cause as Error).message}`,
      { cause },
    );
  }

  return {
    async evaluate(data: unknown): Promise<unknown> {
      let result: unknown;
      try {
        result = (await parsed.evaluate(data)) as unknown;
        // jsonata 2.x tags multi-element result arrays with an enumerable
        // `sequence: true` own property; strip it so consumers get plain arrays.
        if (Array.isArray(result) && Object.prototype.hasOwnProperty.call(result, 'sequence')) {
          Reflect.deleteProperty(result, 'sequence');
        }
      } catch (cause) {
        const { code } = cause as { code?: string };
        if (code === 'D1011') {
          throw new DataExprError('depth', expression, `max evaluation depth ${maxDepth} exceeded`, { cause });
        }
        if (code === 'D1012') {
          throw new DataExprError('timeout', expression, `evaluation timed out after ${timeoutMs}ms`, { cause });
        }
        throw new DataExprError(
          'evaluate',
          expression,
          `evaluation failed: ${(cause as Error).message}`,
          { cause },
        );
      }
      if (result === undefined) {
        onUndefined?.(expression);
        if (strict) {
          throw new DataExprError('undefined', expression, 'expression evaluated to undefined');
        }
      }
      return result;
    },
  };
}

/** One-shot convenience (compile + evaluate). Not for hot paths — prefer compile(). */
export async function evaluate(
  expression: string,
  data: unknown,
  options?: ExprOptions,
): Promise<unknown> {
  return compile(expression, options).evaluate(data);
}
