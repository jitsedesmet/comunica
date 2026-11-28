/**
 * These helpers provide a (albeit inflexible) DSL for writing function
 * definitions for the SPARQL functions.
 */
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type {
  ComunicaDataFactory,
  Expression,
  IDateTimeRepresentation,
  IInternalEvaluator,
  ImplementationFunction,
  ImplementationFunctionTuple,
  TermExpression,
  VariableExpression,
} from '@comunica/types';
import type * as RDF from '@rdfjs/types';
import type { ISerializable, Literal, Quad } from '../expressions';
import * as E from '../expressions';
import { NonLexicalLiteral } from '../expressions';
import * as C from '../util/Consts';
import { TypeURL } from '../util/Consts';
import type { ExpressionError } from '../util/Errors';
import * as Err from '../util/Errors';
import { IncompatibleLanguageOperation, isExpressionError, mapUnlessExpressionError } from '../util/Errors';
import type {
  ArgumentType,
} from './OverloadTree';
import { OverloadTree } from './OverloadTree';

type Term = TermExpression;
type TermOrError = TermExpression | ExpressionError;

export function declare(identifier: string): Builder {
  return new Builder(identifier);
}

export class Builder {
  private readonly overloadTree: OverloadTree;
  private collected: boolean;

  public constructor(identifier: string) {
    this.overloadTree = new OverloadTree(identifier);
    this.collected = false;
  }

  public collect(): OverloadTree {
    if (this.collected) {
      // Only 1 time allowed because we can't copy a tree. (And we don't need this).
      throw new Error('Builders can only be collected once!');
    }
    this.collected = true;
    return this.overloadTree;
  }

  /**
   * Wrap a function so it returns an error if any of its arguments is a non-lexical literal.
   * @param func The function that is wrapped.
   * @return The wrapped function.
   */
  private static wrapInvalidLexicalProtected(func: ImplementationFunction): ImplementationFunction {
    return (expressionEvaluator: IInternalEvaluator) => (args: TermExpression[]) =>
      nonLexicalArgumentError(expressionEvaluator, args) ?? func(expressionEvaluator)(args);
  }

  public set(
    argTypes: [],
    func: ImplementationFunctionTuple<[]>,
    addInvalidHandling?: boolean,
  ): Builder;
  public set<T1 extends TermExpression>(
    argTypes: [ArgumentType],
    func: ImplementationFunctionTuple<[T1]>,
    addInvalidHandling?: boolean,
  ): Builder;
  public set<T1 extends TermExpression, T2 extends TermExpression>(
    argTypes: [ArgumentType, ArgumentType],
    func: ImplementationFunctionTuple<[T1, T2]>,
    addInvalidHandling?: boolean,
  ): Builder;
  public set<T1 extends TermExpression, T2 extends TermExpression, T3 extends TermExpression>(
    argTypes: [ArgumentType, ArgumentType, ArgumentType],
    func: ImplementationFunctionTuple<[T1, T2, T3]>,
    addInvalidHandling?: boolean,
  ): Builder;
  public set<
    T1 extends TermExpression,
    T2 extends TermExpression,
    T3 extends TermExpression,
    T4 extends TermExpression,
  >(
    argTypes: [ArgumentType, ArgumentType, ArgumentType, ArgumentType],
    func: ImplementationFunctionTuple<[T1, T2, T3, T4]>,
    addInvalidHandling?: boolean,
  ): Builder;
  public set(argTypes: ArgumentType[], func: ImplementationFunction, addInvalidHandling?: boolean): Builder;
  public set(argTypes: ArgumentType[], func: ImplementationFunction, addInvalidHandling = true): Builder {
    this.overloadTree.addOverload(argTypes, addInvalidHandling ? Builder.wrapInvalidLexicalProtected(func) : func);
    return this;
  }

  public copy({ from, to }: { from: ArgumentType[]; to: ArgumentType[] }): Builder {
    const impl = this.overloadTree.getImplementationExact(from);
    if (!impl) {
      throw new Err.UnexpectedError(
        'Tried to copy implementation, but types not found',
        { from, to },
      );
    }
    return this.set(to, impl);
  }

  public onUnary<T extends Term>(type: ArgumentType, op: (expressionEvaluator: IInternalEvaluator) =>
  (val: T) => TermOrError, addInvalidHandling = true): Builder {
    return this.set([ type ], expressionEvaluator =>
      ([ val ]: [T]) => op(expressionEvaluator)(val), addInvalidHandling);
  }

