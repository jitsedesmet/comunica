import type { Expression, ExpressionError, GeneralSuperTypeDict, ISuperTypeProvider } from '@comunica/types';
import { isExpressionError } from '@comunica/types';
import { Algebra } from '@comunica/utils-algebra';
import type * as RDF from '@rdfjs/types';
import * as RDFString from 'rdf-string';
import * as E from '../expressions';
import { TypeURL } from '../util/Consts';
import * as Err from '../util/Errors';
import * as P from '../util/Parsing';
import { getSuperTypeDict } from '../util/TypeHandling';

export interface ITermTransformer {
  transformRDFTermUnsafe: (term: RDF.Term) => E.Term;
  transformLiteral: (lit: RDF.Literal) => E.Literal<any>;
}

export class TermTransformer implements ITermTransformer {
  public constructor(protected readonly superTypeProvider: ISuperTypeProvider) {}

  /**
   * Transforms an RDF term to the internal representation of a term,
   * assuming it is not a variable, which would be an expression (internally).
   *
   * @param term RDF term to transform into internal representation of a term
   */
  public transformRDFTermUnsafe(term: RDF.Term): E.Term {
    return <E.Term> this.transformTerm({
      term,
      type: Algebra.Types.EXPRESSION,
      subType: Algebra.ExpressionTypes.TERM,
    });
  }

  protected transformTerm(term: Algebra.TermExpression): Expression {
    if (!term.term) {
      throw new Err.InvalidExpression(term);
    }

    switch (term.term.termType) {
      case 'Variable':
        return new E.Variable(RDFString.termToString(term.term));
      case 'Literal':
        return this.transformLiteral(term.term);
      case 'NamedNode':
        return new E.NamedNode(term.term.value);
      case 'BlankNode':
        return new E.BlankNode(term.term.value);
      case 'Quad':
        return new E.Quad(
          this.transformRDFTermUnsafe(term.term.subject),
          this.transformRDFTermUnsafe(term.term.predicate),
          this.transformRDFTermUnsafe(term.term.object),
          this.transformRDFTermUnsafe(term.term.graph),
        );
      case 'DefaultGraph':
        return new E.DefaultGraph();
    }
  }

