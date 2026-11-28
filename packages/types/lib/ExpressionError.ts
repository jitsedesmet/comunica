/**
 * An error in the evaluation of a SPARQL expression, such as invalid argument types or an unbound variable.
 *
 * SPARQL handles these errors as part of the evaluation: FILTER drops the solution, and BIND leaves its variable
 * unbound. Evaluators therefore return them as plain values, which are never thrown, so unlike an `Error`,
 * they capture no stack trace, and subclasses only describe themselves when their message is read.
 */
export class ExpressionError {
  /**
   * @param description The description of an error that has no subclass to describe it.
   */
  public constructor(private readonly description = '') {}

  /**
   * The description of this error, which subclasses build from their fields when it is read.
   */
  public get message(): string {
    return this.description;
  }

  /**
   * Describe this error when it is converted to a string, such as in template literals.
   * @return The message of this error.
   */
  public toString(): string {
    return this.message;
  }

  /**
   * Describe this error when it is serialized, such as by loggers.
   * @return The message of this error.
   */
  public toJSON(): string {
    return this.message;
  }
}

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
