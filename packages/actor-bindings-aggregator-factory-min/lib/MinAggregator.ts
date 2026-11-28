import type { IBindingsAggregator } from '@comunica/bus-bindings-aggregator-factory';
import { AggregateEvaluator } from '@comunica/bus-bindings-aggregator-factory';
import type { ITermComparator } from '@comunica/bus-term-comparator-factory';
import type { ExpressionError, IExpressionEvaluator } from '@comunica/types';
import { isExpressionError } from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';

export class MinAggregator extends AggregateEvaluator implements IBindingsAggregator {
  private state: RDF.Term | undefined = undefined;

  public constructor(
    evaluator: IExpressionEvaluator,
    distinct: boolean,
    private readonly orderByEvaluator: ITermComparator,
    throwError?: boolean,
  ) {
    super(evaluator, distinct, throwError);
  }

  public putTerm(term: RDF.Term): void | ExpressionError {
    const literal = this.termToLiteralOrError(term);
    if (isExpressionError(literal)) {
      return literal;
    }
    if (this.state === undefined || this.orderByEvaluator.orderTypes(this.state, literal) === 1) {
      this.state = literal;
    }
  }

  public termResult(): RDF.Term | undefined {
    if (this.state === undefined) {
      return this.emptyValue();
    }
    return this.state;
  }
}
