export interface CompiledExpr {
  /**
   * Evaluate against a data object. Async (jsonata v2 returns a Promise).
   * Each call has its own budget, so calls on one instance may overlap.
   */
  evaluate(data: unknown): Promise<unknown>;
}

export interface ExprOptions {
  /**
   * Wall-clock budget per evaluate() call, in ms. Default 1000. Checked between
   * evaluation steps: it cannot interrupt one regex match or one built-in call.
   */
  timeoutMs?: number;
  /**
   * Evaluation-depth budget (recursion guard). Default 100. Counts the nesting
   * of the expression itself too: `a + b + c` is one level deeper than `a + b`.
   */
  maxDepth?: number;
  /** When true, an undefined result rejects (kind 'undefined') instead of resolving undefined. */
  strict?: boolean;
  /** Observability hook fired whenever a result is undefined. */
  onUndefined?: (expression: string) => void;
  /** RegExp replacement for every regex in the expression, e.g. a linear-time engine. */
  regexEngine?: RegExpConstructor;
}
