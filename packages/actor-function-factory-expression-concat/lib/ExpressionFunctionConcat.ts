import { ExpressionFunctionBase, TermFunctionBase } from '@comunica/bus-function-factory';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import type { Literal } from '@comunica/utils-expression-evaluator';
import {
  declare,
  dirLangString,
  isExpressionError,
  langString,
  SparqlOperator,
  string,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-concat
 */
export class ExpressionFunctionConcat extends ExpressionFunctionBase {
  /**
   * Accepts a single string literal, with type promotion and subtype substitution,
   * and returns it, or the error for other terms.
   */
  private static readonly stringArgument = new TermFunctionBase({
    arity: 1,
    operator: SparqlOperator.CONCAT,
    overloads: declare(SparqlOperator.CONCAT).onStringly1(() => expr => expr).collect(),
  });

  public constructor() {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.CONCAT,
      apply: async({ args, mapping, exprEval }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const terms = await ExpressionFunctionBase.evaluateArguments(args, exprEval, mapping);
        if (isExpressionError(terms)) {
          return terms;
        }
        const lits: Literal<string>[] = [];
        for (const term of terms) {
          const lit = ExpressionFunctionConcat.stringArgument.applyOnTerms([ term ], exprEval);
          if (isExpressionError(lit)) {
            return lit;
          }
          lits.push(<Literal<string>> lit);
        }
        const strings = lits.map(lit => lit.typedValue);
        const joined = strings.join('');
        const lang = ExpressionFunctionConcat.langAllEqual(lits) ? lits[0].language : undefined;
        const dir = ExpressionFunctionConcat.dirAllEqual(lits) ? lits[0].direction : undefined;
        return lang ? (dir ? dirLangString(joined, lang, dir) : langString(joined, lang)) : string(joined);
      },
    });
  }

  private static langAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.language === lits[0].language);
  }

  private static dirAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.direction === lits[0].direction);
  }
}
