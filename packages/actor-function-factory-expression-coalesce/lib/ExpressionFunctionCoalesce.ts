import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  CoalesceError,
  isExpressionError,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-coalesce
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionCoalesce extends ExpressionFunctionBase {
  public constructor() {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.COALESCE,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        let errors: ExpressionError[] | undefined;
        for (const expr of args) {
          const result = exprEval.evaluateDirectly?.(expr, mapping) ??
            await exprEval.evaluatorExpressionEvaluation(expr, mapping);
          if (!isExpressionError(result)) {
            return result;
          }
          errors ??= [];
          errors.push(result);
        }
        return new CoalesceError(errors ?? []);
      },
    });
  }
}
