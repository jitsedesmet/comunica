import { TermFunctionBase } from '@comunica/bus-function-factory';
import { BlankNodeBindingsScoped } from '@comunica/utils-data-factory';
import {
  BlankNode,
  declare,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-bnode
 * id has to be distinct over all id's in dataset
 */
export class ExpressionFunctionBnode extends TermFunctionBase {
  /**
   * A counter that keeps track blank node generated through BNODE() SPARQL
   * expressions.
   */
  private static bnodeCounter = 0;

  public constructor() {
    super({
      arity: [ 0, 1 ],
      operator: SparqlOperator.BNODE,
      overloads: declare(SparqlOperator.BNODE)
        .set([], () => () =>
          new BlankNode(new BlankNodeBindingsScoped(`BNODE_${ExpressionFunctionBnode.bnodeCounter++}`)))
        .onString1(() => label => new BlankNode(new BlankNodeBindingsScoped(label.str())))
        .collect(),
    });
  }
}
