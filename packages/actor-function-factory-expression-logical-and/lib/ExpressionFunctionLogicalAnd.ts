import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  evaluateLogicalConnective,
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
      apply: ({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> =>
        evaluateLogicalConnective(args, exprEval, mapping, false),
    });
  }
}
