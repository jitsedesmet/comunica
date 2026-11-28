import { TermFunctionBase } from '@comunica/bus-function-factory';
import type {
  BooleanLiteral,
} from '@comunica/utils-expression-evaluator';
import {
  bool,
  declare,
  ExpressionError,
  isExpressionError,
  mapUnlessExpressionError,
  SparqlOperator,
  TypeAlias,
  TypeURL,
} from '@comunica/utils-expression-evaluator';

/**
 * https://www.w3.org/TR/sparql11-query/#func-regex
 */
export class TermFunctionRegex extends TermFunctionBase {
  public constructor() {
    const matches = TermFunctionRegex.createMatches();
    super({
      arity: [ 2, 3 ],
      operator: SparqlOperator.REGEX,
      overloads: declare(SparqlOperator.REGEX)
        .onBinaryTyped([ TypeAlias.SPARQL_STRINGLY, TypeURL.XSD_STRING ], () => matches)
        .onTernaryTyped<string, string, string>(
          [ TypeAlias.SPARQL_STRINGLY, TypeURL.XSD_STRING, TypeURL.XSD_STRING ],
          () => matches,
        )
        .collect(),
    });
  }

  /**
   * Create an fn:matches implementation that reuses the compilation of the previous call
   * if it had the same pattern and flags, as these are usually constant within an expression.
   * https://www.w3.org/TR/xpath-functions/#func-matches
   * @return The fn:matches implementation.
   */
  public static createMatches(): (text: string, pattern: string, flags?: string) => BooleanLiteral | ExpressionError {
    const compile = TermFunctionRegex.reuseLastCompilation(
      (pattern: string, flags: string) => TermFunctionRegex.compile(pattern, flags),
    );
    return (text: string, pattern: string, flags = ''): BooleanLiteral | ExpressionError =>
      mapUnlessExpressionError(compile(pattern, flags), regex => bool(regex.test(text)));
  }

  /**
   * Wrap a compilation so that it reuses the result of the previous call if that had the same arguments.
   * @param compile The compilation.
   * @return The compilation that reuses the result of the previous call.
   */
  public static reuseLastCompilation<Args extends unknown[], Result>(compile: (...args: Args) => Result):
  (...args: Args) => Result {
    let lastArgs: Args | undefined;
    let lastResult: Result;
    return (...args: Args): Result => {
      const previousArgs = lastArgs;
      if (!previousArgs || args.some((arg, index) => arg !== previousArgs[index])) {
        lastResult = compile(...args);
        lastArgs = args;
      }
      return lastResult;
    };
  }

  /**
   * Compile an XPath regular expression, as REGEX and REPLACE take it, into a JavaScript one.
   * https://www.w3.org/TR/xpath-functions/#flags
   * @param pattern The XPath pattern.
   * @param flags The XPath flags.
   * @param global If the JavaScript regular expression must match globally, as String.prototype.replaceAll requires.
   * @return The regular expression, or the error of invalid flags or an invalid pattern.
   */
  public static compile(pattern: string, flags: string, global = false): RegExp | ExpressionError {
    // Flags:
    //   i: case-insensitive: same as the 'i' flag in JavaScript
    //   m: multi-line mode: same as the 'm' flag in JavaScript
    //   s: dot-all mode: matches 's' flag in JavaScript very well.
    //   x: whitespace characters (#x9, #xA, #xD and #x20)
    //      in the regular expression are removed prior to matching with one exception:
    //        whitespace characters within character class expressions.
    //   q: regex-no-metacharacters:
    //      all characters in the regular expression are treated as representing themselves, not as metacharacters
    //      If it is used together with the m, s, or x flag, that flag has no effect.
    const cleanedFlags = TermFunctionRegex.cleanFlags(flags);
    if (isExpressionError(cleanedFlags)) {
      return cleanedFlags;
    }
    if (cleanedFlags.includes('x')) {
      pattern = TermFunctionRegex.flagX(pattern);
    }
    if (cleanedFlags.includes('q')) {
      pattern = TermFunctionRegex.flagQ(pattern);
    }
    try {
      return new RegExp(pattern, `${cleanedFlags.replaceAll(/[qx]/gu, '')}${global ? 'g' : ''}`);
    } catch (error: unknown) {
      return new ExpressionError((<Error> error).message);
    }
  }

  /**
   * Validate XPath flags, and convert them into the flags of a JavaScript regular expression, keeping 'q' and 'x'.
   * @param flags The XPath flags.
   * @return The converted flags, or the error of invalid or duplicate flags.
   */
  private static cleanFlags(flags: string): string | ExpressionError {
    // Check flag validity
    if (!/^[imsxq]*$/u.test(flags)) {
      return new ExpressionError('Invalid flags');
    }
    const duplicateFlag = [ ...flags ]
      .find((value, index, self) => self.indexOf(value) !== index);
    if (duplicateFlag) {
      return new ExpressionError(`Duplicate flag: ${duplicateFlag}`);
    }
    // If the 'q' flag is used, the 'm', 's', and 'x' flags have no effect
    if (flags.includes('q')) {
      flags = flags.replaceAll(/[msx]/gu, '');
    }
    // Add the JS 'u' flag to the flags to allow for safer regex execution.
    // See reasons given by [ESLint](https://eslint.org/docs/latest/rules/require-unicode-regexp).
    // Disable [Annex B](https://262.ecma-international.org/6.0/#sec-regular-expressions-patterns)
    return `${flags}u`;
  }

  private static flagX(pattern: string): string {
    if (!pattern) {
      return pattern;
    }
    // Remove all spaces in the pattern, excluding those in character classes
    let prev = pattern[0];
    while ([ '\u0009', '\u000A', '\u000D', '\u0020' ].includes(prev)) {
      pattern = pattern.slice(1);
      prev = pattern[0];
    }
    let inClass = prev === '[';
    for (let i = 1; i < pattern.length; i++) {
      const c = pattern[i];
      if ([ '\u0009', '\u000A', '\u000D', '\u0020' ].includes(c) && !inClass) {
        pattern = pattern.slice(0, i) + pattern.slice(i + 1);
        i--;
      } else if (c === '[' && prev !== '\\') {
        inClass = true;
      } else if (c === ']' && prev !== '\\') {
        inClass = false;
      }
      prev = c;
    }
    return pattern;
  }

  private static flagQ(pattern: string): string {
    // Escape all metacharacters in the pattern
    return pattern
      .replaceAll(/([?+*.{}()[\]\\|])/gu, '\\$1')
      .replaceAll(/^\^/gu, '\\^')
      .replaceAll(/\$$/gu, '\\$');
  }
}
