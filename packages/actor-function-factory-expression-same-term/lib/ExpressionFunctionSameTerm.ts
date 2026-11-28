import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysInitQuery } from '@comunica/context-entries';
import {
  bool,
  declare,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-sameTerm
 * This function doesn't require type promotion or subtype-substitution, everything works on TermExpression
 */
export class ExpressionFunctionSameTerm extends TermFunctionBase {
  public constructor() {
    super({
      arity: 2,
      operator: SparqlOperator.SAME_TERM,
      overloads: declare(SparqlOperator.SAME_TERM)
        .set([ 'term', 'term' ], exprEval => ([ left, right ]) => {
          const dataFactory = exprEval.context.getSafe(KeysInitQuery.dataFactory);
          return bool(left.toRDF(dataFactory).equals(right.toRDF(dataFactory)));
        }, false)
        .collect(),
    });
  }
}