  public onUnaryTyped<T extends ISerializable>(
    type: ArgumentType,
    op: (expressionEvaluator: IInternalEvaluator) => (val: T) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set([ type ], expressionEvaluator => ([ val ]: [E.Literal<T>]) =>
      op(expressionEvaluator)(val.typedValue), addInvalidHandling);
  }

  public onBinary<L extends Term, R extends Term>(
    types: [ArgumentType, ArgumentType],
    op: (expressionEvaluator: IInternalEvaluator) => (left: L, right: R) => TermOrError,
addInvalidHandling = true,
  ):
    Builder {
    return this.set(types, expressionEvaluator =>
      ([ left, right ]: [L, R]) => op(expressionEvaluator)(left, right), addInvalidHandling);
  }

  public onBinaryTyped<L extends ISerializable, R extends ISerializable>(
    types: [ArgumentType, ArgumentType],
    op: (expressionEvaluator: IInternalEvaluator) => (left: L, right: R) => TermOrError,
addInvalidHandling = true,
  ):
    Builder {
    return this.set(
      types,
      expressionEvaluator =>
        ([ left, right ]: [E.Literal<L>, E.Literal<R>]) => op(expressionEvaluator)(left.typedValue, right.typedValue),
      addInvalidHandling,
    );
  }

  public onTernaryTyped<A1 extends ISerializable, A2 extends ISerializable, A3 extends ISerializable>(
    types: [ArgumentType, ArgumentType, ArgumentType],
    op: (expressionEvaluator: IInternalEvaluator)
    => (a1: A1, a2: A2, a3: A3) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(types, expressionEvaluator => ([ a1, a2, a3 ]: [E.Literal<A1>, E.Literal<A2>, E.Literal<A3>]) =>
      op(expressionEvaluator)(a1.typedValue, a2.typedValue, a3.typedValue), addInvalidHandling);
  }

  public onTernary<A1 extends Term, A2 extends Term, A3 extends Term>(
    types: [ArgumentType, ArgumentType, ArgumentType],
    op: (expressionEvaluator: IInternalEvaluator) =>
    (a1: A1, a2: A2, a3: A3) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(types, expressionEvaluator =>
      ([ a1, a2, a3 ]: [A1, A2, A3]) => op(expressionEvaluator)(a1, a2, a3), addInvalidHandling);
  }

  public onQuaternaryTyped<
    A1 extends ISerializable,
A2 extends ISerializable,
A3 extends ISerializable,
A4 extends ISerializable,
>(
    types: [ArgumentType, ArgumentType, ArgumentType, ArgumentType],
    op: (expressionEvaluator: IInternalEvaluator) => (a1: A1, a2: A2, a3: A3, a4: A4) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(types, expressionEvaluator =>
      ([ a1, a2, a3, a4 ]: [E.Literal<A1>, E.Literal<A2>, E.Literal<A3>, E.Literal<A4>]) =>
        op(expressionEvaluator)(a1.typedValue, a2.typedValue, a3.typedValue, a4.typedValue), addInvalidHandling);
  }

  public onTerm1<T extends Term>(
    op: (expressionEvaluator: IInternalEvaluator) => (term: T) => TermOrError,
    // TODO: next major change can change default to true
    addInvalidHandling = false,
  ): Builder {
    return this.set(
      [ 'term' ],
      expressionEvaluator => ([ term ]: [T]) => op(expressionEvaluator)(term),
      addInvalidHandling,
    );
  }

