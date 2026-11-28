import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { ExpressionError, IInternalEvaluator, TermExpression } from '@comunica/types';
import type { Literal } from '@comunica/utils-expression-evaluator';
import {
  declare,
  dirLangString,
  isExpressionError,
  langString,
  SparqlOperator,
  string,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-concat
 */
export class ExpressionFunctionConcat extends TermFunctionBase {
  public constructor() {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.CONCAT,
      overloads: declare(SparqlOperator.CONCAT).onStringly1(() => lit => lit).collect(),
    });
  }

  /**
   * Concatenate the given string literals, keeping their language tag and direction if they all share them.
   * @param args The evaluated arguments.
   * @param exprEval The evaluator.
   * @return The concatenated string literal, or the first error of an argument that is no string literal.
   */
  public override applyOnTerms(args: TermExpression[], exprEval: IInternalEvaluator): TermExpression | ExpressionError {
    const superTypeProvider = exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
    const functionArgumentsCache = exprEval.context.getSafe(KeysInitQuery.functionArgumentsCache);
    const lits = valuesOrExpressionError(args.map(arg => <Literal<string> | ExpressionError>
      this.applyOverload([ arg ], exprEval, superTypeProvider, functionArgumentsCache)));
    if (isExpressionError(lits)) {
      return lits;
    }
    const joined = lits.map(lit => lit.typedValue).join('');
    const lang = ExpressionFunctionConcat.langAllEqual(lits) ? lits[0].language : undefined;
    const dir = ExpressionFunctionConcat.dirAllEqual(lits) ? lits[0].direction : undefined;
    return lang ? (dir ? dirLangString(joined, lang, dir) : langString(joined, lang)) : string(joined);
  }

  private static langAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.language === lits[0].language);
  }

  private static dirAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.direction === lits[0].direction);
  }
}
