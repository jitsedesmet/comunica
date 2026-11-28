import type { ActorExpressionEvaluatorFactory } from '@comunica/bus-expression-evaluator-factory';
import { KeysInitQuery } from '@comunica/context-entries';
import { ActionContext } from '@comunica/core';
import type { ExpressionError, IActionContext } from '@comunica/types';
import type { Algebra } from '@comunica/utils-algebra';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import { isExpressionError } from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import { toAlgebra } from '@traqula/algebra-sparql-1-2';
import { Parser as SparqlParser } from '@traqula/parser-sparql-1-2';
import { DataFactory } from 'rdf-data-factory';
import { getMockEEActionContext, getMockEEFactory } from './helpers';

const DF = new DataFactory();
const BF = new BindingsFactory(DF);

export interface IGeneralEvaluationArg {
  bindings?: RDF.Bindings;
  expression: string;
  generalEvaluationConfig?: IActionContext;
  /**
   * The factory that will create the evaluator used for this evaluation.
   */
  exprEvalFactory?: ActorExpressionEvaluatorFactory;
  toAlgebraParse?: (query: string) => Algebra.Operation;
}

/**
 * Evaluate an expression that is expected to result in a term.
 * @param arg The expression and the configuration of its evaluation.
 * @return The resulting term, while expression errors reject.
 */
export async function generalEvaluate(arg: IGeneralEvaluationArg):
Promise<{ asyncResult: RDF.Term; syncResult?: RDF.Term }> {
  const bindings: RDF.Bindings = arg.bindings ? arg.bindings : BF.bindings();
  const asyncResult = await evaluateAsync(
    arg.expression,
    bindings,
    new ActionContext({
      [KeysInitQuery.queryTimestamp.name]: new Date(Date.now()),
      [KeysInitQuery.functionArgumentsCache.name]: {},
      [KeysInitQuery.dataFactory.name]: DF,
    }).merge(arg.generalEvaluationConfig ?? new ActionContext()),
    arg.exprEvalFactory,
    arg.toAlgebraParse,
  );
  if (isExpressionError(asyncResult)) {
    throw new Error(`Expected a term, but the expression errored: ${asyncResult.message}`);
  }
  return { asyncResult };
}

/**
 * Evaluate an expression that is expected to error.
 * @param arg The expression and the configuration of its evaluation.
 * @return The expression error that the evaluation returned, or the error it rejected with, if any.
 */
export async function generalErrorEvaluation(arg: IGeneralEvaluationArg):
Promise<{ asyncError: unknown } | undefined> {
  const bindings: RDF.Bindings = arg.bindings ? arg.bindings : BF.bindings();
  try {
    const result = await evaluateAsync(
      arg.expression,
      bindings,
      getMockEEActionContext(arg.generalEvaluationConfig),
      arg.exprEvalFactory,
      arg.toAlgebraParse,
    );
    return isExpressionError(result) ? { asyncError: result } : undefined;
  } catch (error: unknown) {
    return { asyncError: error };
  }
}

const parser = new SparqlParser();
function parse(query: string, toAlgebraParse?: (query: string) => Algebra.Operation): Algebra.BaseExpression {
  let sparqlQuery: Algebra.Project;
  if (toAlgebraParse === undefined) {
    const parsedSyntax = parser.parse(query);
    sparqlQuery = <Algebra.Project> toAlgebra(parsedSyntax);
  } else {
    sparqlQuery = <Algebra.Project> toAlgebraParse(query);
  }
  // Extract filter expression from complete query
  return (<Algebra.Filter> sparqlQuery.input).expression;
}

/**
 * Evaluate an expression in a query.
 * @param expr The query that contains the expression.
 * @param bindings The bindings to evaluate against.
 * @param actionContext The context of the evaluator.
 * @param exprEvalFactory The factory of the evaluator.
 * @param toAlgebraParse The parser of the query that contains the expression.
 * @return The evaluated term, or the expression error.
 */
async function evaluateAsync(
  expr: string,
  bindings: RDF.Bindings,
  actionContext: IActionContext,
  exprEvalFactory?: ActorExpressionEvaluatorFactory,
  toAlgebraParse?: (query: string) => Algebra.Operation,
): Promise<RDF.Term | ExpressionError> {
  const evaluator = await (exprEvalFactory ?? getMockEEFactory())
    // eslint-disable-next-line unicorn/no-useless-undefined
    .run({ algExpr: parse(expr, toAlgebraParse), context: actionContext }, undefined);
  return evaluator.evaluate(bindings);
}
