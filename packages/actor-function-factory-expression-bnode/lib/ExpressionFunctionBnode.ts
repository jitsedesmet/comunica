import { ExpressionFunctionBase, TermFunctionBase } from '@comunica/bus-function-factory';
import type { Expression, ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import { BlankNodeBindingsScoped } from '@comunica/utils-data-factory';
import {
  BlankNode,
  declare,
  isExpressionError,
  SparqlOperator,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-bnode
 * id has to be distinct over all id's in dataset
 */
export class ExpressionFunctionBnode extends ExpressionFunctionBase {
  /**
   * Accepts a single string literal, with type promotion and subtype substitution,
   * and returns it, or the error for other terms.
   */
  private static readonly labelArgument = new TermFunctionBase({
    arity: 1,
    operator: SparqlOperator.BNODE,
    overloads: declare(SparqlOperator.BNODE).onString1(() => arg => arg).collect(),
  });

  /**
   * A counter that keeps track blank node generated through BNODE() SPARQL
   * expressions.
   */
  private static bnodeCounter = 0;

  public constructor() {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.BNODE,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        if (args.length === 0) {
          return new BlankNode(new BlankNodeBindingsScoped(`BNODE_${ExpressionFunctionBnode.bnodeCounter++}`));
        }
        const terms = await ExpressionFunctionBase.evaluateArguments(args, exprEval, mapping);
        const label = isExpressionError(terms) ?
          terms :
          ExpressionFunctionBnode.labelArgument.applyOnTerms(terms, exprEval);
        return isExpressionError(label) ? label : new BlankNode(new BlankNodeBindingsScoped(label.str()));
      },
    });
  }

  public override checkArity(args: Expression[]): boolean {
    return args.length === 0 || args.length === 1;
  }
}