  public onTerm3(
    op: (expressionEvaluator: IInternalEvaluator) => (t1: Term, t2: Term, t3: Term) => TermOrError,
    addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ 'term', 'term', 'term' ],
      expressionEvaluator => ([ t1, t2, t3 ]: [Term, Term, Term]) => op(expressionEvaluator)(t1, t2, t3),
      addInvalidHandling,
    );
  }

  /**
   * Declare the same operation on the terms that have a string form, which are literals and IRIs.
   * Literals with an invalid lexical form are accepted, as their string form is their lexical form.
   * @param op The operation on the term.
   * @return This builder.
   */
  public onStringForm1(op: (expressionEvaluator: IInternalEvaluator) => (term: Term) => TermOrError): Builder {
    const implementation = (expressionEvaluator: IInternalEvaluator) => ([ term ]: [Term]) =>
      op(expressionEvaluator)(term);
    return this.set([ 'literal' ], implementation, false).set([ 'namedNode' ], implementation, false);
  }

  public onQuad1(op: (expressionEvaluator: IInternalEvaluator) => (term: Term & Quad) => TermOrError): Builder {
    return this.set([ 'quad' ], expressionEvaluator => ([ term ]: [Term & Quad]) => op(expressionEvaluator)(term));
  }

  public onLiteral1<T extends ISerializable>(
    op: (expressionEvaluator: IInternalEvaluator) =>
    (lit: E.Literal<T>) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ 'literal' ],
      expressionEvaluator => ([ term ]: [E.Literal<T>]) => op(expressionEvaluator)(term),
      addInvalidHandling,
    );
  }

  public onBoolean1(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: E.BooleanLiteral) => TermOrError,
    addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.XSD_BOOLEAN ],
      expressionEvaluator => ([ lit ]: [E.BooleanLiteral]) => op(expressionEvaluator)(lit),
      addInvalidHandling,
    );
  }

  public onBoolean1Typed(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: boolean) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.XSD_BOOLEAN ],
      expressionEvaluator => ([ lit ]: [E.BooleanLiteral]) => op(expressionEvaluator)(lit.typedValue),
      addInvalidHandling,
    );
  }

  public onString1(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: E.Literal<string>) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.XSD_STRING ],
      expressionEvaluator => ([ lit ]: [E.Literal<string>]) => op(expressionEvaluator)(lit),
      addInvalidHandling,
    );
  }

  public onString1Typed(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: string) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.XSD_STRING ],
      expressionEvaluator => ([ lit ]: [E.Literal<string>]) => op(expressionEvaluator)(lit.typedValue),
      addInvalidHandling,
    );
  }

  public onLangString1(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: E.LangStringLiteral) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.RDF_LANG_STRING ],
      expressionEvaluator => ([ lit ]: [E.LangStringLiteral]) => op(expressionEvaluator)(lit),
      addInvalidHandling,
    );
  }

  public onDirLangString1(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: E.DirLangStringLiteral) => TermOrError,
    addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeURL.RDF_DIR_LANG_STRING ],
      expressionEvaluator => ([ lit ]: [E.DirLangStringLiteral]) => op(expressionEvaluator)(lit),
      addInvalidHandling,
    );
  }

  public onStringly1(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: E.Literal<string>) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeAlias.SPARQL_STRINGLY ],
      expressionEvaluator => ([ lit ]: [E.Literal<string>]) => op(expressionEvaluator)(lit),
      addInvalidHandling,
    );
  }

  public onStringly1Typed(
    op: (expressionEvaluator: IInternalEvaluator) => (lit: string) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeAlias.SPARQL_STRINGLY ],
      expressionEvaluator => ([ lit ]: [E.Literal<string>]) => op(expressionEvaluator)(lit.typedValue),
      addInvalidHandling,
    );
  }

  /**
   * Check if two string literals are argument compatible: https://www.w3.org/TR/sparql12-query/#dfn-argument-compatible
   * @param litA The first literal.
   * @param litB The second literal.
   * @return The error if the literals are incompatible, or undefined otherwise.
   */
  public verifyCompatibility(
    litA: E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
    litB: E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
  ): IncompatibleLanguageOperation | undefined {
    // The fact that it is stringly means that it is either xsd:string or a subType, or it is langDirStr or LanStr
    const typeA = litA.dataType;
    const typeB = litB.dataType;
    if (typeA === TypeURL.RDF_DIR_LANG_STRING) {
      if (typeB === TypeURL.RDF_LANG_STRING) {
        return new IncompatibleLanguageOperation(litA, litB);
      }
      if (typeB === TypeURL.RDF_DIR_LANG_STRING &&
          !(litA.language === litB.language && litA.direction === litB.direction)) {
        return new IncompatibleLanguageOperation(litA, litB);
      }
    } else if (typeA === TypeURL.RDF_LANG_STRING) {
      if (typeB === TypeURL.RDF_DIR_LANG_STRING) {
        return new IncompatibleLanguageOperation(litA, litB);
      }
      if (typeB === TypeURL.RDF_LANG_STRING && litA.language !== litB.language) {
        return new IncompatibleLanguageOperation(litA, litB);
      }
    }
    // We now know A is an xsd:string derived
    if (typeA === TypeURL.XSD_STRING && (typeB === TypeURL.RDF_DIR_LANG_STRING || typeB === TypeURL.RDF_LANG_STRING)) {
      return new IncompatibleLanguageOperation(litA, litB);
    }
  }

  public onCompatibleStringly2(
    op: (expressionEvaluator: IInternalEvaluator) => (litA: E.Literal<string>, litB: E.Literal<string>) => TermOrError,
    addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeAlias.SPARQL_STRINGLY, C.TypeAlias.SPARQL_STRINGLY ],
      expressionEvaluator => ([ litA, litB ]: [
          E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
          E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
      ]) => this.verifyCompatibility(litA, litB) ?? op(expressionEvaluator)(litA, litB),
      addInvalidHandling,
    );
  }

  public onCompatibleStringly2Typed(
    op: (expressionEvaluator: IInternalEvaluator) => (litA: string, litB: string) => TermOrError,
    addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeAlias.SPARQL_STRINGLY, C.TypeAlias.SPARQL_STRINGLY ],
      expressionEvaluator => ([ litA, litB ]: [
        E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
        E.Literal<string> | E.LangStringLiteral | E.DirLangStringLiteral,
      ]) => this.verifyCompatibility(litA, litB) ?? op(expressionEvaluator)(litA.typedValue, litB.typedValue),
      addInvalidHandling,
    );
  }

  public onNumeric1(
    op: (expressionEvaluator: IInternalEvaluator) => (val: E.NumericLiteral) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this.set(
      [ C.TypeAlias.SPARQL_NUMERIC ],
      expressionEvaluator => ([ val ]: [E.NumericLiteral]) => op(expressionEvaluator)(val),
      addInvalidHandling,
    );
  }

  public onDateTime1(
    op: (expressionEvaluator: IInternalEvaluator) => (date: E.DateTimeLiteral) => TermOrError,
addInvalidHandling = true,
  ): Builder {
    return this
      .set(
        [ C.TypeURL.XSD_DATE_TIME ],
        expressionEvaluator => ([ val ]: [E.DateTimeLiteral]) => op(expressionEvaluator)(val),
        addInvalidHandling,
      );
  }

  /**
   * We return the base types and not the provided types because we don't want to create invalid terms.
   * Providing negative number to a function unary - for example should not
   * return a term of type negative number having a positive value.
   * @param op the numeric operator performed
   * @param addInvalidHandling whether to add invalid handling,
   *   whether to add @param op in @see wrapInvalidLexicalProtected
   */
  public numericConverter(
    op: (expressionEvaluator: IInternalEvaluator) => (val: number) => number,
addInvalidHandling = true,
  ): Builder {
    const evalHelper = (expressionEvaluator: IInternalEvaluator) => (arg: Term): number =>
      op(expressionEvaluator)((<Literal<number>>arg).typedValue);
    return this.onUnary(TypeURL.XSD_INTEGER, expressionEvaluator => arg =>
      integer(evalHelper(expressionEvaluator)(arg)), addInvalidHandling)
      .onUnary(TypeURL.XSD_DECIMAL, expressionEvaluator => arg =>
        decimal(evalHelper(expressionEvaluator)(arg)), addInvalidHandling)
      .onUnary(TypeURL.XSD_FLOAT, expressionEvaluator => arg =>
        float(evalHelper(expressionEvaluator)(arg)), addInvalidHandling)
      .onUnary(TypeURL.XSD_DOUBLE, expressionEvaluator => arg =>
        double(evalHelper(expressionEvaluator)(arg)), addInvalidHandling);
  }

  /**
   * !!! Be aware when using this function, it will create different overloads with different return types !!!
   * Arithmetic operators take 2 numeric arguments, and return a single numerical
   * value. The type of the return value is heavily dependent on the types of the
   * input arguments. In JS everything is a double, but in SPARQL it is not.
   *
   * The different arguments are handled by type promotion and subtype substitution.
   * The way numeric function arguments work is described here:
   * https://www.w3.org/TR/xpath20/#mapping
   * Above url is referenced in the sparql spec: https://www.w3.org/TR/sparql11-query/#OperatorMapping
   */
  public arithmetic(
    op: (expressionEvaluator: IInternalEvaluator) => (left: number, right: number) => number,
addInvalidHandling = true,
  ): Builder {
    const evalHelper = (expressionEvaluator: IInternalEvaluator) => (left: Term, right: Term): number =>
      op(expressionEvaluator)((<Literal<number>>left).typedValue, (<Literal<number>>right).typedValue);
    return this.onBinary([ TypeURL.XSD_INTEGER, TypeURL.XSD_INTEGER ], expressionEvaluator => (left, right) =>
      integer(evalHelper(expressionEvaluator)(left, right)), addInvalidHandling)
      .onBinary([ TypeURL.XSD_DECIMAL, TypeURL.XSD_DECIMAL ], expressionEvaluator => (left, right) =>
        decimal(evalHelper(expressionEvaluator)(left, right)), addInvalidHandling)
      .onBinary([ TypeURL.XSD_FLOAT, TypeURL.XSD_FLOAT ], expressionEvaluator => (left, right) =>
        float(evalHelper(expressionEvaluator)(left, right)), addInvalidHandling)
      .onBinary([ TypeURL.XSD_DOUBLE, TypeURL.XSD_DOUBLE ], expressionEvaluator => (left, right) =>
        double(evalHelper(expressionEvaluator)(left, right)), addInvalidHandling);
  }

  public stringTest(
    test: (expressionEvaluator: IInternalEvaluator) => (left: string, right: string) => boolean,
addInvalidHandling = true,
  ): Builder {
    return this
      .set(
        [ C.TypeURL.XSD_STRING, C.TypeURL.XSD_STRING ],
        expressionEvaluator => ([ left, right ]: E.StringLiteral[]) => {
          const result = test(expressionEvaluator)(left.typedValue, right.typedValue);
          return bool(result);
        },
        addInvalidHandling,
      );
  }
}

