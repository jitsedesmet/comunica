import { ArgumentsAggregateEvaluator } from '@comunica/bus-bindings-aggregator-factory';
import type { ExpressionError, IExpressionEvaluator, IExtensionAggregator } from '@comunica/types';
import { bindingsToString } from '@comunica/utils-bindings-factory';
import {
  ExtensionFunctionError,
  isExpressionError,
  UnboundVariableError,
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

  /**
   * Evaluate the arguments of the aggregate, preferring an unbound variable error over the other errors,
   * so a solution for which any argument uses an unbound variable is skipped, whatever the order of the arguments.
   * @param bindings The solution to evaluate the arguments against.
   * @return The evaluated arguments, or the unbound variable error, or else the first error of evaluating them.
   */
  protected async evaluateArguments(bindings: RDF.Bindings): Promise<RDF.Term[] | ExpressionError> {
    const args = await Promise.all(this.evaluators.map(evaluator => evaluator.evaluate(bindings)));
    return args.find(arg => arg instanceof UnboundVariableError) ?? valuesOrExpressionError(args);
  }

  protected argumentsKey(args: RDF.Term[]): string {
    return JSON.stringify(args.map(arg => termToString(arg)));
  }

  protected async putArguments(args: RDF.Term[]): Promise<void | ExpressionError> {
    try {
      return await this.aggregator.put(args);
    } catch (error: unknown) {
      throw new ExtensionFunctionError(this.name, error);
    }
  }

  protected override handleError(error: ExpressionError, bindings: RDF.Bindings): void {
    this.logWarn(
      `Error occurred while aggregating with extension aggregate ${this.name}.`,
      () => ({ error: error.message, bindings: bindingsToString(bindings) }),
    );
  }

  protected async aggregateResult(): Promise<RDF.Term | undefined> {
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
