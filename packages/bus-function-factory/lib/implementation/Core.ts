import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type {
  Expression,
  ExpressionError,
  FunctionArgumentsCache,
  IEvalContext,
  IInternalEvaluator,
  ISuperTypeProvider,
  TermExpression,
} from '@comunica/types';
import type {
  GeneralOperator,
  OverloadTree,
} from '@comunica/utils-expression-evaluator';
import {
  InvalidArgumentTypes,
  isExpressionError,
  valuesOrExpressionError,
} from '@comunica/utils-expression-evaluator';
import type { IExpressionFunction, ITermFunction } from '../ActorFunctionFactory';

// ----------------------------------------------------------------------------
// Overloaded Functions
// ----------------------------------------------------------------------------

interface BaseFunctionDefinitionArgs {
  arity: number | number[];
  operator: GeneralOperator;
  apply: (evalContext: IEvalContext) => Promise<TermExpression | ExpressionError>;
}

export class ExpressionFunctionBase implements IExpressionFunction {
  protected readonly arity: number | number[];
  public readonly operator: GeneralOperator;
  public readonly apply: (evalContext: IEvalContext) => Promise<TermExpression | ExpressionError>;

  public constructor({ arity, operator, apply }: BaseFunctionDefinitionArgs) {
    this.arity = arity;
    this.operator = operator;
    this.apply = apply;
  }

  public checkArity(args: Expression[]): boolean {
    if (Array.isArray(this.arity)) {
      return this.arity.includes(args.length);
    }
    if (this.arity === Number.POSITIVE_INFINITY) {
      // Infinity is used to represent var-args, so it's always correct.
      return true;
    }

    return args.length === this.arity;
  }

  /**
   * Evaluate the given arguments, synchronously as long as they are terms or variables, after which the remaining
   * ones are evaluated concurrently. Functions are strict in their arguments, so the first error is their result.
   * @param args The argument expressions.
   * @param exprEval The evaluator.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated arguments or the first error among them,
   * or the promise of all evaluated arguments if an argument must be evaluated asynchronously.
   */
  public static evaluateArguments(
    args: Expression[],
    exprEval: IInternalEvaluator,
    mapping: IEvalContext['mapping'],
  ): TermExpression[] | ExpressionError | Promise<(TermExpression | ExpressionError)[]> {
    const terms: TermExpression[] = [];
    for (let index = 0; index < args.length; index++) {
      const term = exprEval.evaluateDirectly?.(args[index], mapping);
      if (term === undefined) {
        return Promise.all([
          ...terms,
          ...args.slice(index).map(arg => exprEval.evaluatorExpressionEvaluation(arg, mapping)),
        ]);
      }
      if (isExpressionError(term)) {
        return term;
      }
      terms.push(term);
    }
    return terms;
  }
}

interface TermSparqlFunctionArgs {
  arity: number | number[];
  operator: GeneralOperator;
  overloads: OverloadTree;
}

/**
 * Varying kinds of functions take arguments of different types on which the
 * specific behaviour is dependant. Although their behaviour is often varying,
 * it is always relatively simple, and better suited for synced behaviour.
 * The types of their arguments are always terms, but might differ in
 * their term-type (eg: iri, literal),
 * their specific literal type (eg: string, integer),
 * their arity (see BNODE),
 * or even their specific numeric type (eg: integer, float).
 *
 * Examples include:
 *  - Arithmetic operations such as: *, -, /, +
 *  - Bool operators such as: =, !=, <=, <, ...
 *  - Functions such as: str, IRI
 *
 * See also: https://www.w3.org/TR/definitionTypesparql11-query/#func-rdfTerms
 * and https://www.w3.org/TR/sparql11-query/#OperatorMapping
 */
export class TermFunctionBase extends ExpressionFunctionBase implements ITermFunction {
  public readonly supportsTermExpressions = true;
  protected readonly overloads: OverloadTree;

  public constructor({ arity, operator, overloads }: TermSparqlFunctionArgs) {
    super({
      arity,
      operator,
      apply: async({ args, exprEval, mapping }: IEvalContext): Promise<TermExpression | ExpressionError> => {
        const evaluation = ExpressionFunctionBase.evaluateArguments(args, exprEval, mapping);
        const terms = evaluation instanceof Promise ? valuesOrExpressionError(await evaluation) : evaluation;
        return isExpressionError(terms) ? terms : this.applyOnTerms(terms, exprEval);
      },
    });

    this.overloads = overloads;
  }

  public applyOnTerms(args: TermExpression[], exprEval: IInternalEvaluator): TermExpression | ExpressionError {
    return this.applyOverload(
      args,
      exprEval,
      exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider),
      exprEval.context.getSafe(KeysInitQuery.functionArgumentsCache),
    );
  }

  /**
   * Apply the overload that accepts the types of the given arguments.
   * @param args The evaluated arguments.
   * @param exprEval The evaluator.
   * @param superTypeProvider The provider of the super types of datatypes.
   * @param functionArgumentsCache The cache of the overloads that argument types resolve to.
   * @return The result of the overload, or the error if no overload accepts the arguments.
   */
  protected applyOverload(
    args: TermExpression[],
    exprEval: IInternalEvaluator,
    superTypeProvider: ISuperTypeProvider,
    functionArgumentsCache: FunctionArgumentsCache,
  ): TermExpression | ExpressionError {
    const implementation = this.overloads.search(args, superTypeProvider, functionArgumentsCache);
    return implementation ? implementation(exprEval)(args) : this.handleInvalidTypes(args);
  }

  /**
   * Create the error for arguments that no overload of this function accepts.
   * @param args The evaluated arguments.
   * @return The expression error.
   */
  protected handleInvalidTypes(args: TermExpression[]): ExpressionError {
    return new InvalidArgumentTypes(args, this.operator);
  }
}
