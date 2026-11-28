import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  effectiveBooleanValue,
  evaluateArgument,
  isExpressionError,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-if
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionIf extends ExpressionFunctionBase {
  public constructor() {
    super({
      arity: 3,
      operator: SparqlOperator.IF,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const condition = effectiveBooleanValue(await evaluateArgument(args[0], exprEval, mapping));
        if (isExpressionError(condition)) {
          return condition;
        }
        return evaluateArgument(condition ? args[1] : args[2], exprEval, mapping);
      },
    });
  }
}
