import type { IBindingsAggregator } from '@comunica/bus-bindings-aggregator-factory';
import { AggregateEvaluator } from '@comunica/bus-bindings-aggregator-factory';
import type { ITermFunction } from '@comunica/bus-function-factory';
import type { ComunicaDataFactory, IExpressionEvaluator } from '@comunica/types';
import * as Eval from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';

interface IAverageState {
  sum: Eval.NumericLiteral;
  count: number;
}

export class AverageAggregator extends AggregateEvaluator implements IBindingsAggregator {
  private state: IAverageState | undefined = undefined;

  public constructor(
    evaluator: IExpressionEvaluator,
    distinct: boolean,
    private readonly dataFactory: ComunicaDataFactory,
    private readonly additionFunction: ITermFunction,
    private readonly divisionFunction: ITermFunction,
  ) {
    super(evaluator, distinct);
  }

  public override emptyValueTerm(): RDF.Term {
    return Eval.typedLiteral('0', Eval.TypeURL.XSD_INTEGER);
  }

  public putTerm(term: RDF.Term): void | Eval.ExpressionError {
    const numericTerm = this.termToNumericOrError(term);
    if (Eval.isExpressionError(numericTerm)) {
      return numericTerm;
    }
    if (this.state === undefined) {
      this.state = { sum: numericTerm, count: 1 };
      return;
    }
    const sum = this.additionFunction.applyOnTerms([ this.state.sum, numericTerm ], this.evaluator);
    if (Eval.isExpressionError(sum)) {
      return sum;
    }
    this.state.sum = <Eval.NumericLiteral> sum;
    this.state.count++;
  }

  public termResult(): RDF.Term | undefined {
    if (this.state === undefined) {
      return this.emptyValueTerm();
    }
    const count = new Eval.IntegerLiteral(this.state.count);
    const average = this.divisionFunction.applyOnTerms([ this.state.sum, count ], this.evaluator);
    return Eval.isExpressionError(average) ? undefined : average.toRDF(this.dataFactory);
  }
}
