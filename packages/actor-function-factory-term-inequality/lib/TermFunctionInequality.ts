import type { ITermFunction } from '@comunica/bus-function-factory';
import { TermFunctionBase } from '@comunica/bus-function-factory';
import {
  declare,
  negateBooleanLiteral,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

export class TermFunctionInequality extends TermFunctionBase {
  public constructor(private readonly equalityFunction: ITermFunction) {
    super({
      arity: 2,
      operator: SparqlOperator.NOT_EQUAL,
      overloads: declare(SparqlOperator.NOT_EQUAL)
        .set([ 'term', 'term' ], expressionEvaluator =>
          ([ first, second ]) =>
            negateBooleanLiteral(this.equalityFunction.applyOnTerms([ first, second ], expressionEvaluator)), false)
        .collect(),
    });
  }
}
