import { TermFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IInternalEvaluator, TermExpression } from '@comunica/types';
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
        .onString1(() => label => new BlankNode(new BlankNodeBindingsScoped(label.str())))
        .collect(),
    });
  }

  /**
   * Create a fresh blank node without a label, as the common BNODE() does, without searching an overload,
   * or else the blank node of the given label.
   * @param args The evaluated arguments.
   * @param exprEval The evaluator.
   * @return The blank node, or the error for a label that is no string literal.
   */
  public override applyOnTerms(args: TermExpression[], exprEval: IInternalEvaluator): TermExpression | ExpressionError {
    if (args.length === 0) {
      return new BlankNode(new BlankNodeBindingsScoped(`BNODE_${ExpressionFunctionBnode.bnodeCounter++}`));
    }
    return super.applyOnTerms(args, exprEval);
  }
}
