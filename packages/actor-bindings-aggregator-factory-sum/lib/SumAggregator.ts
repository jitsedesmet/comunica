import { AggregateEvaluator } from '@comunica/bus-bindings-aggregator-factory';
import type { ITermFunction } from '@comunica/bus-function-factory';
import type { ComunicaDataFactory, ExpressionError, IExpressionEvaluator } from '@comunica/types';
import type { NumericLiteral } from '@comunica/utils-expression-evaluator';
import { isExpressionError, typedLiteral, TypeURL } from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';

type SumState = NumericLiteral;

export class SumAggregator extends AggregateEvaluator {
  private state: SumState | undefined = undefined;

  public constructor(
    evaluator: IExpressionEvaluator,
    distinct: boolean,
    private readonly dataFactory: ComunicaDataFactory,
    private readonly additionFunction: ITermFunction,
    throwError?: boolean,
  ) {
    super(evaluator, distinct, throwError);
  }

  public override emptyValueTerm(): RDF.Term {
    return typedLiteral('0', TypeURL.XSD_INTEGER);
  }

  public putTerm(term: RDF.Term): void | ExpressionError {
    const numericTerm = this.termToNumericOrError(term);
    if (isExpressionError(numericTerm)) {
      return numericTerm;
    }
    if (this.state === undefined) {
      this.state = numericTerm;
      return;
    }
    const sum = this.additionFunction.applyOnTerms([ this.state, numericTerm ], this.evaluator);
    if (isExpressionError(sum)) {
      return sum;
    }
    this.state = <NumericLiteral> sum;
  }

  public termResult(): RDF.Term | undefined {
    if (this.state === undefined) {
      return this.emptyValue();
    }
    return this.state.toRDF(this.dataFactory);
  }
}
