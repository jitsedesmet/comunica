import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import { KeysInitQuery } from '@comunica/context-entries';
import type { ComunicaDataFactory, ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  bool,
  isExpressionError,
  SparqlOperator,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-sameTerm
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionSameTerm extends ExpressionFunctionBase {
  public constructor() {
    super({
      arity: 2,
      operator: SparqlOperator.SAME_TERM,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const dataFactory: ComunicaDataFactory = exprEval.context.getSafe(KeysInitQuery.dataFactory);
        const terms = valuesOrExpressionError(
          await Promise.all(args.map(arg => exprEval.evaluatorExpressionEvaluation(arg, mapping))),
        );
        if (isExpressionError(terms)) {
          return terms;
        }
        const [ left, right ] = terms;
        return bool(left.toRDF(dataFactory).equals(right.toRDF(dataFactory)));
      },
    });
  }
}
