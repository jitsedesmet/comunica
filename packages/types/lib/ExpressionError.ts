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
}
