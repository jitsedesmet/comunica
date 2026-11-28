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
        const needle = exprEval.evaluateDirectly?.(args[0], mapping) ??
          await exprEval.evaluatorExpressionEvaluation(args[0], mapping);
        if (isExpressionError(needle)) {
          return needle;
        }
        // The result of comparing to each item, which is only kept once an item errors
        let results: (ExpressionError | false)[] | undefined;
        for (let index = 1; index < args.length; index++) {
          const item = exprEval.evaluateDirectly?.(args[index], mapping) ??
            await exprEval.evaluatorExpressionEvaluation(args[index], mapping);
          const equal = isExpressionError(item) ? item : this.equalityFunction.applyOnTerms([ needle, item ], exprEval);
          if (isExpressionError(equal)) {
            results ??= Array.from({ length: index - 1 }, () => false);
            results.push(equal);
          } else if ((<BooleanLiteral> equal).typedValue) {
            return bool(true);
          } else {
            results?.push(false);
          }
        }
        return results ? new InError(results) : bool(false);
      },
    });
  }

  public override checkArity(args: Expression[]): boolean {
    return args.length > 0;
  }
}
