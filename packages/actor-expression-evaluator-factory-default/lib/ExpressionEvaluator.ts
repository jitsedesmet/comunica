import type { MediatorFunctionFactory } from '@comunica/bus-function-factory';
import type { MediatorQueryOperation } from '@comunica/bus-query-operation';
import { KeysInitQuery } from '@comunica/context-entries';
import type {
  Expression,
  ExpressionError,
  IActionContext,
  IExpressionEvaluator,
  TermExpression,
} from '@comunica/types';
import type { BindingsFactory } from '@comunica/utils-bindings-factory';
import { effectiveBooleanValue, isExpressionError } from '@comunica/utils-expression-evaluator';
import type * as RDF from '@rdfjs/types';
import { InternalEvaluator } from './InternalEvaluator';

export class ExpressionEvaluator implements IExpressionEvaluator {
  private readonly internalEvaluator: InternalEvaluator;
  public constructor(
    public readonly context: IActionContext,
    public readonly expr: Expression,
    public readonly mediatorFunctionFactory: MediatorFunctionFactory,
    public readonly mediatorQueryOperation: MediatorQueryOperation,
    public readonly bindingsFactory: BindingsFactory,
  ) {
    this.internalEvaluator =
      new InternalEvaluator(context, mediatorFunctionFactory, mediatorQueryOperation, bindingsFactory);
  }

  public async evaluate(mapping: RDF.Bindings): Promise<RDF.Term | ExpressionError> {
    const result = await this.internalEvaluator.evaluatorExpressionEvaluation(this.expr, mapping);
    return isExpressionError(result) ? result : result.toRDF(this.context.getSafe(KeysInitQuery.dataFactory));
  }

  public async evaluateAsEBV(mapping: RDF.Bindings): Promise<boolean | ExpressionError> {
    return effectiveBooleanValue(await this.internalEvaluator.evaluatorExpressionEvaluation(this.expr, mapping));
  }

  public evaluateAsEvaluatorExpression(mapping: RDF.Bindings): Promise<TermExpression | ExpressionError> {
    return this.evaluatorExpressionEvaluation(this.expr, mapping);
  }

  public evaluatorExpressionEvaluation(expr: Expression, mapping: RDF.Bindings):
  Promise<TermExpression | ExpressionError> {
    return this.internalEvaluator.evaluatorExpressionEvaluation(expr, mapping);
  }
}
