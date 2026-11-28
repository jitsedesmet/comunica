/**
 * An error in the evaluation of a SPARQL expression, such as invalid argument types,
 * an unbound variable, or an invalid lexical form.
 *
 * SPARQL handles these errors as part of the evaluation: FILTER drops the solution, and BIND leaves the variable
 * unbound, while other errors (programming errors) are propagated.
 * Expression evaluators therefore return these errors as values instead of throwing them.
 * Function implementations may still throw them, which evaluators turn into returned values.
 */
export class ExpressionError extends Error {
  #message: string | (() => string);

  /**
   * Expression errors are expected during evaluation, so they skip the costly stack trace capture.
   * @param message The error message, or a function producing it, so it is only built when read.
   * @param options The error options, such as its cause.
   */
  public constructor(message: string | (() => string) = '', options?: ErrorOptions) {
    const stackTraceLimit = Error.stackTraceLimit;
    // Reflect.set does not throw if Error is frozen, in which case the stack trace is still captured.
    Reflect.set(Error, 'stackTraceLimit', 0);
    super(undefined, options);
    Reflect.set(Error, 'stackTraceLimit', stackTraceLimit);
    this.#message = message;
  }

  public override get message(): string {
    if (typeof this.#message === 'function') {
      this.#message = this.#message();
    }
    return this.#message;
  }

  public override set message(message: string) {
    this.#message = message;
  }
}
