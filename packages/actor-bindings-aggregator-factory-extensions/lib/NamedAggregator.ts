import { isSkippedByAggregates } from '@comunica/bus-bindings-aggregator-factory';
import type { ExpressionError, IBindingsAggregator, IExpressionEvaluator, IExtensionAggregator } from '@comunica/types';
import { bindingsToString } from '@comunica/utils-bindings-factory';
import {
  ExtensionFunctionError,
  isExpressionError,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import { termToString } from 'rdf-string';

/**
 * Aggregates bindings with an extension aggregate.
 * Evaluates the arguments of the aggregate call, handles DISTINCT and errors like the built-in aggregates do,
 * and puts the evaluated arguments into the extension aggregator.
 * Expression errors leave the result unbound, and are reported as warnings to help debugging,
 * while errors that the extension aggregator throws fail the query.
 * TODO(next major): extend AggregateEvaluator instead, once it supports lists of arguments.
 */
export class NamedAggregator implements IBindingsAggregator {
  private readonly putArguments = new Set<string>();
  private errorOccurred = false;

  public constructor(
    private readonly name: string,
    private readonly evaluators: IExpressionEvaluator[],
    private readonly distinct: boolean,
    private readonly aggregator: IExtensionAggregator,
    private readonly logWarn: (message: string, data?: () => any) => void,
  ) {}

  public async putBindings(bindings: RDF.Bindings): Promise<void> {
    if (this.errorOccurred) {
      return;
    }
    const args = valuesOrExpressionError(
      await Promise.all(this.evaluators.map(evaluator => evaluator.evaluate(bindings))),
    );
    if (this.errorOccurred || isSkippedByAggregates(args)) {
      return;
    }
    const error = isExpressionError(args) ? args : await this.putDistinctArguments(args);
    if (isExpressionError(error)) {
      this.errorOccurred = true;
      this.logWarn(
        `Error occurred while aggregating with extension aggregate ${this.name}.`,
        () => ({ error: error.message, bindings: bindingsToString(bindings) }),
      );
    }
  }

  /**
   * Put the evaluated arguments into the extension aggregator, unless the aggregate is DISTINCT
   * and these arguments have been put before.
   * @param args The evaluated arguments.
   * @return Nothing, or the expression error that the extension aggregator returned.
   */
  private async putDistinctArguments(args: RDF.Term[]): Promise<void | ExpressionError> {
    if (this.distinct) {
      const key = JSON.stringify(args.map(arg => termToString(arg)));
      if (this.putArguments.has(key)) {
        return;
      }
      this.putArguments.add(key);
    }
    try {
      return await this.aggregator.put(args);
    } catch (error: unknown) {
      throw new ExtensionFunctionError(this.name, error);
    }
  }

  public async result(): Promise<RDF.Term | undefined> {
    if (this.errorOccurred) {
      return undefined;
    }
    let result: RDF.Term | undefined | ExpressionError;
    try {
      result = await this.aggregator.result();
    } catch (error: unknown) {
      throw new ExtensionFunctionError(this.name, error);
    }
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
