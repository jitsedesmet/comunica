import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysInitQuery } from '@comunica/context-entries';
import type { IInternalEvaluator } from '@comunica/types';
import type { ExpressionError } from '@comunica/utils-expression-evaluator';
import {
  declare,
  NamedNode,
  SparqlOperator,
  tryOrExpressionError,
} from '@comunica/utils-expression-evaluator';
import { resolve as resolveRelativeIri } from 'relative-to-absolute-iri';

/**
 * https://www.w3.org/TR/sparql11-query/#func-iri
 */
export class TermFunctionIri extends TermFunctionBase {
  public constructor() {
    super({
      arity: 1,
      operator: SparqlOperator.IRI,
      overloads: declare(SparqlOperator.IRI)
        .set([ 'namedNode' ], exprEval => ([ iri ]) => TermFunctionIri.resolve(iri.str(), exprEval))
        .onString1(exprEval => lit => TermFunctionIri.resolve(lit.str(), exprEval))
        .collect(),
    });
  }

  /**
   * Resolve an IRI against the base IRI of the query.
   * @param iri The possibly relative IRI.
   * @param exprEval The evaluator.
   * @return The resolved IRI, or the error for a relative IRI that cannot be resolved.
   */
  private static resolve(iri: string, exprEval: IInternalEvaluator): NamedNode | ExpressionError {
    return tryOrExpressionError(() =>
      new NamedNode(resolveRelativeIri(iri, exprEval.context.get(KeysInitQuery.baseIRI) ?? '')));
  }
}
