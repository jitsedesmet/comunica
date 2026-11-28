import type { Algebra } from '@comunica/utils-algebra';
import type * as RDF from '@rdfjs/types';
import type { LRUCache } from 'lru-cache';
import type { ComunicaDataFactory } from './ComunicaDataFactory';
import type { ExpressionError } from './ExpressionError';
import type { IActionContext } from './IActionContext';

export interface ITimeZoneRepresentation {
  // https://www.w3.org/TR/xpath-functions/#func-implicit-timezone
  // Type is a dayTimeDuration.
  // We use a separate dataType since it makes TS type modifications and JS object copying easier.
  zoneHours: number;
  zoneMinutes: number;
}

export interface IDateRepresentation extends Partial<ITimeZoneRepresentation> {
  year: number;
  month: number;
  day: number;
}

export interface ITimeRepresentation extends Partial<ITimeZoneRepresentation> {
  hours: number;
  minutes: number;
  seconds: number;
}

export interface IDayTimeDurationRepresentation {
  hours: number;
  minutes: number;
  seconds: number;
  day: number;
}

export interface IYearMonthDurationRepresentation {
  year: number;
  month: number;
}

export type IDurationRepresentation = IYearMonthDurationRepresentation & IDayTimeDurationRepresentation;
export type IDateTimeRepresentation = IDateRepresentation & ITimeRepresentation;
/**
 * The implementation of an extension function.
 * Return an {@link ExpressionError} to have the function call treated as a SPARQL error, for example so that `FILTER`
 * drops the bindings, while thrown errors are reported as an `ExtensionFunctionError` that fails the query.
 */
export type AsyncExtensionFunction = (args: RDF.Term[]) => Promise<RDF.Term | ExpressionError>;
export type AsyncExtensionFunctionCreator = (functionNamedNode: RDF.NamedNode) =>
Promise<AsyncExtensionFunction | undefined>;

/**
 * The aggregator of an extension aggregate for a single group.
 * An {@link ExpressionError} that it returns, or that evaluating the arguments of the aggregate call results in,
 * leaves the result unbound, while errors it throws are reported as an `ExtensionFunctionError` that fails the query.
 */
export interface IExtensionAggregator {
  /**
   * Adds the evaluated arguments of the aggregate call for a solution of the group.
   * Solutions for which an argument uses an unbound variable are skipped.
   * If the aggregate is called with DISTINCT, each distinct list of arguments is only put once.
   * @param args the evaluated arguments.
   * @return Nothing, or an expression error to leave the result unbound.
   */
  put: (args: RDF.Term[]) => void | ExpressionError | Promise<void | ExpressionError>;
  /**
   * The result of aggregating all arguments that have been put.
   * @return The result, or undefined or an expression error to leave the result unbound.
   */
  result: () => RDF.Term | undefined | ExpressionError | Promise<RDF.Term | undefined | ExpressionError>;
}
/**
 * Creates the aggregator of an extension aggregate for a single group.
 */
export type ExtensionAggregator = () => IExtensionAggregator;
/**
 * Returns the extension aggregate with the given IRI, or undefined if the IRI is no extension aggregate.
 * Unlike an `AsyncExtensionFunctionCreator`, this is synchronous,
 * as parsing a query requires knowing which function calls are aggregates.
 */
export type ExtensionAggregatorCreator = (aggregateNamedNode: RDF.NamedNode) => ExtensionAggregator | undefined;

/**
 * Resolves a SPARQL `EXISTS` or `NOT EXISTS` expression against the given bindings.
 *
 * The resolver receives the expression as it appears in the algebra, so it is responsible for both
 * materializing `expression.input` against the bindings (see `materializeOperation` in
 * `@comunica/utils-query-operation`) and for applying `expression.not`.
 * Return an {@link ExpressionError} to have the failure treated as a SPARQL error, for example so that
 * `FILTER` drops the bindings instead of failing the query.
 */
export type ExistenceResolver = (
  expression: Algebra.ExistenceExpression,
  mapping: RDF.Bindings,
) => Promise<boolean | ExpressionError>;

/**
 * The key 'term' is not included in these keys. Something that is just a term will map to number 0.
 */
export type GeneralSuperTypeDict = Record<string, number> & { __depth: number };
export type TypeCache = LRUCache<string, GeneralSuperTypeDict>;
export type SuperTypeCallback = (unknownType: string) => string;

export interface ISuperTypeProvider {
  cache: TypeCache;
  discoverer: SuperTypeCallback;
}

/**
 * An evaluator for RDF expressions.
 * Errors of the expression are returned as an {@link ExpressionError}, while other errors are rejected.
 */
export interface IExpressionEvaluator extends IInternalEvaluator {
  /**
   * Evaluates the provided bindings in terms of the context the evaluator was created.
   * @param mapping the RDF bindings to evaluate against.
   * @return The resulting term, or the error of the expression.
   */
  evaluate: (mapping: RDF.Bindings) => Promise<RDF.Term | ExpressionError>;

