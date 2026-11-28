import { stringToTermPrefix, template } from './Aliases';
import type { IGeneralEvaluationArg } from './generalEvaluation';
import { generalErrorEvaluation, generalEvaluate } from './generalEvaluation';
import type { TestTableConfig } from './utils';

export enum Notation {
  Infix,
  Prefix,
  Function,
}

type Row = string[];

/**
 * A series of tests in string format.
 * A difference is made between erroring and non-erroring tests-cases because
 * the testing framework requires it, and it allows for some reduction in
 * boilerplate when errorhandling is similar between operators.
 * Some mappings are passed to translate between shorthand aliases and their
 * full SPARQL representations.
 *
 * Its format is
 *  - line separation between rows (= test cases)
 *  - space separation between args
 *  - '=' separation between the args and the result
 *  - the escape characters '' can be used to provide an empty argument/ result or to escape spaces.
 * Ex: `
 * true true = false
 * false false = false
 * `
 */
abstract class Table<RowType extends Row> {
  /**
   * The rows that must evaluate to the term at their end.
   */
  protected readonly resultRows: RowType[];
  /**
   * The rows that must evaluate to an expression error with the message at their end.
   */
  protected readonly errorRows: RowType[];
  /**
   * The rows whose evaluation must reject with the message at their end.
   */
  protected readonly rejectionRows: RowType[];

  /**
   * @param def The configuration of the tests.
   * @param parser The parser of the tables of the configuration, or undefined to take its arrays.
   */
  protected constructor(protected readonly def: TestTableConfig, parser?: TableParser<RowType>) {
    this.resultRows = parser ? parser.parseTable(def.testTable) : <RowType[]> (def.testArray ?? []);
    this.errorRows = parser ? parser.parseTable(def.errorTable) : <RowType[]> (def.errorArray ?? []);
    this.rejectionRows = parser?.parseTable(def.rejectionTable) ?? [];
  }

  public test(): void {
    const { operation } = this.def;
    const aliases = this.def.aliases ?? {};
    const formatWithAliases = (row: RowType): string =>
      this.format(operation, <RowType> row.map(element => aliases[element] || element));
    for (const row of this.resultRows) {
      const result = row.at(-1)!;
      test(`${this.format(operation, row)} should return ${result}`, async() => {
        await this.testExpression(formatWithAliases(row), result);
      });
    }
    for (const row of this.errorRows) {
      test(`${this.format(operation, row)} should error`, async() => {
        await this.testErrorExpression(formatWithAliases(row), row.at(-1)!);
      });
    }
    for (const row of this.rejectionRows) {
      test(`${this.format(operation, row)} should reject`, async() => {
        await this.testRejectingExpression(formatWithAliases(row), row.at(-1)!);
      });
    }
  }

  protected async testExpression(expr: string, result: string): Promise<void> {
    const aliases = this.def.aliases ?? {};
    const evaluated = await generalEvaluate(this.evaluationArgument(expr));
    expect(evaluated.asyncResult).toEqual(stringToTermPrefix(aliases[result] || result, this.def.additionalPrefixes));
  }

  protected async testErrorExpression(expr: string, error: string): Promise<void> {
    const result = await generalErrorEvaluation(this.evaluationArgument(expr));
    expect(result).toBeDefined();
    expect(result!.message).toContain(error);
  }

  protected async testRejectingExpression(expr: string, error: string): Promise<void> {
    await expect(generalErrorEvaluation(this.evaluationArgument(expr))).rejects.toThrow(error);
  }

  /**
   * Describe the evaluation of an expression, according to the configuration of the tests.
   * @param expr The expression.
   * @return The description of the evaluation.
   */
  private evaluationArgument(expr: string): IGeneralEvaluationArg {
    const { config, additionalPrefixes, exprEvalFactory, toAlgebraParse } = this.def;
    return {
      expression: template(expr, additionalPrefixes),
      generalEvaluationConfig: config,
      exprEvalFactory,
      toAlgebraParse,
    };
  }

  protected abstract format(operation: string, row: RowType): string;
}

export class VariableTable extends Table<string[]> {
  public constructor(def: TestTableConfig) {
    super(def, new VariableTableParser());
  }

  protected format(operation: string, row: string[]): string {
    if (this.def.notation === Notation.Function) {
      return `${operation}(${row.slice(0, -1).join(', ')})`;
    }
    throw new Error('Variable argument count only supported with function notation.');
  }
}

export class UnaryTable extends Table<[string, string]> {
  public constructor(def: TestTableConfig) {
    super(def, new UnaryTableParser());
  }

  protected format(operation: string, row: [string, string]): string {
    const [ arg, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${arg})`;
      case Notation.Prefix: return `${operation}${arg}`;
      case Notation.Infix: throw new Error('Cant format a unary operator as infix.');
      default: throw new Error('Unreachable');
    }
  }
}

export class BinaryTable extends Table<[string, string, string]> {
  public constructor(def: TestTableConfig) {
    super(def, new BinaryTableParser());
  }

  protected format(operation: string, row: [string, string, string]): string {
    const [ fst, snd, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${fst}, ${snd})`;
      case Notation.Prefix: return `${operation} ${fst} ${snd}`;
      case Notation.Infix: return `${fst} ${operation} ${snd}`;
      default: throw new Error('Unreachable');
    }
  }
}

export class ArrayTable extends Table<string[]> {
  public constructor(def: TestTableConfig) {
    super(def);
  }

  protected format(operation: string, row: string[]): string {
    const [ fst, snd, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${row.slice(0, -1).join(', ')})`;
      case Notation.Prefix: return `${operation} ${fst} ${snd}`;
      case Notation.Infix: return `${fst} ${operation} ${snd}`;
      default: throw new Error('Unreachable');
    }
  }
}

abstract class TableParser<RowType extends Row> {
  /**
   * Parse the rows of a table.
   * @param table The table, if any.
   * @return The rows of the table.
   */
  public parseTable(table?: string): RowType[] {
    return table ? this.splitTable(table).map(row => this.parseRow(row)) : [];
  }

  protected abstract parseRow(row: string): RowType;

  private splitTable(table: string): string[] {
    // Trim whitespace, and remove blank lines
    table = table.trim().replaceAll(/^\s*[\n\r]/ugm, '');
    return table.split('\n');
  }
}

class VariableTableParser extends TableParser<string[]> {
  protected parseRow(row: string): string[] {
    row = row.trim().replaceAll(/ +/ug, ' ');
    const match = row.match(/([^\s']+|'[^']*')+/ug)?.filter(str => str !== '=')
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (match === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    return match;
  }
}

class BinaryTableParser extends TableParser<[string, string, string]> {
  protected parseRow(row: string): [string, string, string] {
    row = row.trim().replaceAll(/ +/ug, ' ');
    const matched = row.match(/([^\s']+|'[^']*')+/ug)
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (matched === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    const [ left, right, _, result ] = matched;
    return [ left, right, result ];
  }
}

class UnaryTableParser extends TableParser<[string, string]> {
  protected parseRow(row: string): [string, string] {
    // Trim whitespace and remove double spaces
    row = row.trim().replaceAll(/ +/ug, ' ');
    const matched = row.match(/([^\s']+|'[^']*')+/ug)
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (matched === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    const [ arg, _, result ] = matched;
    return [ arg, result ];
  }
}
