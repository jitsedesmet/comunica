import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { Expression, ExpressionError, IEvalContext, IInternalEvaluator, TermExpression } from '@comunica/types';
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
   * Evaluate the given arguments, as functions are strict in them, so the first error among them is their result.
   * @param args The argument expressions.
   * @param exprEval The evaluator.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated arguments, or the first error among them.
   */
  public static async evaluateArguments(
    args: Expression[],
    exprEval: IInternalEvaluator,
    mapping: IEvalContext['mapping'],
  ): Promise<TermExpression[] | ExpressionError> {
    return ExpressionFunctionBase.evaluateArgumentsDirectly(args, exprEval, mapping) ??
      await ExpressionFunctionBase.evaluateArgumentsAsynchronously(args, exprEval, mapping);
  }

  /**
   * Evaluate the given arguments concurrently, for arguments that cannot all be evaluated directly.
   * @param args The argument expressions.
   * @param exprEval The evaluator.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated arguments, or the first error among them.
   */
  public static async evaluateArgumentsAsynchronously(
    args: Expression[],
    exprEval: IInternalEvaluator,
    mapping: IEvalContext['mapping'],
  ): Promise<TermExpression[] | ExpressionError> {
    return valuesOrExpressionError(
      await Promise.all(args.map(arg => exprEval.evaluatorExpressionEvaluation(arg, mapping))),
    );
  }

  /**
   * Evaluate the given arguments without creating promises, if they are all terms or variables,
   * stopping at the first error among them.
   * @param args The argument expressions.
   * @param exprEval The evaluator.
   * @param mapping The bindings to evaluate against.
   * @return The evaluated arguments, the first error among them,
   * or undefined if they must be evaluated asynchronously.
   */
  public static evaluateArgumentsDirectly(
    args: Expression[],
    exprEval: IInternalEvaluator,
    mapping: IEvalContext['mapping'],
  ): TermExpression[] | ExpressionError | undefined {
    if (!exprEval.evaluateDirectly) {
      return undefined;
    }
    const terms: TermExpression[] = [];
    for (const arg of args) {
      const term = exprEval.evaluateDirectly(arg, mapping);
      if (term === undefined || isExpressionError(term)) {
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
        // Not using evaluateArguments, as awaiting the arguments that are evaluated directly delays the result.
        const terms = ExpressionFunctionBase.evaluateArgumentsDirectly(args, exprEval, mapping) ??
          await ExpressionFunctionBase.evaluateArgumentsAsynchronously(args, exprEval, mapping);
        return isExpressionError(terms) ? terms : this.applyOnTerms(terms, exprEval);
      },
    });

    this.overloads = overloads;
  }

  public applyOnTerms(args: TermExpression[], exprEval: IInternalEvaluator): TermExpression | ExpressionError {
    const concreteFunction = this.overloads.search(
      args,
      exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider),
      exprEval.context.getSafe(KeysInitQuery.functionArgumentsCache),
    );
    if (!concreteFunction) {
      return this.handleInvalidTypes(args);
    }
    return concreteFunction(exprEval)(args);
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
