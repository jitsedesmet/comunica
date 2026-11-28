import type { ITermFunction } from '@comunica/bus-function-factory';
import { TermFunctionBase } from '@comunica/bus-function-factory';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { ExpressionError, IInternalEvaluator, TermExpression } from '@comunica/types';
import {
  bool,
  dayTimeDurationsToSeconds,
  declare,
  defaultedDateTimeRepresentation,
  defaultedDayTimeDurationRepresentation,
  defaultedYearMonthDurationRepresentation,
  InvalidArgumentTypes,
  InvalidLexicalForm,
  isExpressionError,
  mapUnlessExpressionError,
  negateBooleanLiteral,
  NonLexicalLiteral,
  nonLexicalComparisonHandler,
  SparqlOperator,
  toUTCDate,
  TypeURL,
  TypeAlias,
  yearMonthDurationsToMonths,
} from '@comunica/utils-expression-evaluator';
import type {
  BooleanLiteral,
  Term,
  Quad,
  BlankNode,
  Literal,
  YearMonthDurationLiteral,
  LangStringLiteral,
  DateTimeLiteral,
  DayTimeDurationLiteral,
  TimeLiteral,
  ISerializable,
} from '@comunica/utils-expression-evaluator';

type Tuple<T> = readonly [T, T];

export class TermFunctionLesserThan extends TermFunctionBase {
  /**
   * The order this operator puts terms of different types in.
   *
   * SPARQL specifies that blankNode < namedNode < literal. Sparql star expands with < quads and we say
   * < defaultGraph: https://www.w3.org/TR/sparql11-query/#modOrderBy
   */
  public static readonly TERM_ORDERING_PRIORITY = {
    blankNode: 0,
    namedNode: 1,
    literal: 2,
    quad: 3,
    defaultGraph: 4,
  };

  /**
   * Matches strings containing a code unit of U+D800 or higher.
   */
  private static readonly HIGH_CODE_UNIT = /[\uD800-\u{10FFFF}]/u;

