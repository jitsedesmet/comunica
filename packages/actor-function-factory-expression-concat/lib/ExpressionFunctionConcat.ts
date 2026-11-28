import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import type {
  Literal,
  OverloadTree,
} from '@comunica/utils-expression-evaluator';
import {
  declare,
  dirLangString,
  InvalidArgumentTypes,
  isExpressionError,
  langString,
  SparqlOperator,
  string,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-concat
 */
export class ExpressionFunctionConcat extends ExpressionFunctionBase {
  public constructor() {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator: SparqlOperator.CONCAT,
      apply: async(context: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const { args, mapping, exprEval } = context;
        const terms = valuesOrExpressionError(
          await Promise.all(args.map(expr => exprEval.evaluatorExpressionEvaluation(expr, mapping))),
        );
        if (isExpressionError(terms)) {
          return terms;
        }
        const lits: Literal<string>[] = [];
        for (const term of terms) {
          const operation = ExpressionFunctionConcat.concatTree.search(
            [ term ],
            exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider),
            exprEval.context.getSafe(KeysInitQuery.functionArgumentsCache),
          );
          if (!operation) {
            return new InvalidArgumentTypes(args, SparqlOperator.CONCAT);
          }
          const lit = operation(exprEval)([ term ]);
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

  /**
   * This OverloadTree with the constant function will handle both type promotion and subtype-substitution
   */
  private static readonly concatTree: OverloadTree = declare(SparqlOperator.CONCAT).onStringly1(() => expr => expr)
    .collect();

  private static langAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.language === lits[0].language);
  }

  private static dirAllEqual(lits: Literal<string>[]): boolean {
    return lits.length > 0 && lits.every(lit => lit.direction === lits[0].direction);
  }
}
