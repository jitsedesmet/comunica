import type { Expression } from '@comunica/types';
import { ExpressionError } from '@comunica/types';
import type * as RDF from '@rdfjs/types';
import type * as E from '../expressions';
import type * as C from './Consts';

export { ExpressionError };

/**
 * Checks whether a given value is an {@link ExpressionError}.
 * @param value A value returned by an evaluation.
 * @return If the value is an expression error.
 */
export function isExpressionError(value: unknown): value is ExpressionError {
  return value instanceof ExpressionError;
}

/**
 * Apply a function to a value, unless the value is an {@link ExpressionError}, which is propagated instead.
 * @param value A value that may be an expression error.
 * @param map The function to apply to the value.
 * @return The result of the function, or the expression error.
 */
export function mapUnlessExpressionError<T, R>(
  value: T,
  map: (value: Exclude<T, ExpressionError>) => R,
): R | ExpressionError {
  return isExpressionError(value) ? value : map(<Exclude<T, ExpressionError>> value);
}

/**
 * Get the given values if none of them is an {@link ExpressionError},
 * as functions propagate the errors of their arguments.
 * @param values The values, such as the evaluated arguments of a function.
 * @return The values, or the first of them that is an expression error.
 */
export function valuesOrExpressionError<T>(values: (T | ExpressionError)[]): T[] | ExpressionError {
  for (const value of values) {
    if (isExpressionError(value)) {
      return value;
    }
  }
  return <T[]> values;
}

/**
 * A literal has an invalid lexical form for the datatype it is accompanied by.
 * This error only occurs when the term is a function argument that requires a valid lexical form.
 */
export class InvalidLexicalForm extends ExpressionError {
  public constructor(public arg: RDF.Term) {
    super();
  }

  public override get message(): string {
    return `Invalid lexical form '${pp(this.arg)}'`;
  }
}

/**
 * A variable in the expression was not bound.
 */
export class UnboundVariableError extends ExpressionError {
  public constructor(public variable: string, public bindings: RDF.Bindings) {
    super();
  }

  public override get message(): string {
    return `Unbound variable '${pp(this.variable)}'`;
  }
}

/**
 * An invalid term was being coerced to an Effective Boolean Value.
 *
 * See the {@link https://www.w3.org/TR/sparql11-query/#ebv | SPARQL docs}
 * on EBVs.
 */
export class EBVCoercionError extends ExpressionError {
  public constructor(public arg: E.Term) {
    super();
  }

  public override get message(): string {
    return `Cannot coerce term to EBV '${pp(this.arg)}'`;
  }
}

/**
 * An equality test was done on literals with unsupported datatypes.
 *
 * See {@link https://www.w3.org/TR/sparql11-query/#func-RDFterm-equal | term equality spec}.
 */
export class RDFEqualTypeError extends ExpressionError {
  public constructor(public args: Expression[]) {
    super('Equality test for literals with unsupported datatypes');
  }
}

/**
 * All the expressions in a COALESCE call errored.
 */
export class CoalesceError extends ExpressionError {
  public constructor(public errors: ExpressionError[]) {
    super('All COALESCE arguments errored');
  }
}

/**
 * No arguments to an IN call were equal, and at least one errored.
 */
export class InError extends ExpressionError {
  public constructor(public errors: (ExpressionError | false)[]) {
    super();
  }

  public override get message(): string {
    return `Some argument to IN errorred and none where equal. ${
      this.errors.map(error => `(${error ? error.message : 'false'}) `).join('and ')}`;
  }
}

/**
 * Literals were passed to an operator that doesn't support their datatypes.
 */
export class InvalidArgumentTypes extends ExpressionError {
  public constructor(public args: Expression[], public op: C.GeneralOperator, private readonly etc = '') {
    super();
  }

  public override get message(): string {
    return `Argument types not valid for operator: '${pp(this.op)}' with '${pp(this.args)}${this.etc}`;
  }
}

/**
 * An invalid typecast happened.
 */
export class CastError<T> extends ExpressionError {
  public constructor(public arg: T, public cast: C.TypeURL) {
    super();
  }

  public override get message(): string {
    return `Invalid cast: '${pp(this.arg)}' to '${pp(this.cast)}'`;
  }
}

export class InvalidTimezoneCall extends ExpressionError {
  public constructor(public dateString: string) {
    super();
  }

  public override get message(): string {
    return `TIMEZONE call on ${this.dateString} which has no timezone`;
  }
}

export class IncompatibleLanguageOperation extends ExpressionError {
  public constructor(
    public arg1: E.Literal<string>,
    public arg2: E.Literal<string>,
  ) {
    super();
  }

  public override get message(): string {
    return `Operation on incompatible language literals '${pp(this.arg1)}' and '${pp(this.arg2)}'`;
  }
}

export class ParseError extends ExpressionError {
  public constructor(public value: string, public type: string) {
    super();
  }

  public override get message(): string {
    return `Failed to parse "${this.value}" as ${this.type}.`;
  }
}

// Non Expression Errors ------------------------------------------------------

/**
 * An error that arises when we detect a 'should-be-impossible' state.
 * Given that this error is thrown, it clearly wasn't impossible, and some
 * mistake has been made.
 */
export class UnexpectedError<T> extends Error {
  public constructor(message: string, public payload?: T) {
    super(`Programmer Error '${message}'`);
  }
}

export class InvalidArity extends Error {
  public constructor(public args: Expression[], public op: C.GeneralOperator) {
    super(`The number of args does not match the arity of the operator '${pp(op)}'.`);
  }
}

export class InvalidExpression<T> extends Error {
  public constructor(expr: T) {
    super(`Invalid SPARQL Expression '${pp(expr)}'`);
  }
}

export class ExtensionFunctionError extends Error {
  public constructor(name: string, functionError: unknown) {
    if (functionError instanceof Error) {
      super(`Error thrown in ${name}: ${functionError.message}${functionError.stack ? `\n${functionError.stack}` : ''}`);
    } else {
      super(`Error thrown in ${name}`);
    }
  }
}

export class NoAggregator extends Error {
  public constructor(name?: string) {
    super(`Aggregate expression ${pp(name)} found, but no aggregate hook provided.`);
  }
}

/**
 * Pretty-print an object for an error message, which must not throw as messages are built lazily.
 * @param object The object to print.
 * @return The JSON of the object, or its string form if it cannot be serialized.
 */
function pp<T>(object: T): string {
  try {
    return JSON.stringify(object);
  } catch {
    return String(object);
  }
}