// ----------------------------------------------------------------------------
// Literal Construction helpers
// ----------------------------------------------------------------------------

export function bool(val: boolean): E.BooleanLiteral {
  return new E.BooleanLiteral(val);
}

/**
 * Negate a boolean literal, such as the result of a comparison, propagating an expression error instead.
 * @param value A boolean literal, or an expression error.
 * @return The negated boolean literal, or the expression error.
 */
export function negateBooleanLiteral(value: TermExpression | ExpressionError): E.BooleanLiteral | ExpressionError {
  return isExpressionError(value) ? value : bool(!(<E.BooleanLiteral> value).typedValue);
}

/**
 * Evaluate an argument of a function, without creating a promise if it is a term or a variable.
 * @param arg The argument expression.
 * @param exprEval The evaluator.
 * @param mapping The bindings to evaluate against.
 * @return The evaluated argument or its error, or a promise of either.
 */
export function evaluateArgument(
  arg: Expression,
  exprEval: IInternalEvaluator,
  mapping: RDF.Bindings,
): TermExpression | ExpressionError | Promise<TermExpression | ExpressionError> {
  return exprEval.evaluateDirectly?.(arg, mapping) ?? exprEval.evaluatorExpressionEvaluation(arg, mapping);
}

/**
 * Evaluate SPARQL's `&&` or `||` on two arguments, where the dominant value is the result if either argument has it,
 * even if the other errors: https://www.w3.org/TR/sparql11-query/#evaluation
 * @param args The two argument expressions.
 * @param exprEval The evaluator.
 * @param mapping The bindings to evaluate against.
 * @param dominant The dominant value, which is false for `&&` and true for `||`.
 * @return The result, or the error of the right argument, or else of the left argument.
 */