  /**
   * Evaluates the provided bindings in terms of the context the evaluator was created,
   * returning the effective boolean value.
   * @param mapping the RDF bindings to evaluate against.
   * @return The effective boolean value, or the error of the expression, which includes having no such value.
   */
  evaluateAsEBV: (mapping: RDF.Bindings) => Promise<boolean | ExpressionError>;

  /**
   * Evaluates the provided bindings in terms of the context the evaluator was created,
   * returning the internal representation of the resulting term.
   * @param mapping the RDF bindings to evaluate against.
   * @return The resulting term expression, or the error of the expression.
   */
  evaluateAsEvaluatorExpression: (mapping: RDF.Bindings) => Promise<TermExpression | ExpressionError>;
}

/**
 * Orders RDF terms.
 */
export interface ITermComparator {
  /**
   * Orders two RDF terms according to: https://www.w3.org/TR/sparql11-query/#modOrderBy
   * @param termA the first term
   * @param termB the second term
   */
  orderTypes: (termA: RDF.Term | undefined, termB: RDF.Term | undefined) => -1 | 0 | 1;
}

/**
 * Instances of this interface perform a specific aggregation of bindings.
 * You can put bindings and when all bindings have been put, request the result.
 */
export interface IBindingsAggregator {
  /**
   * Registers bindings to the aggregator. Each binding you put has the ability to change the aggregation result.
   * @param bindings the bindings to put.
   */
  putBindings: (bindings: RDF.Bindings) => Promise<void>;

  /**
   * Request the result term of aggregating the bindings you have put in the aggregator.
   */
  result: () => Promise<RDF.Term | undefined>;
}

export interface IInternalEvaluator {
  /**
   * Evaluate the given expression, returning an {@link ExpressionError} if the expression errors.
   * Other errors, such as programming errors, are rejected.
   * @param expr The expression to evaluate.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated term, or the error of the expression.
   */
  evaluatorExpressionEvaluation: (expr: Expression, mapping: RDF.Bindings) =>
  Promise<TermExpression | ExpressionError>;
  /**
   * Evaluate the given expression synchronously, which is possible for term or variable expressions.
   * @param expr The expression to evaluate.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated term, the error of the expression, or undefined if the expression must be evaluated
   * asynchronously.
   */
  evaluateDirectly?: (expr: Expression, mapping: RDF.Bindings) => TermExpression | ExpressionError | undefined;

  context: IActionContext;
}

export enum ExpressionType {
  Aggregate = 'aggregate',
  Existence = 'existence',
  Operator = 'operator',
  Term = 'term',
  Variable = 'variable',
}

// TODO: next/major - edit these to reflect the RDFJS capitalization (and general typings?)
export type TermType = 'namedNode' | 'literal' | 'blankNode' | 'quad' | 'defaultGraph';

export type TermExpression = IExpressionProps & {
  expressionType: ExpressionType.Term;
  termType: TermType;
  str: () => string;
  /**
   * Coerce this term to its effective boolean value: https://www.w3.org/TR/sparql11-query/#ebv
   * @return The effective boolean value, or the error for terms that have none.
   */
  coerceEBV: () => boolean | ExpressionError;
  toRDF: (dataFactory: ComunicaDataFactory) => RDF.Term;
};

export type Expression =
  AggregateExpression |
  ExistenceExpression |
  OperatorExpression |
  TermExpression |
  VariableExpression;

export interface IExpressionProps {
  expressionType: ExpressionType;
}

export type AggregateExpression = IExpressionProps & {
  expressionType: ExpressionType.Aggregate;
  name: string;
  expression: Algebra.AggregateExpression;
};

export type ExistenceExpression = IExpressionProps & {
  expressionType: ExpressionType.Existence;
  expression: Algebra.ExistenceExpression;
};

export type OperatorExpression = IExpressionProps & {
  expressionType: ExpressionType.Operator;
  name: string;
  args: Expression[];
  apply: FunctionApplication;
};

export type VariableExpression = IExpressionProps & {
  expressionType: ExpressionType.Variable;
  name: string;
};

/**
 * An implementation of a function on terms, which returns an {@link ExpressionError} on errors.
 */
export type SimpleApplication = (args: TermExpression[]) => TermExpression | ExpressionError;
export type SimpleApplicationTuple<T> = (args: T) => TermExpression | ExpressionError;

export type FunctionApplication = (evalContext: IEvalContext) => Promise<TermExpression | ExpressionError>;

export type ImplementationFunction = (expressionEvaluator: IInternalEvaluator) => SimpleApplication;
export type ImplementationFunctionTuple<T> = (expressionEvaluator: IInternalEvaluator) => SimpleApplicationTuple<T>;

export interface IFunctionArgumentsCacheObj {
  func?: ImplementationFunction;
  cache?: FunctionArgumentsCache;
}
export type FunctionArgumentsCache = Record<string, IFunctionArgumentsCacheObj>;

export interface IEvalContext {
  args: Expression[];
  mapping: RDF.Bindings;
  exprEval: IInternalEvaluator;
}
