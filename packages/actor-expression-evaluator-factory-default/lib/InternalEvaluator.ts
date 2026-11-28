import type { MediatorFunctionFactory } from '@comunica/bus-function-factory';
import type { MediatorQueryOperation } from '@comunica/bus-query-operation';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type {
  ComunicaDataFactory,
  ExistenceExpression,
  Expression,
  ExpressionError,
  IActionContext,
  OperatorExpression,
  TermExpression,
  VariableExpression,
} from '@comunica/types';
import { ExpressionType } from '@comunica/types';
import { AlgebraFactory } from '@comunica/utils-algebra';
import type { BindingsFactory } from '@comunica/utils-bindings-factory';
import * as Eval from '@comunica/utils-expression-evaluator';
import { getSafeBindings, groupRepeatedSubOperations, materializeOperation } from '@comunica/utils-query-operation';
import type * as RDF from '@rdfjs/types';
import { AlgebraTransformer } from './AlgebraTransformer';

/**
 * This class provides evaluation functionality to already transformed expressions.
 */
export class InternalEvaluator {
  public readonly transformer: AlgebraTransformer;

  public constructor(
    public readonly context: IActionContext,
    mediatorFunctionFactory: MediatorFunctionFactory,
    private readonly mediatorQueryOperation: MediatorQueryOperation,
    private readonly bindingsFactory: BindingsFactory,
  ) {
    this.transformer = new AlgebraTransformer(
      context,
      mediatorFunctionFactory,
    );
  }

  /**
   * Evaluate the given expression.
   * Expression errors thrown by functions or existence resolvers that do not return them yet are returned instead.
   * @param expr The expression to evaluate.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated term, or the error of the expression.
   */
  public async evaluatorExpressionEvaluation(expr: Expression, mapping: RDF.Bindings):
  Promise<TermExpression | ExpressionError> {
    // Only asynchronous evaluations are awaited, as every await delays the result.
    try {
      switch (expr.expressionType) {
        case ExpressionType.Term:
          return expr;
        case ExpressionType.Variable:
          return this.variable(expr, mapping);
        case ExpressionType.Operator:
          return await this.evalFunction(expr, mapping);
        case ExpressionType.Existence:
          return await this.evalExistence(expr, mapping);
        case ExpressionType.Aggregate:
          return this.evalAggregate();
      }
    } catch (error: unknown) {
      return Eval.rethrowUnlessExpressionError(error);
    }
  }

  public evaluateDirectly(expr: Expression, mapping: RDF.Bindings): TermExpression | ExpressionError | undefined {
    if (expr.expressionType === ExpressionType.Term) {
      return expr;
    }
    if (expr.expressionType === ExpressionType.Variable) {
      return this.variable(expr, mapping);
    }
    return undefined;
  }

  private variable(expr: VariableExpression, mapping: RDF.Bindings): Eval.Term | ExpressionError {
    const term = mapping.get(expr.name.slice(1));
    if (!term) {
      return new Eval.UnboundVariableError(expr.name, mapping);
    }
    return this.transformer.transformRDFTermUnsafe(term);
  }

  private evalFunction(expr: OperatorExpression, mapping: RDF.Bindings): Promise<TermExpression | ExpressionError> {
    return expr.apply({
      args: expr.args,
      mapping,
      exprEval: this,
    });
  }

  private async evalExistence(expr: ExistenceExpression, mapping: RDF.Bindings): Promise<Eval.Term | ExpressionError> {
    // A resolver takes over the whole expression, including its `not` flag, so nothing is materialized here.
    const existenceResolver = this.context.get(KeysExpressionEvaluator.existenceResolver);
    if (existenceResolver) {
      return Eval.mapUnlessExpressionError(
        await existenceResolver(expr.expression, mapping),
        exists => new Eval.BooleanLiteral(exists),
      );
    }

    const dataFactory: ComunicaDataFactory = this.context.getSafe(KeysInitQuery.dataFactory);
    const algebraFactory = new AlgebraFactory(dataFactory);
    const operation = materializeOperation(expr.expression.input, mapping, algebraFactory, this.bindingsFactory);

    // This expression is evaluated once per binding, so group those evaluations in the physical query
    // plan. Every evaluation of it reaches for the same group, and a filter with more than one
    // `EXISTS` keeps a group per expression, so nothing is remembered here.
    const context = groupRepeatedSubOperations(this.context, 'exists', undefined, expr.expression);

    const outputRaw = await this.mediatorQueryOperation.mediate({ operation, context });
    const output = getSafeBindings(outputRaw);

    return await new Promise<boolean>(
      (resolve, reject) => {
        output.bindingsStream.on('end', () => {
          resolve(false);
        });

        output.bindingsStream.on('error', reject);

        output.bindingsStream.on('data', () => {
          output.bindingsStream.close();
          resolve(true);
        });
      },
    )
      .then((exists: boolean) => expr.expression.not ? !exists : exists)
      .then((exists: boolean) => new Eval.BooleanLiteral(exists));
  }

  private evalAggregate(): never {
    throw new Eval.NoAggregator();
  }
}