  // TODO: remove in next major, as it's unused
  public constructor(private readonly equalityFunction: ITermFunction) {
    super({
      arity: 2,
      operator: SparqlOperator.LT,
      overloads: declare(SparqlOperator.LT)
        .set(
          [ TypeAlias.SPARQL_NUMERIC, TypeAlias.SPARQL_NUMERIC ],
          exprEval => this.literalLesserThan(exprEval),
          false,
        )
        // No non-lexical handling for strings, since they can't have invalid lexicals
        .stringTest(() => (left, right) => TermFunctionLesserThan.compareCodepoints(left, right) === -1)
        .set(
          [ TypeURL.RDF_LANG_STRING, TypeURL.RDF_LANG_STRING ],
          exprEval => ([ left, right ]: LangStringLiteral[]) => {
            const comparisonError = this.fullTermComparisonError(exprEval, left, right);
            if (comparisonError) {
              return comparisonError;
            }
            if (left.str() === right.str()) {
              return bool(left.language < right.language);
            }
            return bool(TermFunctionLesserThan.compareCodepoints(left.str(), right.str()) === -1);
          },
        )
        .set(
          [ TypeURL.XSD_BOOLEAN, TypeURL.XSD_BOOLEAN ],
          exprEval => this.literalLesserThan(exprEval),
          false,
        ).set(
          [ TypeURL.XSD_DATE_TIME, TypeURL.XSD_DATE_TIME ],
          exprEval => this.literalLesserThan<DateTimeLiteral>(exprEval, ([ left, right ]) =>
            toUTCDate(left.typedValue, exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone)).getTime() <
              toUTCDate(right.typedValue, exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone)).getTime()),
          false,
        ).copy({
          // https://www.w3.org/TR/xpath-functions/#func-date-less-than
          from: [ TypeURL.XSD_DATE_TIME, TypeURL.XSD_DATE_TIME ],
          to: [ TypeURL.XSD_DATE, TypeURL.XSD_DATE ],
        })
        .set(
          [ TypeURL.XSD_YEAR_MONTH_DURATION, TypeURL.XSD_YEAR_MONTH_DURATION ],
          exprEval => this.literalLesserThan<YearMonthDurationLiteral>(exprEval, ([ dur1L, dur2L ]) =>
          // https://www.w3.org/TR/xpath-functions/#func-yearMonthDuration-less-than
            yearMonthDurationsToMonths(defaultedYearMonthDurationRepresentation(dur1L.typedValue)) <
                yearMonthDurationsToMonths(defaultedYearMonthDurationRepresentation(dur2L.typedValue))),
          false,
        ).set(
          [ TypeURL.XSD_DAY_TIME_DURATION, TypeURL.XSD_DAY_TIME_DURATION ],
          exprEval => this.literalLesserThan<DayTimeDurationLiteral>(exprEval, ([ dur1, dur2 ]) =>
          // https://www.w3.org/TR/xpath-functions/#func-dayTimeDuration-greater-than
            dayTimeDurationsToSeconds(defaultedDayTimeDurationRepresentation(dur1.typedValue)) <
                dayTimeDurationsToSeconds(defaultedDayTimeDurationRepresentation(dur2.typedValue))),
          false,
        )
        .set(
          [ TypeURL.XSD_TIME, TypeURL.XSD_TIME ],
          exprEval => this.literalLesserThan<TimeLiteral>(exprEval, ([ time1, time2 ]) =>
          // https://www.w3.org/TR/xpath-functions/#func-time-less-than
            toUTCDate(
              defaultedDateTimeRepresentation(time1.typedValue),
              exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone),
            ).getTime() <
                toUTCDate(
                  defaultedDateTimeRepresentation(time2.typedValue),
                  exprEval.context.getSafe(KeysExpressionEvaluator.defaultTimeZone),
                ).getTime()),
          false,
        ).set(
          [ 'quad', 'quad' ],
          // Test subject, predicate, object and graph with shortcutting. If any comparison errors, this also errors.
          exprEval => ([ left, right ]: [Quad, Quad]) =>
            this.quadComponentTest(left.subject, right.subject, exprEval) ??
            this.quadComponentTest(left.predicate, right.predicate, exprEval) ??
            this.quadComponentTest(left.object, right.object, exprEval) ??
            this.quadComponentTest(left.graph, right.graph, exprEval) ??
            bool(false),
          false,
        ).set(
          [ 'term', 'term' ],
          exprEval => ([ left, right ]: [Term, Term]) => this.lesserThanTerms(left, right, exprEval),
          false,
        )
        .collect(),
    });
  }

  /**
   * Compare the value of two literals, given a comparator, which defaults to JS `<`.
   * Non-lexical literals are compared by their string, or result in an error, depending on the context.
   * @param exprEval The evaluator.
   * @param comparator The comparator of literals that are not non-lexical.
   * @return The implementation that compares two literals.
   */
  private literalLesserThan<LiteralType extends Literal<ISerializable>>(
    exprEval: IInternalEvaluator,
    comparator: (arg: Tuple<LiteralType>) => boolean = ([ left, right ]) => left.typedValue < right.typedValue,
  ): ([ left, right ]: Tuple<LiteralType>) => BooleanLiteral | ExpressionError {
    return ([ left, right ]: Tuple<LiteralType>) => {
      const nonLexicalOrder = nonLexicalComparisonHandler(exprEval, left, right);
      if (nonLexicalOrder === undefined) {
        return bool(comparator([ left, right ]));
      }
      return mapUnlessExpressionError(nonLexicalOrder, order => bool(order === -1));
    };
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

  /**
   * Create an error for comparing terms that SPARQL does not order, unless the context enables comparing them.
   * @param exprEval The evaluator.
   * @param a A term.
   * @param b Another term.
   * @return The error, or undefined if the terms can be compared.
   */
  private fullTermComparisonError(exprEval: IInternalEvaluator, a: TermExpression, b: TermExpression):
  ExpressionError | undefined {
    if (!exprEval.context.get(KeysExpressionEvaluator.fullTermComparison)) {
      return new InvalidArgumentTypes([ a, b ], SparqlOperator.LT, `
To enable comparison, set the ${KeysExpressionEvaluator.fullTermComparison.name} flag to true.`);
    }
  }

  /**
   * Order a component of two quads.
   * @param left The component of the left quad.
   * @param right The component of the right quad.
   * @param exprEval The evaluator.
   * @return If the left component is lesser, the error of comparing the components,
   * or undefined if the components are equal.
   */
  private quadComponentTest(left: Term, right: Term, exprEval: IInternalEvaluator):
  TermExpression | ExpressionError | undefined {
    const componentLess = this.applyOnTerms([ left, right ], exprEval);
    if (isExpressionError(componentLess) || (<BooleanLiteral> componentLess).typedValue) {
      return componentLess;
    }

    const componentGreater = this.applyOnTerms([ right, left ], exprEval);
    if (isExpressionError(componentGreater) || (<BooleanLiteral> componentGreater).typedValue) {
      return negateBooleanLiteral(componentGreater);
    }

    return undefined;
  }

  private lesserThanTerms(termA: Term, termB: Term, exprEval: IInternalEvaluator): BooleanLiteral | ExpressionError {
    const comparisonError = this.fullTermComparisonError(exprEval, termA, termB) ??
      this.nonLexicalError(exprEval, termA, termB);
    if (comparisonError) {
      return comparisonError;
    }

    // Order terms with different types according to a priority mapping
    if (termA.termType !== termB.termType) {
      return bool(TermFunctionLesserThan.TERM_ORDERING_PRIORITY[termA.termType] <
        TermFunctionLesserThan.TERM_ORDERING_PRIORITY[termB.termType]);
    }

    // Comparison of literals with different or unknown data types: handle non-lexicals and first check dataType
    if (termA.termType === 'literal' && termB.termType === 'literal') {
      const litA = <Literal<ISerializable>> termA;
      const litB = <Literal<ISerializable>> termB;

      const compareType = this.comparePrimitives(litA.dataType, litB.dataType);
      if (compareType !== 0) {
        return bool(compareType === -1);
      }
    }

    return bool(this.comparePrimitives(this.getValue(termA), this.getValue(termB)) === -1);
  }

  private getValue(term: Term): string {
    if (term.termType === 'blankNode') {
      const blankNode = <BlankNode> term;
      if (typeof blankNode.value === 'string') {
        return blankNode.value;
      }
      return blankNode.value.value;
    }
    return term.str();
  }

  private comparePrimitives<T>(valueA: T, valueB: T): -1 | 0 | 1 {
    return valueA === valueB ? 0 : (valueA < valueB ? -1 : 1);
  }

  /**
   * Compare two strings by Unicode codepoints.
   * @param left A string.
   * @param right Another string.
   * @return -1 if left comes before right, 1 if it comes after, 0 if they are equal.
   */
  private static compareCodepoints(left: string, right: string): -1 | 0 | 1 {
    if (left === right) {
      return 0;
    }
    // JS compares UTF-16 code units, which orders surrogate pairs (U+10000 and up) before U+E000-U+FFFF.
    // If they don't contain a code unit of U+D800 or higher, we can use the faster `<` comparison.
    if (!TermFunctionLesserThan.HIGH_CODE_UNIT.test(left) || !TermFunctionLesserThan.HIGH_CODE_UNIT.test(right)) {
      return left < right ? -1 : 1;
    }
    const length = Math.min(left.length, right.length);
    for (let i = 0; i < length; i++) {
      const leftPoint = <number> left.codePointAt(i);
      const rightPoint = <number> right.codePointAt(i);
      if (leftPoint !== rightPoint) {
        return leftPoint < rightPoint ? -1 : 1;
      }
    }
    return left.length < right.length ? -1 : 1;
  }
}
