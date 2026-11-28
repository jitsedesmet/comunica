import { ArgumentsAggregateEvaluator } from '@comunica/bus-bindings-aggregator-factory';
import type { ExpressionError, IExpressionEvaluator, IExtensionAggregator } from '@comunica/types';
import { bindingsToString } from '@comunica/utils-bindings-factory';
import {
  callExtensionFunction,
  isExpressionError,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import { termToString } from 'rdf-string';

/**
 * Aggregates bindings with an extension aggregate, which takes a list of arguments.
 * Expression errors leave the result unbound, and are reported as warnings to help debugging,
 * while errors that the extension aggregator throws fail the query.
 */
export class NamedAggregator extends ArgumentsAggregateEvaluator<RDF.Term[]> {
  public constructor(
    private readonly name: string,
    private readonly evaluators: IExpressionEvaluator[],
    distinct: boolean,
    private readonly aggregator: IExtensionAggregator,
    private readonly logWarn: (message: string, data?: () => any) => void,
  ) {
    super(distinct);
  }

  protected async evaluateArguments(bindings: RDF.Bindings): Promise<RDF.Term[] | ExpressionError> {
    return valuesOrExpressionError(await Promise.all(this.evaluators.map(evaluator => evaluator.evaluate(bindings))));
  }

  protected argumentsKey(args: RDF.Term[]): string {
    return JSON.stringify(args.map(arg => termToString(arg)));
  }

  protected putArguments(args: RDF.Term[]): Promise<void | ExpressionError> {
    return callExtensionFunction(this.name, () => this.aggregator.put(args));
  }

  protected override handleError(error: ExpressionError, bindings: RDF.Bindings): void {
    this.logWarn(
      `Error occurred while aggregating with extension aggregate ${this.name}.`,
      () => ({ error: error.message, bindings: bindingsToString(bindings) }),
    );
  }

  protected async aggregateResult(): Promise<RDF.Term | undefined> {
    const result = await callExtensionFunction(this.name, () => this.aggregator.result());
    if (isExpressionError(result)) {
      this.logWarn(
        `Error occurred while computing the result of extension aggregate ${this.name}.`,
        () => ({ error: result.message }),
      );
      return undefined;
    }
    return result;
  }
}
