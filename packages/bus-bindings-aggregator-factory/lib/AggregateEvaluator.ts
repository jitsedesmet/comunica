import { KeysExpressionEvaluator } from '@comunica/context-entries';
import type { IExpressionEvaluator, ISuperTypeProvider, ITermComparator, TermExpression } from '@comunica/types';
import * as Eval from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import * as RdfString from 'rdf-string';

/**
 * Check if an aggregate skips a solution because of the evaluation of its arguments,
 * as aggregates ignore solutions for which an argument is unbound, rather than leaving their result unbound.
 * @param evaluation The evaluated argument, or the first error of evaluating the arguments.
 * @return If the solution is skipped.
 */
export function isSkippedByAggregates(evaluation: unknown): boolean {
  return evaluation instanceof Eval.UnboundVariableError;
}

/**
 * This is the base class for all aggregators.
 * NOTE: The wildcard count aggregator significantly differs from the others and overloads parts of this class.
 * TODO(next major): In the extension aggregator (NamedAggregator) we basically have a copy of this AggregateEvaluator,
 *  but that one supports a list of arguments. Instead, we should generalize this class to a list of arguments,
 *  possibly empty, and to asynchronous putTerm and termResult.
 *  That way, the aggregator of extension aggregates (NamedAggregator) extend this abstract class instead of
 *  near-copying implementation.
 */
export abstract class AggregateEvaluator {
  private errorOccurred = false;

  protected readonly variableValues: Set<string>;

  protected readonly superTypeProvider: ISuperTypeProvider;
  protected readonly termTransformer: Eval.TermTransformer;

  protected constructor(
    protected readonly evaluator: IExpressionEvaluator,
    protected readonly distinct: boolean,
  ) {
    this.errorOccurred = false;
    this.superTypeProvider = evaluator.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
    this.termTransformer = new Eval.TermTransformer(this.superTypeProvider);

    this.variableValues = new Set();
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

  /**
   * Base implementation of putBindings, that evaluates to a term and then calls putTerm.
   * The WildcardCountAggregator will completely discard this implementation.
   * @param bindings
   */
  public async putBindings(bindings: RDF.Bindings): Promise<void> {
    if (this.errorOccurred) {
      return;
    }
    const term = await this.evaluator.evaluate(bindings);
    if (this.errorOccurred || isSkippedByAggregates(term)) {
      return;
    }
    if (Eval.isExpressionError(term) || Eval.isExpressionError(this.putDistinctTerm(term))) {
      this.errorOccurred = true;
    }
  }

  /**
   * Aggregate the given term, unless the aggregate is DISTINCT and the term has been aggregated before.
   * @param term The evaluated term.
   * @return Nothing, or the expression error if the term cannot be aggregated.
   */
  private putDistinctTerm(term: RDF.Term): void | Eval.ExpressionError {
    if (this.distinct) {
      const key = RdfString.termToString(term);
      if (this.variableValues.has(key)) {
        return;
      }
      this.variableValues.add(key);
    }
    return this.putTerm(term);
  }

  public async result(): Promise<RDF.Term | undefined> {
    if (this.errorOccurred) {
      return undefined;
    }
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
   * @return The numeric literal, or the expression error if the term is no numeric literal.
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
    return <Eval.NumericLiteral> this.termTransformer.transformLiteral(literal);
  }

  /**
   * Add a term to a sum of numeric literals, as SUM and AVG do.
   * @param sum The sum so far, or undefined if no term has been added yet.
   * @param term The evaluated term.
   * @param add The addition of two numeric literals.
   * @return The new sum, or the expression error if the term is no numeric literal or cannot be added.
   */
  protected addToSum(
    sum: Eval.NumericLiteral | undefined,
    term: RDF.Term,
    add: (left: Eval.NumericLiteral, right: Eval.NumericLiteral) => TermExpression | Eval.ExpressionError,
  ): Eval.NumericLiteral | Eval.ExpressionError {
    const numericTerm = this.termToNumericOrError(term);
    if (sum === undefined || Eval.isExpressionError(numericTerm)) {
      return numericTerm;
    }
    return <Eval.NumericLiteral | Eval.ExpressionError> add(sum, numericTerm);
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
