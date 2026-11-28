import type { IBindingsAggregator, IExpressionEvaluator, IExtensionAggregator } from '@comunica/types';
import { bindingsToString } from '@comunica/utils-bindings-factory';
import { isExpressionError, UnboundVariableError, valuesOrExpressionError } from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import { termToString } from 'rdf-string';

/**
 * Aggregates bindings with an extension aggregate.
 * Evaluates the arguments of the aggregate call, handles DISTINCT and errors like the built-in aggregates do,
 * and puts the evaluated arguments into the extension aggregator.
 * Errors leave the result unbound, and are reported as warnings to help debugging.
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
    try {
      const args = valuesOrExpressionError(
        await Promise.all(this.evaluators.map(evaluator => evaluator.evaluate(bindings))),
      );
      // Like built-in aggregates, solutions that have no value for a variable of the arguments are skipped.
      if (this.errorOccurred || args instanceof UnboundVariableError) {
        return;
      }
      if (isExpressionError(args)) {
        this.markErrorOccurred(args.message, bindings);
        return;
      }
      if (this.distinct) {
        const key = JSON.stringify(args.map(arg => termToString(arg)));
        if (this.putArguments.has(key)) {
          return;
        }
        this.putArguments.add(key);
      }
      await this.aggregator.put(args);
    } catch (error: unknown) {
      this.markErrorOccurred(error, bindings);
    }
  }

  /**
   * Leave the result unbound because of an error, and report it as a warning.
   * @param error The message of the expression error, or the error that was thrown while aggregating.
   * @param bindings The bindings that were being aggregated.
   */
  private markErrorOccurred(error: unknown, bindings: RDF.Bindings): void {
    this.errorOccurred = true;
    this.logWarn(
      `Error occurred while aggregating with extension aggregate ${this.name}.`,
      () => ({ error, bindings: bindingsToString(bindings) }),
    );
  }

  public async result(): Promise<RDF.Term | undefined> {
    if (this.errorOccurred) {
      return undefined;
    }
    try {
      return await this.aggregator.result();
    } catch (error: unknown) {
      this.logWarn(`Error occurred while computing the result of extension aggregate ${this.name}.`, () => ({ error }));
      return undefined;
    }
  }
}