export async function evaluateLogicalConnective(
  args: Expression[],
  exprEval: IInternalEvaluator,
  mapping: RDF.Bindings,
  dominant: boolean,
): Promise<E.BooleanLiteral | ExpressionError> {
  const left = effectiveBooleanValue(await evaluateArgument(args[0], exprEval, mapping));
  if (left === dominant) {
    return bool(dominant);
  }
  const right = effectiveBooleanValue(await evaluateArgument(args[1], exprEval, mapping));
  if (right === dominant) {
    return bool(dominant);
  }
  if (isExpressionError(right)) {
    return right;
  }
  return isExpressionError(left) ? left : bool(!dominant);
}

/**
 * Coerce a term to its effective boolean value, propagating an expression error instead.
 * @param term A term, or an expression error.
 * @return The effective boolean value, or the expression error, which includes the term having no such value.
 */
export function effectiveBooleanValue(term: TermExpression | ExpressionError): boolean | ExpressionError {
  return isExpressionError(term) ? term : term.coerceEBV();
}

export function integer(num: number): E.IntegerLiteral {
  return new E.IntegerLiteral(num);
}

export function decimal(num: number): E.DecimalLiteral {
  return new E.DecimalLiteral(num);
}

export function float(num: number): E.FloatLiteral {
  return new E.FloatLiteral(num);
}

export function double(num: number): E.DoubleLiteral {
  return new E.DoubleLiteral(num);
}

