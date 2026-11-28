import { ExpressionFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { AsyncExtensionFunction, ExpressionError, IEvalContext, TermExpression } from '@comunica/types';
import {
  callExtensionFunction,
  isExpressionError,
  mapUnlessExpressionError,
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
        const evaluation = ExpressionFunctionBase.evaluateArguments(args, exprEval, mapping);
        const evaluatedArgs = evaluation instanceof Promise ? valuesOrExpressionError(await evaluation) : evaluation;
        if (isExpressionError(evaluatedArgs)) {
          return evaluatedArgs;
        }
        const dataFactory = exprEval.context.getSafe(KeysInitQuery.dataFactory);
        return callExtensionFunction(this.operator, async() => mapUnlessExpressionError(
          await functionDefinition(evaluatedArgs.map(term => term.toRDF(dataFactory))),
          term => new TermTransformer(exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider))
            .transformRDFTermUnsafe(term),
        ));
      },
    });
  }
}