  /**
   * @param lit the rdf literal we want to transform to an internal Literal expression.
   */
  public transformLiteral(lit: RDF.Literal): E.Literal<any> {
    // Both here and within the switch we transform to LangStringLiteral or StringLiteral.
    // We do this when we detect a simple literal being used.
    // Original issue regarding this behaviour: https://github.com/w3c/sparql-12/issues/112
    if (!lit.datatype || [ null, undefined, '' ].includes(lit.datatype.value)) {
      return lit.language ?
        new E.LangStringLiteral(lit.value, lit.language) :
        new E.StringLiteral(lit.value);
    }

    const dataType = lit.datatype.value;
    const superTypeDict: GeneralSuperTypeDict = getSuperTypeDict(dataType, this.superTypeProvider);

    // The order of checking matters! Check most specific types first!
    if (TypeURL.XSD_STRING in superTypeDict) {
      return new E.StringLiteral(lit.value, dataType);
    }
    if (TypeURL.RDF_LANG_STRING in superTypeDict) {
      return new E.LangStringLiteral(lit.value, lit.language);
    }
    if (TypeURL.RDF_DIR_LANG_STRING in superTypeDict) {
      return new E.DirLangStringLiteral(lit.value, lit.language, <'ltr' | 'rtl'> lit.direction);
    }
    if (TypeURL.XSD_YEAR_MONTH_DURATION in superTypeDict) {
      return this.parsedOrNonLexical(lit, dataType, P.parseYearMonthDuration, duration =>
        new E.YearMonthDurationLiteral(duration, lit.value, dataType));
    }
    if (TypeURL.XSD_DAY_TIME_DURATION in superTypeDict) {
      return this.parsedOrNonLexical(lit, dataType, P.parseDayTimeDuration, duration =>
        new E.DayTimeDurationLiteral(duration, lit.value, dataType));
    }
    if (TypeURL.XSD_DURATION in superTypeDict) {
      return this.parsedOrNonLexical(lit, dataType, P.parseDuration, duration =>
        new E.DurationLiteral(duration, lit.value, dataType));
    }
    if (TypeURL.XSD_DATE_TIME in superTypeDict) {
      if (Number.isNaN(new Date(lit.value).getTime())) {
        return this.createNonLexicalLiteral(lit, dataType);
      }
      return this.parsedOrNonLexical(lit, dataType, P.parseDateTime, dateTime =>
        new E.DateTimeLiteral(dateTime, lit.value, dataType));
    }
    if (TypeURL.XSD_DATE in superTypeDict) {
      return this.parsedOrNonLexical(lit, dataType, P.parseDate, date => new E.DateLiteral(date, lit.value, dataType));
    }
    if (TypeURL.XSD_TIME in superTypeDict) {
      return this.parsedOrNonLexical(lit, dataType, P.parseTime, time => new E.TimeLiteral(time, lit.value, dataType));
    }
    if (TypeURL.XSD_BOOLEAN in superTypeDict) {
      if (lit.value !== 'true' && lit.value !== 'false' && lit.value !== '1' && lit.value !== '0') {
        return this.createNonLexicalLiteral(lit, dataType);
      }
      return new E.BooleanLiteral(lit.value === 'true' || lit.value === '1', lit.value);
    }
    if (TypeURL.XSD_DECIMAL in superTypeDict) {
      const intVal: number | undefined = P.parseXSDDecimal(lit.value);
      if (intVal === undefined) {
        return this.createNonLexicalLiteral(lit, dataType);
      }
      if (TypeURL.XSD_INTEGER in superTypeDict) {
        return new E.IntegerLiteral(intVal, dataType, lit.value);
      }
      // If type is not an integer it's just a decimal.
      return new E.DecimalLiteral(intVal, dataType, lit.value);
    }
    const isFloat = TypeURL.XSD_FLOAT in superTypeDict;
    const isDouble = TypeURL.XSD_DOUBLE in superTypeDict;
    if (isFloat || isDouble) {
      const doubleVal: number | undefined = P.parseXSDFloat(lit.value);
      if (doubleVal === undefined) {
        return this.createNonLexicalLiteral(lit, dataType);
      }
      if (isFloat) {
        return new E.FloatLiteral(doubleVal, dataType, lit.value);
      }
      return new E.DoubleLiteral(doubleVal, dataType, lit.value);
    }

    return new E.Literal<string>(lit.value, dataType, lit.value);
  }

  /**
   * Create the literal of a parsed lexical form, or a non-lexical literal if the lexical form cannot be parsed.
   * @param lit The RDF literal.
   * @param dataType The datatype of the literal.
   * @param parse The parser of the lexical form.
   * @param create The creator of the literal from the parsed value.
   * @return The created literal, or the non-lexical literal.
   */
  private parsedOrNonLexical<T>(
    lit: RDF.Literal,
    dataType: string,
    parse: (lexicalForm: string) => T,
    create: (value: Exclude<T, ExpressionError>) => E.Literal<any>,
  ): E.Literal<any> {
    const parsed = parse(lit.value);
    return isExpressionError(parsed) ?
      this.createNonLexicalLiteral(lit, dataType) :
      create(<Exclude<T, ExpressionError>> parsed);
  }

  /**
   * Create a literal for a value that is not in the lexical space of its datatype.
   * @param lit The RDF literal with an invalid lexical form.
   * @param dataType The datatype of the literal.
   * @return The non-lexical literal.
   */
  private createNonLexicalLiteral(lit: RDF.Literal, dataType: string): E.NonLexicalLiteral {
    return new E.NonLexicalLiteral(undefined, dataType, this.superTypeProvider, lit.value);
  }
}