export function string(str: string, dataType?: string): E.StringLiteral {
  return new E.StringLiteral(str, dataType);
}

export function langString(str: string, lang: string): E.LangStringLiteral {
  return new E.LangStringLiteral(str, lang);
}

export function dirLangString(str: string, lang: string, direction: 'ltr' | 'rtl'): E.DirLangStringLiteral {
  return new E.DirLangStringLiteral(str, lang, direction);
}

export function dateTime(date: IDateTimeRepresentation, str: string): E.DateTimeLiteral {
  return new E.DateTimeLiteral(date, str);
}

export function expressionToVar(
  dataFactory: ComunicaDataFactory,
  variableExpression: VariableExpression,
): RDF.Variable {
  return dataFactory.variable(variableExpression.name.slice(1));
}

/**
 * Create the error for the first non-lexical literal among the given arguments, as functions cannot use their value.
 * @param exprEval The evaluator.
 * @param args The arguments.
 * @return The error, or undefined if no argument is a non-lexical literal.
 */
export function nonLexicalArgumentError(
  exprEval: IInternalEvaluator,
  args: TermExpression[],
): Err.InvalidLexicalForm | undefined {
  for (const arg of args) {
    if (arg instanceof NonLexicalLiteral) {
      return new Err.InvalidLexicalForm(arg.toRDF(exprEval.context.getSafe(KeysInitQuery.dataFactory)));
    }
  }
}

/**
 * Create the error for the first non-lexical literal among the given terms to compare,
 * unless the nonLexicalComparison option allows comparing them by their string.
 * @param exprEval The evaluator.
 * @param terms The terms to compare.
 * @return The error, or undefined if the terms can be compared.
 */
export function nonLexicalComparisonError(
  exprEval: IInternalEvaluator,
  terms: TermExpression[],
): Err.InvalidLexicalForm | undefined {
  return exprEval.context.get(KeysExpressionEvaluator.nonLexicalComparison) ?
    undefined :
    nonLexicalArgumentError(exprEval, terms);
}

/**
 * If any of the arguments is a non-lexical literal, an error is returned or string comparison of their value is
 * performed depending on the value of the nonLexicalComparison option.
 *
 * @param {IInternalEvaluator} exprEval - The expression evaluator.
 * @param {Literal<ISerializable>} left - The left operand.
 * @param {Literal<ISerializable>} right - The right operand.
 *
 * @returns {undefined | -1 | 0 | 1 | Err.InvalidLexicalForm}
 * If there are no non-lexical arguments, undefined is returned. This tells the caller to handle the rest, it's safe.
 * If there is a non-lexical argument and nonLexicalComparison is true, it returns the result of the string comparison,
 * and otherwise an {@link Err.InvalidLexicalForm} error.
 */
export function nonLexicalComparisonHandler(
  exprEval: IInternalEvaluator,
  left: Literal<ISerializable>,
  right: Literal<ISerializable>,
): undefined | -1 | 0 | 1 | Err.InvalidLexicalForm {
  if (!(left instanceof NonLexicalLiteral) && !(right instanceof NonLexicalLiteral)) {
    return undefined;
  }
  return nonLexicalComparisonError(exprEval, [ left, right ]) ??
    (left.str() === right.str() ? 0 : (left.str() < right.str() ? -1 : 1));
}

/**
 * Compare two literals, where non-lexical literals are compared by their string,
 * or result in an error, depending on the nonLexicalComparison option.
 * @param exprEval The evaluator.
 * @param literals The literals to compare.
 * @param compareValues The comparison of literals that are not non-lexical.
 * @param satisfiesStringOrder If the order of the strings of non-lexical literals satisfies the comparison.
 * @return The result of the comparison, or the error for non-lexical literals.
 */
export function compareLiterals<LiteralType extends Literal<ISerializable>>(
  exprEval: IInternalEvaluator,
  literals: readonly [LiteralType, LiteralType],
  compareValues: (literals: readonly [LiteralType, LiteralType]) => boolean,
  satisfiesStringOrder: (order: -1 | 0 | 1) => boolean,
): E.BooleanLiteral | ExpressionError {
  const nonLexicalOrder = nonLexicalComparisonHandler(exprEval, literals[0], literals[1]);
  if (nonLexicalOrder === undefined) {
    return bool(compareValues(literals));
  }
  return mapUnlessExpressionError(nonLexicalOrder, order => bool(satisfiesStringOrder(order)));
}
