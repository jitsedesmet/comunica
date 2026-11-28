import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { AsyncExtensionFunction, ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  ExtensionFunctionError,
  isExpressionError,
  TermTransformer,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';

interface NamedExtensionArgs {
  operator: string;
  functionDefinition: AsyncExtensionFunction;
}

export class NamedExtension extends ExpressionFunctionBase {
  public constructor({ operator, functionDefinition }: NamedExtensionArgs) {
    super({
      arity: Number.POSITIVE_INFINITY,
      operator,
      apply: async({ args, exprEval, mapping }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const evaluatedArgs = valuesOrExpressionError(await Promise.all(args.map(arg =>
          exprEval.evaluatorExpressionEvaluation(arg, mapping))));
        if (isExpressionError(evaluatedArgs)) {
          return evaluatedArgs;
        }
        try {
          return new TermTransformer(exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider))
            .transformRDFTermUnsafe(
              await functionDefinition(evaluatedArgs.map(term =>
                term.toRDF(exprEval.context.getSafe(KeysInitQuery.dataFactory)))),
            );
        } catch (error: unknown) {
          throw new ExtensionFunctionError(this.operator, error);
        }
      },
    });
  }
}
