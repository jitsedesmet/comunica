import type { ITermFunction } from '@comunica/bus-function-factory';
import { TermFunctionBase } from '@comunica/bus-function-factory';
import type {
  NumericLiteral,
} from '@comunica/utils-expression-evaluator';
import {
  bool,
  declare,
  mapUnlessExpressionError,
  negateBooleanLiteral,
  nonLexicalComparisonHandler,
  SparqlOperator,
  TypeAlias,
} from '@comunica/utils-expression-evaluator';

export class TermFunctionLesserThanEqual extends TermFunctionBase {
  public constructor(
    // TODO: remove in next major, as it's unused
    private readonly equalityFunction: ITermFunction,
    private readonly lessThanFunction: ITermFunction,
  ) {
    super({
      arity: 2,
      operator: SparqlOperator.LTE,
      overloads: declare(SparqlOperator.LTE)
        // Special case for numbers as dictated in the spec: https://www.w3.org/TR/sparql11-query/#OperatorMapping
        // A case that wouldn't work with !(Y < X) is comparing NaN with NaN for example
        // Because both NaN < NaN and NaN = NaN would return false, which is the correct output
        // But !(Nan < NaN) would return true, which is incorrect
        .set(
          [ TypeAlias.SPARQL_NUMERIC, TypeAlias.SPARQL_NUMERIC ],
          exprEval => ([ left, right ]: NumericLiteral[]) => {
            const nonLexicalOrder = nonLexicalComparisonHandler(exprEval, left, right);
            if (nonLexicalOrder !== undefined) {
              return mapUnlessExpressionError(nonLexicalOrder, order => bool(order !== 1));
            }

            return bool(left.typedValue < right.typedValue || left.typedValue === right.typedValue);
          },
          false,
        )
        .set([ 'term', 'term' ], exprEval => ([ left, right ]) =>
          // X <= Y -> !(X > Y) -> !(Y < X)
          negateBooleanLiteral(this.lessThanFunction.applyOnTerms([ right, left ], exprEval)), false)
        .collect(),
    });
  }
}
