import type { ITermFunction } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator } from '@comunica/context-entries';
import type {
  IBindingsAggregator,
  IExpressionEvaluator,
  ISuperTypeProvider,
  ITermComparator,
} from '@comunica/types';
import * as Eval from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import * as RdfString from 'rdf-string';

/**
 * The base class of aggregators, which put the evaluated arguments of each solution into the aggregate.
 * Solutions for which an argument is unbound are skipped, as aggregates ignore them rather than leaving their result
 * unbound, DISTINCT aggregates put the same arguments only once,
 * and an expression error of evaluating or putting arguments leaves the result unbound.
 * Built-in aggregates take a single term (see {@link AggregateEvaluator}), and extension aggregates a list of terms.
 */
export abstract class ArgumentsAggregateEvaluator<Arguments> implements IBindingsAggregator {
  private errorOccurred = false;
  private readonly putArgumentKeys = new Set<string>();

  protected constructor(protected readonly distinct: boolean) {}

  /**
   * Evaluate the arguments of the aggregate.
   * @param bindings The solution to evaluate the arguments against.
   * @return The evaluated arguments, or the first error of evaluating them.
   */
  protected abstract evaluateArguments(bindings: RDF.Bindings): Promise<Arguments | Eval.ExpressionError>;

  /**
   * Identify the given arguments, as DISTINCT aggregates put the same arguments only once.
   * @param args The evaluated arguments.
   * @return The key of the arguments.
   */
  protected abstract argumentsKey(args: Arguments): string;

  /**
   * Put the evaluated arguments into the aggregate.
   * @param args The evaluated arguments.
   * @return Nothing, or the expression error if the arguments cannot be aggregated.
   */
  protected abstract putArguments(args: Arguments): void | Eval.ExpressionError | Promise<void | Eval.ExpressionError>;

  /**
   * Compute the result of the aggregate, after all solutions have been put without errors.
   * @return The result, or undefined to leave the result unbound.
   */
  protected abstract aggregateResult(): RDF.Term | undefined | Promise<RDF.Term | undefined>;

  /**
   * Handle the expression error that leaves the result unbound, which does nothing by default.
   * @param _error The expression error of evaluating or putting arguments.
   * @param _bindings The solution of the error.
   */
  protected handleError(_error: Eval.ExpressionError, _bindings: RDF.Bindings): void {
    // Errors only leave the result unbound by default.
  }

  public async putBindings(bindings: RDF.Bindings): Promise<void> {
    if (this.errorOccurred) {
      return;
    }
    const args = await this.evaluateArguments(bindings);
    if (this.errorOccurred || args instanceof Eval.UnboundVariableError) {
      return;
    }
    let error = Eval.isExpressionError(args) ? args : this.putDistinctArguments(args);
    if (error instanceof Promise) {
      error = await error;
    }
    if (Eval.isExpressionError(error)) {
      this.errorOccurred = true;
      this.handleError(error, bindings);
    }
  }

  /**
   * Put the evaluated arguments into the aggregate, unless the aggregate is DISTINCT and they have been put before.
   * @param args The evaluated arguments.
   * @return Nothing, or the expression error if the arguments cannot be aggregated.
   */
  private putDistinctArguments(args: Arguments): void | Eval.ExpressionError | Promise<void | Eval.ExpressionError> {
    if (this.distinct) {
      const key = this.argumentsKey(args);
      if (this.putArgumentKeys.has(key)) {
        return;
      }
      this.putArgumentKeys.add(key);
    }
    return this.putArguments(args);
  }

  public async result(): Promise<RDF.Term | undefined> {
    if (this.errorOccurred) {
      return undefined;
    }
    return this.aggregateResult();
  }
}

/**
 * The base class of the built-in aggregators, which take a single term.
 * A solution is skipped when its expression evaluates to an unbound variable error,
 * which for an expression with several erroring arguments depends on its first error,
 * so `SUM(?unbound + 1/0)` skips the solution while `SUM(1/0 + ?unbound)` leaves the result unbound.
 * NOTE: The wildcard count aggregator significantly differs from the others and overloads parts of this class.
 */
export abstract class AggregateEvaluator extends ArgumentsAggregateEvaluator<RDF.Term> {
  protected readonly superTypeProvider: ISuperTypeProvider;
  protected readonly termTransformer: Eval.TermTransformer;

  protected constructor(
    protected readonly evaluator: IExpressionEvaluator,
    distinct: boolean,
  ) {
    super(distinct);
    this.superTypeProvider = evaluator.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
    this.termTransformer = new Eval.TermTransformer(this.superTypeProvider);
  }

