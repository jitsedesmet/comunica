import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysInitQuery } from '@comunica/context-entries';
import type { IInternalEvaluator } from '@comunica/types';
import {
  declare,
  ExpressionError,
  NamedNode,
  SparqlOperator,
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
    try {
      return new NamedNode(resolveRelativeIri(iri, exprEval.context.get(KeysInitQuery.baseIRI) ?? ''));
    } catch (error: unknown) {
      return new ExpressionError((<Error> error).message);
    }
  }
}
