import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  bool,
  effectiveBooleanValue,
  isExpressionError,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-logical-and
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionLogicalAnd extends ExpressionFunctionBase {
  public constructor() {
    super({
      arity: 2,
      operator: SparqlOperator.LOGICAL_AND,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const [ leftExpr, rightExpr ] = args;
        const left = effectiveBooleanValue(await exprEval.evaluatorExpressionEvaluation(leftExpr, mapping));
        if (left === false) {
          return bool(false);
        }
        const right = effectiveBooleanValue(await exprEval.evaluatorExpressionEvaluation(rightExpr, mapping));
        if (right === false) {
          return bool(false);
        }
        if (isExpressionError(right)) {
          return right;
        }
        return isExpressionError(left) ? left : bool(true);
      },
    });
  }
}