  /**
   * Aggregate the given term.
   * @param term The evaluated term.
   * @return Nothing, or the expression error if the term cannot be aggregated, which leaves the result unbound.
   */
  protected abstract putTerm(term: RDF.Term): void | Eval.ExpressionError;
  protected abstract termResult(): RDF.Term | undefined;

  /**
   * The result of aggregating no terms.
   * The spec makes set functions error on an empty set, unless explicitly mentioned otherwise like COUNT,
   * and aggregate errors leave the result unbound, so this is undefined by default.
   * @return The result of aggregating no terms, or undefined to leave the result unbound.
   */
  public emptyValueTerm(): RDF.Term | undefined {
    return undefined;
  }

  protected evaluateArguments(bindings: RDF.Bindings): Promise<RDF.Term | Eval.ExpressionError> {
    return this.evaluator.evaluate(bindings);
  }

  protected argumentsKey(term: RDF.Term): string {
    return RdfString.termToString(term);
  }

  protected putArguments(term: RDF.Term): void | Eval.ExpressionError {
    return this.putTerm(term);
  }

  protected aggregateResult(): RDF.Term | undefined {
    return this.termResult();
  }

  /**
   * Get the given term as a literal, as aggregates such as MIN and MAX only accept literals.
   * @param term The evaluated term.
   * @return The literal, or the expression error if the term is no literal.
   */
  protected termToLiteralOrError(term: RDF.Term): RDF.Literal | Eval.ExpressionError {
    if (term.termType !== 'Literal') {
      return new Eval.ExpressionError(`Term with value ${term.value} has type ${term.termType} and is not a literal`);
    }
    return term;
  }

  /**
   * Get the given term as a numeric literal, as aggregates such as SUM and AVG only accept numeric literals.
   * @param term The evaluated term.
   * @return The numeric literal, or the expression error if the term is no numeric literal,
   * or has an invalid lexical form.
   */
  protected termToNumericOrError(term: RDF.Term): Eval.NumericLiteral | Eval.ExpressionError {
    const literal = this.termToLiteralOrError(term);
    if (Eval.isExpressionError(literal)) {
      return literal;
    }
    if (!Eval.isSubTypeOf(literal.datatype.value, Eval.TypeAlias.SPARQL_NUMERIC, this.superTypeProvider)) {
      return new Eval.ExpressionError(
        `Term datatype ${literal.datatype.value} with value ${literal.value} is not a numeric literal`,
      );
    }
    const numeric = this.termTransformer.transformLiteral(literal);
    return Eval.isNonLexicalLiteral(numeric) ? new Eval.InvalidLexicalForm(literal) : <Eval.NumericLiteral> numeric;
  }

  /**
   * Add a term to a sum of numeric literals, as SUM and AVG do.
   * @param sum The sum so far, or undefined if no term has been added yet.
   * @param term The evaluated term.
   * @param additionFunction The addition of numeric literals.
   * @return The new sum, or the expression error if the term is no numeric literal or cannot be added.
   */
  protected addToSum(
    sum: Eval.NumericLiteral | undefined,
    term: RDF.Term,
    additionFunction: ITermFunction,
  ): Eval.NumericLiteral | Eval.ExpressionError {
    const numericTerm = this.termToNumericOrError(term);
    if (sum === undefined || Eval.isExpressionError(numericTerm)) {
      return numericTerm;
    }
    return <Eval.NumericLiteral | Eval.ExpressionError>
      additionFunction.applyOnTerms([ sum, numericTerm ], this.evaluator);
  }

  /**
   * Keep the most extreme literal, as MIN and MAX do.
   * @param extreme The most extreme literal so far, or undefined if no term has been aggregated yet.
   * @param term The evaluated term.
   * @param comparator The comparator that orders terms.
   * @param replacingOrder The order of the most extreme literal so far, compared to the term, that makes the term
   * the most extreme literal.
   * @return The new most extreme literal, or the expression error if the term is no literal.
   */
  protected mostExtremeLiteral(
    extreme: RDF.Literal | undefined,
    term: RDF.Term,
    comparator: ITermComparator,
    replacingOrder: -1 | 1,
  ): RDF.Literal | Eval.ExpressionError {
    const literal = this.termToLiteralOrError(term);
    if (Eval.isExpressionError(literal) || extreme === undefined) {
      return literal;
    }
    return comparator.orderTypes(extreme, literal) === replacingOrder ? literal : extreme;
  }
}
