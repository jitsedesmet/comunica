import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { ExpressionError, IInternalEvaluator, TermExpression } from '@comunica/types';
import type {
  BooleanLiteral,
  DateTimeLiteral,
  DurationLiteral,
  ISerializable,
  LangStringLiteral,
  Literal,
  Quad,
  TimeLiteral,
} from '@comunica/utils-expression-evaluator';
import {
  bool,
  dayTimeDurationsToSeconds,
  declare,
  defaultedDateTimeRepresentation,
  defaultedDayTimeDurationRepresentation,
  defaultedYearMonthDurationRepresentation,
  InvalidLexicalForm,
  isExpressionError,
  mapUnlessExpressionError,
  nonLexicalComparisonHandler,
  NonLexicalLiteral,
  RDFEqualTypeError,
  SparqlOperator,
  toUTCDate,
  TypeAlias,
  TypeURL,
  yearMonthDurationsToMonths,
} from '@comunica/utils-expression-evaluator';

type Tuple<T> = readonly [T, T];

/**
 * https://www.w3.org/TR/sparql11-query/#func-RDFterm-equal
 */
export class TermFunctionEquality extends TermFunctionBase {
  public constructor() {
    super({
      arity: 2,
      operator: SparqlOperator.EQUAL,
      overloads: declare(SparqlOperator.EQUAL)
        .set(
          [ TypeAlias.SPARQL_NUMERIC, TypeAlias.SPARQL_NUMERIC ],
          exprEval => this.literalEquality(exprEval),
          false,
        )
        .stringTest(() => (left, right) => left === right)
        .set(
          [ TypeURL.RDF_LANG_STRING, TypeURL.RDF_LANG_STRING ],
          () => ([ left, right ]: LangStringLiteral[]) => bool(left.str() === right.str() &&
        left.language === right.language),
        )
        // Fall through: a TypeURL.XSD_STRING is never equal to a TypeURL.RDF_LANG_STRING.
        .set([ TypeAlias.SPARQL_STRINGLY, TypeAlias.SPARQL_STRINGLY ], () => () => bool(false))
        .set(
          [ TypeURL.XSD_BOOLEAN, TypeURL.XSD_BOOLEAN ],
          exprEval => this.literalEquality(exprEval),
          false,
        )
        .set(
          [ TypeURL.XSD_DATE_TIME, TypeURL.XSD_DATE_TIME ],
          exprEval => this.literalEquality<DateTimeLiteral>(exprEval, ([ left, right ]) =>
            toUTCDate(left.typedValue, exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone)).getTime() ===
              toUTCDate(right.typedValue, exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone)).getTime()),
          false,
        )
        .copy({
          // https://www.w3.org/TR/xpath-functions/#func-date-equal
          from: [ TypeURL.XSD_DATE_TIME, TypeURL.XSD_DATE_TIME ],
          to: [ TypeURL.XSD_DATE, TypeURL.XSD_DATE ],
        })
        .set(
          [ 'quad', 'quad' ],
          exprEval => ([ left, right ]: [Quad, Quad]) => this.quadEquality(left, right, exprEval),
          false,
        )
        .set(
          [ 'term', 'term' ],
          exprEval => ([ _left, _right ]) => {
            const left = _left.toRDF(exprEval.context.getSafe(KeysInitQuery.dataFactory));
            const right = _right.toRDF(exprEval.context.getSafe(KeysInitQuery.dataFactory));
            const val = left.equals(right);
            if (!val && (left.termType === 'Literal') && (right.termType === 'Literal')) {
              if (!exprEval.context.get(KeysExpressionEvaluator.fullTermComparison)) {
                // Error for two lexical but incompatible term types
                // e.g. `1` and `"string"` or `"a"^^ex:unknown` and `"b"^^ex:unknown`
                return new RDFEqualTypeError([ _left, _right ]);
              }
              // Error if any are nonLexical, unless when it is allowed.
              const nonLexicalError = this.nonLexicalError(exprEval, _left, _right);
              if (nonLexicalError) {
                return nonLexicalError;
              }
            }
            return bool(val);
          },
          false,
        )
        .set(
          [ TypeURL.XSD_DURATION, TypeURL.XSD_DURATION ],
          exprEval => this.literalEquality<DurationLiteral>(exprEval, ([ dur1, dur2 ]) =>
            yearMonthDurationsToMonths(defaultedYearMonthDurationRepresentation(dur1.typedValue)) ===
            yearMonthDurationsToMonths(defaultedYearMonthDurationRepresentation(dur2.typedValue)) &&
            dayTimeDurationsToSeconds(defaultedDayTimeDurationRepresentation(dur1.typedValue)) ===
            dayTimeDurationsToSeconds(defaultedDayTimeDurationRepresentation(dur2.typedValue))),
          false,
        ).set(
          [ TypeURL.XSD_TIME, TypeURL.XSD_TIME ],
          exprEval => this.literalEquality<TimeLiteral>(exprEval, ([ time1, time2 ]) =>
            // https://www.w3.org/TR/xpath-functions/#func-time-equal
            toUTCDate(
              defaultedDateTimeRepresentation(time1.typedValue),
              exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone),
            ).getTime() ===
            toUTCDate(
              defaultedDateTimeRepresentation(time2.typedValue),
              exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone),
            ).getTime()),
          false,
        ).collect(),
    });
  }

  /**
   * Compare the value of two literals, given a comparator, which defaults to JS `=`.
   * Non-lexical literals are compared by their string, or result in an error, depending on the context.
   * @param exprEval The evaluator.
   * @param comparator The comparator of literals that are not non-lexical.
   * @return The implementation that compares two literals.
   */
  private literalEquality<LiteralType extends Literal<ISerializable>>(
    exprEval: IInternalEvaluator,
    comparator: (arg: Tuple<LiteralType>) => boolean = ([ left, right ]) => left.typedValue === right.typedValue,
  ): ([ left, right ]: Tuple<LiteralType>) => BooleanLiteral | ExpressionError {
    return ([ left, right ]: Tuple<LiteralType>) => {
      const nonLexicalOrder = nonLexicalComparisonHandler(exprEval, left, right);
      if (nonLexicalOrder === undefined) {
        return bool(comparator([ left, right ]));
      }
      return mapUnlessExpressionError(nonLexicalOrder, order => bool(order === 0));
    };
  }

  /**
   * Compare two quads by comparing their components, which errors if comparing a component errors.
   * @param left The left quad.
   * @param right The right quad.
   * @param exprEval The evaluator.
   * @return If the quads are equal, or the error of comparing their components.
   */
  private quadEquality(left: Quad, right: Quad, exprEval: IInternalEvaluator): TermExpression | ExpressionError {
    for (const component of <const> [ 'subject', 'predicate', 'object', 'graph' ]) {
      const componentEquality = this.applyOnTerms([ left[component], right[component] ], exprEval);
      if (isExpressionError(componentEquality) || !(<BooleanLiteral> componentEquality).typedValue) {
        return componentEquality;
      }
    }
    return bool(true);
  }

  /**
   * Create an error if any of the terms is a non-lexical literal, unless the context allows comparing them.
   * @param exprEval The evaluator.
   * @param a A term.
   * @param b Another term.
   * @return The error, or undefined if the terms can be compared.
   */
  private nonLexicalError(exprEval: IInternalEvaluator, a: TermExpression, b: TermExpression):
  ExpressionError | undefined {
    const nonLexical = [ a, b ].find(arg => arg instanceof NonLexicalLiteral);
    if (nonLexical && !exprEval.context.get(KeysExpressionEvaluator.nonLexicalComparison)) {
      return new InvalidLexicalForm(nonLexical.toRDF(exprEval.context.getSafe(KeysInitQuery.dataFactory)));
    }
  }
}
