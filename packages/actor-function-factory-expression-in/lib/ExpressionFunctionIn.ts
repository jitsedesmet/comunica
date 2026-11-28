import type { ITermFunction } from '@comunica/bus-function-factory';
import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import type { Expression, ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import type {
  BooleanLiteral,
} from '@comunica/utils-expression-evaluator';
import {
  bool,
  InError,
  isExpressionError,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-in
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionIn extends ExpressionFunctionBase {
  public constructor(private readonly equalityFunction: ITermFunction) {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.IN,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const [ leftExpr, ...remaining ] = args;
        const left = await exprEval.evaluatorExpressionEvaluation(leftExpr, mapping);
        if (isExpressionError(left)) {
          return left;
        }
        const results: (ExpressionError | false)[] = [];
        for (const expression of remaining) {
          const next = await exprEval.evaluatorExpressionEvaluation(expression, mapping);
          const equal = isExpressionError(next) ? next : this.equalityFunction.applyOnTerms([ left, next ], exprEval);
          if (isExpressionError(equal)) {
            results.push(equal);
          } else if ((<BooleanLiteral> equal).typedValue) {
            return bool(true);
          } else {
            results.push(false);
          }
        }
        return results.every(result => !result) ? bool(false) : new InError(results);
      },
    });
  }

  public override checkArity(args: Expression[]): boolean {
    return args.length > 0;
  }
}
